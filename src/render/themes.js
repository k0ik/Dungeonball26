// Level themes (design doc: Themes): the same tiles, objects and enemies,
// drawn with different artwork. A level picks one with a `theme:` line under
// its grid (src/level.js); the dungeon is the default.
//
// Each theme gives the surfaces (texture makers from textures.js), the
// colours the level's faces are tinted with (multiplied by the textures:
// themes with coloured textures tint near-white), the background past the
// level, and the light: how bright the board is away from any light pool,
// and the dark frame round the screen, and how strong the bloom is.

import { CONFIG } from '../config.js';
import { stoneTexture, courseTexture, grassTexture, earthTexture, strataTexture } from './textures.js';

const C = CONFIG.colors;

export const THEMES = {
  // The dungeon: flagstones, stone-block walls, darkness all round.
  dungeon: {
    name: 'Dungeon',
    surfaces: { floor: stoneTexture, cap: stoneTexture, sides: courseTexture, halfOffset: 0 },
    colors: { floor: C.floorA, wallTop: C.wallTop, halfWallTop: C.halfWallTop, wallFront: C.wallFront, wallSide: C.wallSide, wallBack: C.wallBack },
    background: C.background,
    borderFade: CONFIG.render.borderFade,
    ambient: CONFIG.lighting.ambient,
    vignette: CONFIG.lighting.vignette,
    bloom: 0.6, // the glow's strength, a share of render.bloom.strength (it reads heavier on dark stone)
  },
  // The meadow (your mockup): outdoors. Packed earth underfoot; the walls
  // are banks of earth, grass on top with a ragged fringe hanging over
  // bands of tan, orange and red-brown soil; grass and pebbles run on past
  // the level; it's daylight (the board barely dims away from the pools).
  meadow: {
    name: 'Meadow',
    surfaces: { floor: earthTexture, cap: grassTexture, sides: strataTexture, halfOffset: 0.5 },
    // (Near white: the textures carry the colour; the sides shade by which way they face.)
    colors: { floor: 0xe7e7e7, wallTop: 0xe7e7e7, halfWallTop: 0xdcdcdc, wallFront: 0xd8d8d8, wallSide: 0xc6c6c6, wallBack: 0xb4b4b4 },
    background: 0x45662a, // the grass past the last ring, a little darker
    borderFade: 0.97,
    ambient: 0.82,
    vignette: 0.25,
    bloom: 1,
  },
};

export const THEME_NAMES = Object.keys(THEMES);

/** The theme called `name`, or the dungeon. */
export const themeOf = (name) => THEMES[name] ?? THEMES.dungeon;
