// The art contact sheet: every enemy, object, wall and floor in the game,
// rendered with the game's own 3D models, one labelled close-up each, flat-lit
// (no bloom, light pools, vignette or HP bars), from a lower angle than the
// game's camera. One PNG per theme, for art reference (e.g. briefing an image
// model on new looks).
//
// Usage: npm run contact-sheet -- [output folder] [theme]   (default: dist/, every theme)
// Needs Playwright and its Chromium installed (globally is fine).

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

// Playwright isn't one of this project's packages: load it from wherever it's
// installed (require finds a global install; an import from here wouldn't).
const { chromium } = createRequire(import.meta.url)('playwright');

const outDir = resolve(process.argv[2] ?? 'dist');
const THEMES = process.argv[3] ? [process.argv[3]] : ['dungeon', 'meadow', 'caverns', 'palace'];
mkdirSync(outDir, { recursive: true });
const page = join(tmpdir(), `dungeonball-sheet-${process.pid}.html`);
execSync(`node scripts/build-web-page.mjs "${page}"`, { stdio: 'inherit' });

// What to show, in order: [map character, label]. A new enemy, object or tile
// shows up only once it's added here. Doors stand in a wall ('#' either side).
const ITEMS = [
  ['S', 'Player'], ['1', 'Goblin'], ['m', 'Brute'], ['i', 'Ice Ball'], ['l', 'Sticky Icky'], ['p', 'Rubber'], ['t', 'Tarantula'],
  ['g', 'Golem'], ['L', 'Lava Golem'], ['j', 'Jekyll'], ['h', 'Ghost'], ['e', 'All-Seeing Eye'], ['D', 'Training Dummy'], ['$', 'Gold Ball'],
  ['d', 'Bomb'], ['O', 'Barrel'], ['E', 'Red Barrel'], ['C', 'Chest'], ['C', 'Open Chest'], ['*', 'Coin'], ['+', 'Potion'], ['/', 'Sword'],
  [']', 'Shield'], ['r', 'Red Key'], ['b', 'Blue Key'], ['y', 'Yellow Key'], ['R', 'Red Door'], ['B', 'Blue Door'], ['Y', 'Yellow Door'],
  ['X', 'Exit'], ['#', 'Wall Block'], ['=', 'Half Wall'], ['_', 'Pit'], ['~', 'Lava'], ['u', 'Divot'], ['n', 'Bump'],
  ['>', 'Arrow Tile'], ['@', 'Blue Portal'], ['&', 'Green Portal'], ['.', 'Floor'], ['W', 'Outer Wall'],
];
const COLS = 7;
const SP_ = 4; // tiles between items
const rows = Math.ceil(ITEMS.length / COLS);
const W = COLS * SP_ + 4;
const H = rows * SP_ + 6;
const grid = Array.from({ length: H }, (_, r) => Array.from({ length: W }, (_, c) => (r === 0 || c === 0 || r === H - 1 || c === W - 1 ? '#' : '.')));
const spots = [];
ITEMS.forEach(([ch, label], k) => {
  const col = 2 + (k % COLS) * SP_ + 1;
  const row = 2 + Math.floor(k / COLS) * SP_ + 1;
  if (ch === 'W') { spots.push({ label, x: 2 + SP_ * 1.5 + 1, z: 1.0, wall: true }); return; } // (a straight stretch of the top wall, between two columns)
  grid[row][col] = ch;
  if ('RBY'.includes(ch)) { grid[row][col - 1] = '#'; grid[row][col + 1] = '#'; }
  spots.push({ label, x: col + 0.5, z: row + 0.5, open: label === 'Open Chest' });
});
// The portals' twins, out of the way in the bottom row.
grid[H - 2][2] = '@';
grid[H - 2][W - 3] = '&';



const textFor = (theme) => '3' + grid.map((r) => r.join('')).join('\n').slice(1) + `\ntheme: ${theme}`;

const exe = ['/opt/pw-browsers/chromium'].find((p) => existsSync(p));
const browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of THEMES) {
  const page_ = await browser.newPage({ viewport: { width: 900, height: 900 } });
  const errors = [];
  page_.on('pageerror', (e) => errors.push(String(e)));
  await page_.goto(`file://${page}#fight`);
  await page_.waitForTimeout(2500);
  await page_.evaluate((t) => { window.__theme = t; }, theme);
  await page_.evaluate((text) => window.game.playLevel({ id: 'sheet', name: 'sheet', text }), textFor(theme));
  await page_.waitForTimeout(4000);
  const data = await page_.evaluate(async ({ spots }) => {
  const g = window.game;
  // Everything visible and still: ghosts solid, the loop stopped, one chest open.
  for (const s of spots) if (s.open) g.objectsView.openChest(g.world.statics.find((o) => o.x === s.x && o.z === s.z));
  for (const b of g.world.balls) { b.phased = false; b.vx = 0; b.vz = 0; }
  await new Promise((r) => setTimeout(r, 800));
  window.requestAnimationFrame = () => 0;
  await new Promise((r) => setTimeout(r, 200));
  let scene = g.heroView.object; while (scene.parent) scene = scene.parent;
  const THREE_Camera = g.viewCam.camera.constructor;
  const cam = new THREE_Camera(30, 1, 0.05, 100);
  // Even light, no pools, no bloom (rendered straight, not through the bloom pass).
  g.lighting.setAmbient(1);
  g.lighting.update(0, { x: -500, z: -500, vx: 0, vz: 0, radius: 0.3 }, [], [], [], []);
  const r = g.renderer;
  r.setPixelRatio(1);
  const S = 300;
  r.setSize(S, S, false);
  const shots = [];
  const el = (35 * Math.PI) / 180;
  for (const s of spots) {
    const d = s.wall ? 4.2 : 3.0;
    const ty = s.wall ? 0.25 : 0.3;
    cam.position.set(s.x, ty + d * Math.sin(el), s.z + d * Math.cos(el));
    cam.lookAt(s.x, ty, s.z);
    cam.updateMatrixWorld();
    r.render(scene, cam);
    shots.push(r.domElement.toDataURL('image/png'));
  }
  // The sheet: a grid of shots with labels.
  const COLS = 7, PAD = 10, LAB = 34;
  const rows = Math.ceil(shots.length / COLS);
  const cv = document.createElement('canvas');
  cv.width = COLS * (S + PAD) + PAD;
  cv.height = rows * (S + LAB + PAD) + PAD + 50;
  const c = cv.getContext('2d');
  c.fillStyle = '#16151a'; c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#e8e4da'; c.font = 'bold 26px system-ui, sans-serif'; c.textAlign = 'left';
  c.fillText(`Dungeonball: every object, enemy, wall and floor (theme: ${window.__theme[0].toUpperCase() + window.__theme.slice(1)})`, PAD, 34);
  for (let k = 0; k < shots.length; k++) {
    const img = new Image(); img.src = shots[k]; await img.decode();
    const x = PAD + (k % COLS) * (S + PAD);
    const y = 50 + PAD + Math.floor(k / COLS) * (S + LAB + PAD);
    c.drawImage(img, x, y);
    c.fillStyle = '#e8e4da'; c.font = '600 20px system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText(spots[k].label, x + S / 2, y + S + 24);
  }
  return cv.toDataURL('image/png');
}, { spots });
  const file = join(outDir, `contact-${theme}.png`);
  writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
  console.log(`wrote ${file}${errors.length ? `  (page errors: ${errors.join('; ')})` : ''}`);
  await page_.close();
}
await browser.close();
unlinkSync(page); // (the temporary game page)
