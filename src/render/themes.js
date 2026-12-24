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
import { floorTexture, earthTexture as groundTexture, faceTexture, levelMaps } from './moonlit.js';
import * as woodland from './woodland.js';
import * as palace from './palace.js';
import * as cavern from './cavern.js';
import { royalBarrel, royalChest, royalGate, royalExit } from './palaceProps.js';

const M = CONFIG.textures.moonlit;
const D = CONFIG.textures.woodland;
const P = CONFIG.textures.palace;
const V = CONFIG.textures.cavern;
const CAVERN_AMBIENT = 0.86;
const PALACE_AMBIENT = 0.86;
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
  // The meadow, "Woodland & Red Clay" (render/woodland.js): a clearing of
  // red clay sunk in woodland turf, dark earth cliffs between them. Plain
  // daylight: no torch pool, only a breath of warmth round your ball.
  meadow: {
    name: 'Meadow',
    ground: 'dirt', // balls roll and knock on earth (their sounds: game.js)...
    dirt: { dust: [0xa5795a, 0x8a5a42], crumbs: [0x5c3f31, 0x896045, 0x6b4634], clods: [0x5c3f31, 0x7a5540, 0x6b4634, 0x896045, 0x5a7826] }, // ...and knock this off the walls: soil, and a little turf
    surfaces: {
      floor: woodland.clayTexture,
      cap: woodland.turfTexture,
      sides: woodland.cliffTexture,
      halfOffset: 1 / (1 + CONFIG.render.halfWallShare), // half-walls have a strip of their own
      wrapSides: true,
      contact: D.contact,
    },
    levelMaps: woodland.levelMaps, // each level's turf edges, along its wall outlines
    // (0xe7e7e7 shows a texture as painted; the sides shade by which way they face.)
    colors: { floor: 0xe7e7e7, wallTop: 0xe7e7e7, halfWallTop: 0xdedede, wallFront: 0xe7e7e7, wallSide: 0xd2d2d2, wallBack: 0xc0c0c0 },
    background: 0x2f3d1a, // the woods, off past the turf
    dimBackground: true,
    ringEnd: tintFor(0x2f3d1a, D.grass),
    borderFade: 0.95,
    ambient: 1,
    vignette: 0.28,
    vignetteColor: '16, 18, 8',
    torch: { gain: [0.16, 0.13, 0.07], pools: 0.22, light: 0xfff0d8, lightScale: 0.35, sword: 0xb4d2ff },
    bloom: 0.7,
  },
  // The caverns, "Spider's Lair" (render/cavern.js): between the Meadow's earth
  // and the Dungeon's masonry: packed plum-brown earth between walls of
  // fractured grey-violet rock, cobwebs across their tops. Dim, faintly
  // violet, with your torch a warm amber.
  caverns: {
    name: 'Caverns',
    ground: 'dirt',
    dirt: { dust: [0x84737b, 0x6d5d66], crumbs: [0x5c4d55, 0x8d818c, 0x4c3e45], clods: [0x8d818c, 0x74697a, 0x5c4d55] }, // dusty earth and chips of rock
    surfaces: {
      floor: cavern.earthFloorTexture,
      cap: cavern.beyondTexture, // (past the level: dark rocky earth)
      sides: cavern.rockFaceTexture,
      halfOffset: 1 / (1 + CONFIG.render.halfWallShare),
      wrapSides: true,
      contact: V.contact,
    },
    levelMaps: cavern.levelMaps, // (its rock is geometry of its own...)
    bed: 0.1, // ...so the plain walls are only what's down in its gaps, this share of their height
    colors: { floor: 0xe7e7e7, wallTop: 0xe7e7e7, halfWallTop: 0x777777, wallFront: 0x3c3c3c, wallSide: 0x3c3c3c, wallBack: 0x3c3c3c },
    background: 0x211c24,
    dimBackground: true,
    ringEnd: tintFor(0x211c24, V.earth, CAVERN_AMBIENT),
    borderFade: 0.86,
    ambient: CAVERN_AMBIENT,
    ambientTint: [1, 0.97, 1.03],
    vignette: 0.55,
    vignetteFrom: '45%',
    vignetteColor: '17, 13, 20',
    torch: { gain: [3.1, 2, 0.2], pools: 0.4, light: 0xefc17d, sword: 0xfff0dc },
    bloom: 0.4,
  },
  // The palace of a rich and somewhat sinister monarch (render/palace.js):
  // walnut boards, striped aubergine wallpaper over dark baseboards, caps of
  // clean-cut limestone, and barrels and chests of its own
  // (render/palaceProps.js). Candlelight: warm all over, golden round you.
  palace: {
    name: 'Palace',
    surfaces: {
      floor: palace.woodTexture,
      cap: palace.beyondTexture, // (past the level: warm darkness)
      sides: palace.paperTexture,
      halfOffset: 1 / (1 + CONFIG.render.halfWallShare),
      wrapSides: true,
      sidePeriod: P.sideTiles / P.stripeGroups, // so the stripes keep their spacing right round a pillar
      contact: P.contact,
    },
    levelMaps: palace.levelMaps,
    props: { barrel: () => royalBarrel(), explosive: () => royalBarrel(true), chest: royalChest, door: royalGate, exit: royalExit },
    colors: { floor: 0xe7e7e7, wallTop: 0xe7e7e7, halfWallTop: 0xd6d6d6, wallFront: 0xe7e7e7, wallSide: 0xd0d0d0, wallBack: 0xbcbcbc },
    background: 0x201917,
    dimBackground: true,
    ringEnd: tintFor(0x201917, P.beyond, PALACE_AMBIENT),
    borderFade: 0.8,
    ambient: PALACE_AMBIENT,
    ambientTint: [1.06, 0.98, 0.94],
    vignette: 0.5,
    vignetteFrom: '45%',
    vignetteColor: '22, 12, 8',
    torch: { gain: [1.75, 1.35, 0.6], pools: 0.4, light: 0xffcf85, sword: 0xfff0dc },
    bloom: 0.45,
  },
};

export const THEME_NAMES = Object.keys(THEMES);

/** The theme called `name`, or the dungeon. */
export const themeOf = (name) => THEMES[name] ?? THEMES.dungeon;
