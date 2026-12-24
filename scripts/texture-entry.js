// Bundled by scripts/export-textures.mjs: draws the dungeon's raw canvas textures.
import { parseLevel } from '../src/level.js';
import { floorCanvas, rubbleCanvas, faceCanvas, levelCanvases } from '../src/render/moonlit.js';
import { wallOutlines } from '../src/render/wallOutlines.js';

window.drawTextures = (text) => {
  const level = parseLevel(text, 'export');
  const t0 = performance.now();
  const floor = floorCanvas();
  const rubble = rubbleCanvas();
  const faces = faceCanvas();
  const t1 = performance.now();
  const { walls, solids } = wallOutlines(level);
  const { cap, moss } = levelCanvases(level, walls, solids);
  const t2 = performance.now();
  const url = (c) => c.toDataURL('image/png');
  return { ms: [t1 - t0, t2 - t1].map(Math.round), images: { 'floor': url(floor), 'wall-cap': url(cap), 'wall-face': url(faces), 'rubble': url(rubble), 'wall-moss': url(moss) } };
};
