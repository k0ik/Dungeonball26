// The wall outlines as polygons, for drawing: full walls, and walls together
// with half-walls (null when the level has none). Block levels (curviness 1)
// have no rounded geometry, so theirs are traced here with square corners.

import { CONFIG } from '../config.js';
import { buildWallGeometry, loopPolygons } from '../wallGeometry.js';

const W = CONFIG.walls;
export const chords = (r) => Math.max(W.minChords, Math.ceil(r * W.chordsPerTile));

export function wallOutlines(level) {
  const half = level.tiles.some((r) => r.includes('half'));
  const isSolid = (t) => t === 'wall' || t === 'half';
  const walls = level.geometry ?? buildWallGeometry(level, 0, 0, []);
  const solids = half ? (level.geometry ? level.solidGeometry : buildWallGeometry(level, 0, 0, [], { solid: isSolid })) : null;
  return { walls: loopPolygons(walls, chords), solids: solids && loopPolygons(solids, chords) };
}
