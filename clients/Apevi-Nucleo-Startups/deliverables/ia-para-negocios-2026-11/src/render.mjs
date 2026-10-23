// Exporta cada <section data-out> de pecas.html como PNG em ../export
// e o PDF de visualização rápida (livro.html, que usa esses PNGs), em 16:9.
// Uso: NODE_PATH=$(npm root -g) node render.mjs   (playwright local ou global; fontes vêm do Google Fonts)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(dir, '../export');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 2000 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(path.join(dir, 'pecas.html')).href, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
for (const el of await page.$$('section[data-out]')) {
  const name = await el.getAttribute('data-out');
  await el.screenshot({ path: path.join(out, `${name}.png`) });
  console.log(`${name}.png`);
}

const livro = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await livro.goto(pathToFileURL(path.join(dir, 'livro.html')).href, { waitUntil: 'networkidle' });
await livro.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
await livro.pdf({ path: path.resolve(dir, '../Campanha-IA-para-Negocios-Apevi.pdf'), printBackground: true, preferCSSPageSize: true });
console.log('Campanha-IA-para-Negocios-Apevi.pdf');
await browser.close();
