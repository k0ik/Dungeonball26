// A theme's raw canvas textures as PNGs (a level's own theme: the dungeon's or the Meadow's), straight from the code that
// draws them (no renderer, no lighting): the floor, a level's wall caps (its
// coping is laid per level), the wall faces, the earth outside and the wall moss.
//
// Usage: npm run export-textures -- [output folder] [level file name]
//   (defaults: dist/textures, long-hall)
// Needs Playwright and its Chromium installed (globally is fine).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = resolve(process.argv[2] ?? 'dist/textures');
const level = process.argv[3] ?? 'long-hall';
mkdirSync(out, { recursive: true });
const result = await build({ configFile: false, logLevel: 'warn', build: { write: false, lib: { entry: 'scripts/texture-entry.js', formats: ['iife'], name: 'tex' } } });
const js = (Array.isArray(result) ? result[0] : result).output[0].code;
const exe = ['/opt/pw-browsers/chromium'].find((p) => existsSync(p));
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.addScriptTag({ content: js });
const { ms, images } = await page.evaluate((t) => window.drawTextures(t), readFileSync(`src/levels/${level}.txt`, 'utf8'));
for (const [name, url] of Object.entries(images)) {
  const file = join(out, `${name}${name.startsWith('wall-cap') || name === 'wall-moss' ? `-${level}` : ''}.png`);
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  console.log(`wrote ${file}`);
}
console.log(`drawn in ${ms[0]} ms (shared textures), ${ms[1]} ms (this level's caps)`);
await browser.close();
