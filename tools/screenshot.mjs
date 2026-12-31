// Takes a 1440×900 screenshot of the served build: node tools/screenshot.mjs <url> <out.png> [waitForText]
import { chromium } from '@playwright/test';

const [url, out, waitFor] = process.argv.slice(2);
if (!url || !out) {
  console.error('Usage: node tools/screenshot.mjs <url> <out.png> [text to wait for]');
  process.exit(1);
}
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', (message) => console.log(`[console] ${message.text()}`));
await page.goto(url);
if (waitFor) await page.getByText(waitFor).first().waitFor({ timeout: 120_000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: out });
await browser.close();
