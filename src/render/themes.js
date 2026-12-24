// Level themes (design doc: Themes): the same tiles, objects and enemies,
// drawn with different artwork. A level picks one with a `theme:` line under
// its grid (src/level.js); the dungeon is the default.
//
// Each theme gives the surfaces (texture makers from textures.js), the
// colours the level's faces are tinted with (multiplied by the textures:
// themes with coloured textures tint near-white), the background past the
// level, and the light: how bright the board is away from any light pool,
// and the dark frame round the screen, and how strong the bloom is.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { grassTexture, earthTexture, strataTexture } from './textures.js';
import { floorTexture, earthTexture as groundTexture, faceTexture, levelMaps } from './moonlit.js';

const M = CONFIG.textures.moonlit;
const DUNGEON_AMBIENT = 0.72;

/**
 * The vertex tint (sRGB hex) that turns a texture painted in `painted` into
 * `want`: the shader shows texture × 1.25 × tint, worked in linear light,
 * so a tint of linear 0.8 (0xe7e7e7) shows the texture as painted. `light`
 * folds in the board's light, for things the pools never reach past (the
 * rings fading into the background).
 */
function tintFor(want, painted, light = 1) {
  const w = new THREE.Color(want);
  const p = new THREE.Color(painted);
  const k = (a, b) => Math.min(1, (a / Math.max(b, 1e-4)) * 0.8 / light);
  return new THREE.Color(k(w.r, p.r), k(w.g, p.g), k(w.b, p.b)).getHex();
}

export const THEMES = {
  // The dungeon, "Classic Cool Moonlit" (render/moonlit.js): slate
  // flagstones, pale masonry walls, a little moss; a cool blue-grey light
  // with your torch a warm amber pool. The textures carry the colour
  // (textures.moonlit); the tints only shade the faces by which way they
  // face, after the palette (side #535D6B, back #485260, half-wall tops #9199A5).
  dungeon: {
    name: 'Dungeon',
    surfaces: {
      floor: floorTexture,
      cap: groundTexture, // (past the level; its own walls' tops are laid per level)
      sides: faceTexture,
      halfOffset: 1 / (1 + CONFIG.render.halfWallShare), // half-walls have a strip of their own
      wrapSides: true,
      contact: M.contact,
    },
    levelMaps, // each level's coping, laid to its wall outlines
    colors: {
      floor: tintFor(0x4f5c72, M.floor),
      wallTop: 0xe7e7e7,
      halfWallTop: tintFor(0x9199a5, M.wallTop),
      wallFront: 0xe7e7e7,
      wallSide: tintFor(0x535d6b, M.wallFront),
      wallBack: tintFor(0x485260, M.wallFront),
    },
    background: 0x0e0c0c, // underground: the earth goes off into the dark
    dimBackground: true, // it goes dark with the room in the kill cam
    ringEnd: tintFor(0x0e0c0c, M.earth, DUNGEON_AMBIENT), // the rings past the level fade into the background
    borderFade: 0.89,
    ambient: DUNGEON_AMBIENT,
    ambientTint: [0.86, 0.98, 1.16], // moonlight
    vignette: 0.6,
    vignetteFrom: '42%', // it starts further in than the usual 55%, to draw the eye to the room
    vignetteColor: '10, 13, 20', // a cool dark
    torch: { gain: [5.2, 1.45, -1.6], pools: 0.4, light: 0xffc078, sword: 0xfff0dc }, // amber on the stone (see lighting.setTorch); the palette's #FFC078 on objects
    bloom: 0.35, // the glow's strength, a share of render.bloom.strength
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
