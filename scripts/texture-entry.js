// Bundled by scripts/export-textures.mjs: draws the dungeon's raw canvas textures.
import { parseLevel } from '../src/level.js';
import { floorCanvas, earthCanvas, faceCanvas, levelCanvases } from '../src/render/moonlit.js';
import * as woodland from '../src/render/woodland.js';
import { wallOutlines } from '../src/render/wallOutlines.js';

window.drawTextures = (text) => {
  const level = parseLevel(text, 'export');
  const url = (c) => c.toDataURL('image/png');
  const time = (f) => { const t = performance.now(); const v = f(); return [v, Math.round(performance.now() - t)]; };
  const meadow = level.theme === 'meadow';
  const [shared, a] = time(() => meadow
    ? { 'floor': woodland.clayCanvas(), 'turf': woodland.turfCanvas(), 'wall-face': woodland.cliffCanvas() }
    : { 'floor': floorCanvas(), 'earth': earthCanvas(), 'wall-face': faceCanvas() });
  const { walls, solids } = wallOutlines(level);
  const [own, b] = time(() => (meadow ? woodland.levelCanvases : levelCanvases)(level, walls, solids));
  const all = { ...shared, 'wall-cap': own.cap, 'wall-moss': own.moss };
  return { ms: [a, b], images: Object.fromEntries(Object.entries(all).map(([k, c]) => [k, url(c)])) };
};
