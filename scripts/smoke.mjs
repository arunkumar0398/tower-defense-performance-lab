import { chromium } from 'playwright';

const executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch({
  headless: true,
  ...(executablePath ? { executablePath } : {}),
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

try {
  const url = process.env.BENCH_URL ?? 'http://127.0.0.1:4173/';
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.locator('#game-canvas canvas').waitFor({ state: 'visible', timeout: 20_000 });
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.locator('#modal-backdrop').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Close' }).click();

  const box = await page.locator('#game-canvas').boundingBox();
  if (!box) throw new Error('Game canvas has no measurable bounds');
  const scale = Math.min(box.width / 1200, box.height / 760);
  const offsetX = (box.width - 1200 * scale) / 2;
  const offsetY = (box.height - 760 * scale) / 2;
  await page.mouse.click(box.x + offsetX + 250 * scale, box.y + offsetY + 250 * scale);
  if (!(await page.locator('#build-count').innerText()).startsWith('1 /')) throw new Error('Tower placement did not register');
  await page.getByRole('button', { name: /Begin wave 1/ }).click();
  await page.waitForFunction(
    () => document.querySelector('#hostile-count')?.textContent?.includes('hostiles active'),
    null,
    { timeout: 10_000 },
  ).catch(async () => {
    const status = await page.locator('#hostile-count').innerText();
    throw new Error(`Wave did not spawn enemies within 10 seconds: ${status}`);
  });
  await page.getByRole('button', { name: 'Pause game' }).click();
  if (!(await page.locator('#wave-state').innerText()).includes('PAUSED')) throw new Error('Pause control did not pause the game');
  await page.getByRole('button', { name: 'Restart campaign' }).click();
  await page.getByRole('button', { name: 'Start baseline' }).click();
  await page.waitForTimeout(1500);
  const bench = await page.locator('#lab-detail').innerText();
  for (const count of ['5,000 enemies', '100 towers', '1,000 projectiles']) if (!bench.includes(count)) throw new Error(`Stress fixture missing ${count}: ${bench}`);
  if (errors.length) throw new Error(`Browser errors: ${errors.join(' | ')}`);
  console.log(JSON.stringify({ result: 'PASS', url, campaign: 'placement, wave, pause, restart', stress: bench, consoleErrors: errors.length }, null, 2));
} finally {
  await browser.close();
}
