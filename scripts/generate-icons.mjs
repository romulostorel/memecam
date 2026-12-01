// Renders assets/icon.svg into the PNG sizes the manifest references.
// The PNGs in public/icons are generated: edit the SVG and run `npm run icons`.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const source = pathToFileURL(resolve(root, 'assets/icon.svg')).href;
const sizes = [16, 32, 48, 128];

// The full browser in headless mode: the same download the end-to-end tests use.
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage();
for (const size of sizes) {
  // An SVG document without width/height fills the viewport, so the viewport is the icon.
  await page.setViewportSize({ width: size, height: size });
  await page.goto(source);
  await page.screenshot({
    path: resolve(root, `public/icons/icon-${size}.png`),
    omitBackground: true,
  });
}
await browser.close();
