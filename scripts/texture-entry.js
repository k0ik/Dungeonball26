// Bundled by scripts/export-textures.mjs: draws a theme's raw canvas textures.
import { parseLevel } from '../src/level.js';
import { floorCanvas, earthCanvas, faceCanvas, levelCanvases } from '../src/render/moonlit.js';
import * as woodland from '../src/render/woodland.js';
import * as palace from '../src/render/palace.js';
import * as cavern from '../src/render/cavern.js';
import { wallOutlines } from '../src/render/wallOutlines.js';

window.drawTextures = (text) => {
  const level = parseLevel(text, 'export');
  const url = (c) => c.toDataURL('image/png');
  const time = (f) => { const t = performance.now(); const v = f(); return [v, Math.round(performance.now() - t)]; };
  const themes = {
    dungeon: [() => ({ 'floor': floorCanvas(), 'earth': earthCanvas(), 'wall-face': faceCanvas() }), levelCanvases],
    meadow: [() => ({ 'floor': woodland.clayCanvas(), 'turf': woodland.turfCanvas(), 'wall-face': woodland.cliffCanvas() }), woodland.levelCanvases],
    caverns: [() => ({ 'floor': cavern.earthFloorCanvas(), 'earth': cavern.beyondCanvas(), 'wall-face': cavern.rockFaceCanvas() }), cavern.levelCanvases],
    palace: [() => ({ 'floor': palace.woodCanvas(), 'wall-face': palace.paperCanvas() }), palace.levelCanvases],
  };
  const [draw, lay] = themes[level.theme];
  const [shared, a] = time(draw);
  const { walls, solids } = wallOutlines(level);
  const [own, b] = time(() => lay(level, walls, solids));
  const all = { ...shared, 'wall-cap': own.cap, ...(own.moss ? { 'wall-moss': own.moss } : {}) };
  return { ms: [a, b], images: Object.fromEntries(Object.entries(all).map(([k, c]) => [k, url(c)])) };
};
