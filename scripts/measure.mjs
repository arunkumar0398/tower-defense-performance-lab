import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const url = process.env.BENCH_URL ?? 'http://127.0.0.1:4173/';
const repeats = Number(process.env.BENCH_REPEATS ?? 3);
const executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch({
  headless: true,
  ...(executablePath ? { executablePath } : {}),
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const records = [];
try {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.locator('#game-canvas canvas').waitFor({ state: 'visible', timeout: 20_000 });
  for (let step = 0; step < 4; step++) {
    for (let repeat = 0; repeat < repeats; repeat++) {
      if (step === 0 && repeat === 0) await page.locator('#benchmark-button').click();
      else if (repeat === 0) await page.locator('#next-optimization').click();
      else await page.locator('#benchmark-button').click();
      await page.waitForFunction(() => document.querySelector('#lab-detail')?.textContent?.includes('10s result'), null, { timeout: 180_000 });
      const row = await page.locator('#lab-detail').innerText();
      const title = await page.locator('#lab-detail').getAttribute('title');
      records.push({ step, repeat: repeat + 1, row, detail: title });
      console.log(JSON.stringify(records.at(-1)));
    }
  }
  await mkdir('artifacts', { recursive: true });
  await writeFile('artifacts/performance-results.json', JSON.stringify({ url, browser: await browser.version(), viewport: '1440x1000', deviceScaleFactor: 1, warmupSeconds: 5, measurementSeconds: 10, repeats, records }, null, 2));
} finally {
  await browser.close();
}
