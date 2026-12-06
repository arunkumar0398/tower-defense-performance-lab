import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const url = process.env.BENCH_URL ?? 'http://127.0.0.1:4173/';
const repeats = Number(process.env.BENCH_REPEATS ?? 3);
const multiplier = Number(process.env.BENCH_MULTIPLIER ?? 1);
const renderingMode = process.env.BENCH_RENDER_MODE ?? 'software';
const headless = renderingMode === 'software' || process.env.BENCH_HEADLESS === 'true';
const executablePath = process.env.CHROMIUM_PATH;
const validMultipliers = [.5, .75, 1, 1.25, 1.5, 1.75, 2];
if (!Number.isInteger(repeats) || repeats < 1) throw new Error('BENCH_REPEATS must be a positive integer');
if (!validMultipliers.includes(multiplier)) throw new Error(`BENCH_MULTIPLIER must be one of ${validMultipliers.join(', ')}`);
if (!['software', 'hardware'].includes(renderingMode)) throw new Error('BENCH_RENDER_MODE must be software or hardware');

const launchArgs = ['--no-sandbox', '--enable-webgl'];
if (renderingMode === 'software') launchArgs.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
const browser = await chromium.launch({ headless, ...(executablePath ? { executablePath } : {}), args: launchArgs });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const records = [];
try {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.locator('#game-canvas canvas').waitFor({ state: 'visible', timeout: 20_000 });
  const environment = await page.evaluate(() => ({
    userAgent: navigator.userAgent,
    visibility: document.visibilityState,
    focused: document.hasFocus(),
    devicePixelRatio: window.devicePixelRatio,
    hardwareConcurrency: navigator.hardwareConcurrency ?? null,
    deviceMemoryGiB: navigator.deviceMemory ?? null,
    webglRenderer: (() => {
      const canvas = document.querySelector('#game-canvas canvas');
      const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unavailable';
    })(),
  }));
  const downSteps = Math.round((1 - multiplier) / .25);
  const upSteps = Math.round((multiplier - 1) / .25);
  for (let i = 0; i < downSteps; i++) await page.locator('#load-down').click();
  for (let i = 0; i < upSteps; i++) await page.locator('#load-up').click();

  for (let step = 0; step < 4; step++) {
    for (let repeat = 0; repeat < repeats; repeat++) {
      if (step === 0 && repeat === 0) await page.locator('#benchmark-button').click();
      else if (repeat === 0) await page.locator('#next-optimization').click();
      else await page.locator('#benchmark-button').click();
      await page.waitForFunction(() => document.querySelector('#lab-detail')?.textContent?.includes('15s result'), null, { timeout: 180_000 });
      const row = await page.locator('#lab-detail').innerText();
      const state = await page.evaluate(() => (window).__towerDefenseBench?.());
      if (!state?.results?.[step]) throw new Error(`Missing raw benchmark result for step ${step}`);
      const result = state.results[step];
      const expected = { enemies: Math.round(5000 * multiplier), towers: Math.round(100 * multiplier), projectiles: Math.round(1000 * multiplier) };
      const countsMatch = Object.keys(expected).every(key => state.counts[key] === expected[key]);
      const samplesForeground = result.samples.every(sample => sample.visible && sample.focused);
      const enoughSamples = result.frames >= 600;
      const record = { step, repeat: repeat + 1, multiplier, counts: state.counts, expectedCounts: expected, countsMatch, enoughSamples, samplesForeground, valid: countsMatch && enoughSamples && state.sampleOverflow === 0 && (renderingMode === 'software' || samplesForeground), row, sampleOverflow: state.sampleOverflow, result };
      records.push(record);
      console.log(JSON.stringify({ step, repeat: repeat + 1, counts: state.counts, frames: result.frames, avgFPS: result.fps, p95ms: result.p95, countsMatch, enoughSamples, samplesForeground, valid: record.valid, sampleOverflow: state.sampleOverflow }));
    }
  }
  await mkdir('artifacts', { recursive: true });
  const output = { url, renderingTrack: renderingMode === 'software' ? 'Chromium + ANGLE SwiftShader (software WebGL)' : 'Chromium (hardware acceleration requested)', headless, browserVersion: await browser.version(), launchArgs, viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, warmupSeconds: 5, measurementSeconds: 15, minimumSamples: 600, repeats, multiplier, environment, records };
  await writeFile('artifacts/performance-results.json', JSON.stringify(output, null, 2));
  if (records.some(record => !record.valid)) process.exitCode = 2;
} finally {
  await browser.close();
}
