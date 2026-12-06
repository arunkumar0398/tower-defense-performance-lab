import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.env.BENCH_URL ?? 'http://127.0.0.1:4173/');
url.searchParams.set('tdPerf', 'cpu');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url.href, { waitUntil: 'networkidle' });
  await page.locator('#game-canvas canvas').filter({ visible: true }).waitFor();
  const cpuCanvas = page.getByLabel('CPU stress view of the live battlefield');
  assert.equal(await cpuCanvas.isVisible(), false);
  await page.evaluate(() => window.__towerDefenseBenchStart(0, 1));
  assert.equal(await page.evaluate(() => window.__towerDefenseBench().renderer), 'pixi-webgl');
  await page.evaluate(() => window.__towerDefenseBenchStart(3, 1));
  await cpuCanvas.waitFor({ state: 'visible' });
  assert.equal(await page.locator('#game-canvas canvas').filter({ visible: true }).count(), 1);
  const sample = () => cpuCanvas.evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let checksum = 2166136261;
    for (let i = 0; i < data.length; i += 4) checksum = Math.imul(checksum ^ data[i], 16777619);
    return checksum;
  });
  const before = await sample();
  const start = Date.now();
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.locator('#modal-backdrop').waitFor({ state: 'visible' });
  const helpMs = Date.now() - start;
  await page.getByRole('button', { name: 'Close' }).click();
  assert.notEqual(await sample(), before, 'live stress bitmap did not change');
  const { counts, renderer } = await page.evaluate(() => window.__towerDefenseBench());
  assert.deepEqual(counts, { enemies: 5000, towers: 100, projectiles: 1000 });
  assert.equal(renderer, 'canvas2d');
  await page.getByRole('button', { name: 'Restart campaign' }).click();
  await cpuCanvas.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#game-canvas canvas').filter({ visible: true }).count(), 1);
  assert.equal(await page.evaluate(() => window.__towerDefenseBench().renderer), 'pixi-webgl');
  await page.getByRole('button', { name: /Begin wave 1/ }).click();
  await page.getByText(/hostiles active/).waitFor();
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed: true, activeStressCounts: counts, helpOpenedMs: helpMs, rendererSwitch: 'Pixi → live Canvas 2D → Pixi', pageErrors: errors.length }));
} finally {
  await browser.close();
}
