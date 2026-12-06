import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const baseUrl = process.env.BENCH_URL ?? 'http://127.0.0.1:4173/';
const repeats = Number(process.env.BENCH_REPEATS ?? 3);
const multiplier = Number(process.env.BENCH_MULTIPLIER ?? 1);
const renderingMode = process.env.BENCH_RENDER_MODE ?? 'software';
const headless = renderingMode === 'software' || process.env.BENCH_HEADLESS === 'true';
const executablePath = process.env.CHROMIUM_PATH;
const variants = (process.env.BENCH_VARIANTS ?? process.env.BENCH_VARIANT ?? 'all').split(',').map(value => value.trim());
const steps = (process.env.BENCH_STEPS ?? '0,1,2,3').split(',').map(value => Number(value.trim()));
const validMultipliers = [.5, .75, 1, 1.25, 1.5, 1.75, 2];
const validVariants = ['base', 'cull', 'angles', 'scratch', 'all', 'cpu'];
if (!Number.isInteger(repeats) || repeats < 1) throw new Error('BENCH_REPEATS must be a positive integer');
if (!validMultipliers.includes(multiplier)) throw new Error(`BENCH_MULTIPLIER must be one of ${validMultipliers.join(', ')}`);
if (!['software', 'hardware'].includes(renderingMode)) throw new Error('BENCH_RENDER_MODE must be software or hardware');
if (variants.length < 1 || variants.some(variant => !validVariants.includes(variant))) throw new Error(`BENCH_VARIANTS must contain only ${validVariants.join(', ')}`);
if (steps.length < 1 || steps.some(step => !Number.isInteger(step) || step < 0 || step > 3)) throw new Error('BENCH_STEPS must contain comma-separated values from 0 through 3');

const launchArgs = ['--no-sandbox', '--enable-webgl'];
if (renderingMode === 'software') launchArgs.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
const browser = await chromium.launch({ headless, ...(executablePath ? { executablePath } : {}), args: launchArgs });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const records = [];
try {
  for (const variant of variants) {
    const pageUrl = new URL(baseUrl);
    pageUrl.searchParams.set('tdPerf', variant);
    await page.goto(pageUrl.toString(), { waitUntil: 'networkidle' });
    await page.locator('#game-canvas canvas').filter({ visible: true }).waitFor({ state: 'visible', timeout: 20_000 });
    const environment = await page.evaluate(() => ({
      userAgent: navigator.userAgent,
      visibility: document.visibilityState,
      focused: document.hasFocus(),
      devicePixelRatio: window.devicePixelRatio,
      viewport: { width: innerWidth, height: innerHeight },
      hardwareConcurrency: navigator.hardwareConcurrency ?? null,
      deviceMemoryGiB: navigator.deviceMemory ?? null,
      webglRenderer: (() => {
        const canvas = document.querySelector('#game-canvas canvas');
        const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unavailable';
      })(),
    }));

    for (const step of steps) {
      for (let repeat = 0; repeat < repeats; repeat++) {
        const started = await page.evaluate(({ step, multiplier }) => {
          const start = (window).__towerDefenseBenchStart;
          if (!start) return false;
          start(step, multiplier);
          return true;
        }, { step, multiplier });
        if (!started) throw new Error('Benchmark start hook is unavailable; use a build with benchmark diagnostics');
        await page.waitForFunction(() => document.querySelector('#lab-detail')?.textContent?.includes('15s result'), null, { timeout: 180_000 });
        const row = await page.locator('#lab-detail').innerText();
        const state = await page.evaluate(() => (window).__towerDefenseBench?.());
        if (!state?.results?.[step]) throw new Error(`Missing raw benchmark result for variant ${variant}, step ${step}`);
        const result = state.results[step];
        const expected = { enemies: Math.round(5000 * multiplier), towers: Math.round(100 * multiplier), projectiles: Math.round(1000 * multiplier) };
        const countsMatch = Object.keys(expected).every(key => state.counts[key] === expected[key]);
        const samplesForeground = result.samples.every(sample => sample.visible && sample.focused);
        const enoughSamples = result.frames >= 600;
        const rendererMatch = state.renderer === (variant === 'cpu' && step === 3 ? 'canvas2d' : 'pixi-webgl');
        const record = { renderer: state.renderer, rendererMatch, variant, step, repeat: repeat + 1, multiplier, counts: state.counts, expectedCounts: expected, countsMatch, enoughSamples, samplesForeground, valid: rendererMatch && countsMatch && enoughSamples && state.sampleOverflow === 0 && (renderingMode === 'software' || samplesForeground), row, sampleOverflow: state.sampleOverflow, result, environment };
        records.push(record);
        console.log(JSON.stringify({ variant, step, repeat: repeat + 1, frames: result.frames, avgFPS: result.fps, p95ms: result.p95, countsMatch, enoughSamples, samplesForeground, valid: record.valid, sampleOverflow: state.sampleOverflow }));
      }
    }
  }
  await mkdir('artifacts', { recursive: true });
  const output = { url: baseUrl, renderingTrack: renderingMode === 'software' ? 'Chromium + ANGLE SwiftShader (software WebGL)' : 'Chromium (hardware acceleration requested)', headless, browserVersion: await browser.version(), launchArgs, viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, warmupSeconds: 5, measurementSeconds: 15, minimumSamples: 600, repeats, multiplier, variants, steps, records };
  await writeFile('artifacts/performance-results.json', JSON.stringify(output, null, 2));
  if (records.some(record => !record.valid)) process.exitCode = 2;
} finally {
  await browser.close();
}
