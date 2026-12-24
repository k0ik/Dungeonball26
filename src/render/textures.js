// Procedural textures (design doc: "Visuals: warmth and mood"), drawn on a
// canvas at load: flagstones for the floor and wall tops, stone courses for
// wall sides, planks and iron hoops for barrels, planks for chests, and a
// soft shade map that darkens the floor where it meets a wall. Surface
// textures are grey "multipliers": 0.8 is neutral (the shader scales by 1.25),
// so the baked colours stay as they were on average.

import * as THREE from 'three';
import { lavaPixels } from './lavaPattern.js';
import { CONFIG } from '../config.js';
import { tileAt } from '../level.js';

const T = CONFIG.textures;

/** Small seeded random, so the textures look the same every load. */
export function rng(seed) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

const grey = (v) => {
  const n = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${n},${n},${n})`;
};

/** Fine speckle over the whole canvas, `amount` either side of the base. */
function speckle(g, w, h, rand, amount, size = 2) {
  for (let i = 0; i < (w * h) / (size * size * 3); i++) {
    g.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${rand() * amount})`;
    g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), size, size);
  }
}

export function toTexture(c, { repeat = true, color = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/**
 * Flagstones: a grid of square half-tile stones, some merged into big
 * one-tile squares, each its own tone, with dark grout and a little speckle.
 * Covers `T.floorTiles` tiles each way, tiling.
 */
let stoneTex = null;
export function stoneTexture() {
  if (stoneTex) return stoneTex;
  const px = T.floorTiles * T.pxPerTile;
  const [c, g] = canvas(px, px);
  const rand = rng(7);
  g.fillStyle = grey(T.grout);
  g.fillRect(0, 0, px, px);
  const n = T.floorTiles * 2; // half-tile cells
  const cell = px / n;
  const gap = T.groutPx;
  const used = Array.from({ length: n }, () => new Array(n).fill(false));
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if (used[r][col]) continue;
      // Some stones span 2×2 cells (a whole tile), when the room is free.
      const big = r + 1 < n && col + 1 < n && !used[r][col + 1] && !used[r + 1][col] && !used[r + 1][col + 1] && rand() < T.bigStones;
      const k = big ? 2 : 1;
      for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) used[r + i][col + j] = true;
      const x = col * cell;
      const y = r * cell;
      const size = cell * k;
      const tone = 0.8 + (rand() - 0.5) * T.stoneTone * 2;
      g.fillStyle = grey(tone);
      g.beginPath();
      g.roundRect(x + gap / 2, y + gap / 2, size - gap, size - gap, gap);
      g.fill();
      // A faint lighter top edge and darker bottom edge: worn, slightly domed.
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(x + gap, y + gap, size - gap * 2, size * 0.14);
      g.fillStyle = 'rgba(0,0,0,0.07)';
      g.fillRect(x + gap, y + size * 0.84, size - gap * 2, size * 0.16 - gap);
    }
  }
  speckle(g, px, px, rand, 0.12);
  stoneTex = toTexture(c);
  return stoneTex;
}

/**
 * Wall sides: courses of near-square stone blocks, `T.wallCourses` rows up the wall's
 * height, joints staggered, two tiles wide (u) by the wall's height (v).
 */
let courseTex = null;
export function courseTexture() {
  if (courseTex) return courseTex;
  const w = 2 * T.pxPerTile;
  const h = T.pxPerTile;
  const [c, g] = canvas(w, h);
  const rand = rng(11);
  g.fillStyle = grey(T.grout * 0.9);
  g.fillRect(0, 0, w, h);
  const rows = T.wallCourses;
  const rowH = h / rows;
  const gap = T.groutPx;
  for (let r = 0; r < rows; r++) {
    let x = r % 2 ? -rowH * 0.9 : 0;
    while (x < w) {
      const bw = rowH * (1 + rand() * 0.3); // near-square blocks, not bricks
      const right = Math.min(x + bw, w + rowH * 2);
      const tone = 0.8 + (rand() - 0.5) * T.stoneTone * 2.2;
      for (const dx of [0, w]) {
        g.fillStyle = grey(tone);
        g.fillRect(x - dx + gap / 2, r * rowH + gap / 2, right - x - gap, rowH - gap);
        g.fillStyle = 'rgba(255,255,255,0.07)';
        g.fillRect(x - dx + gap / 2, r * rowH + gap / 2, right - x - gap, rowH * 0.15);
      }
      x = right;
    }
  }
  speckle(g, w, h, rand, 0.12);
  courseTex = toTexture(c);
  return courseTex;
}

/**
 * A barrel's side: vertical staves with dark seams and wood grain, two iron
 * hoops. A colour map (white = the material's colour) for the cylinder's
 * side UVs (u around, v up).
 */
let barrelTex = null;
export function barrelTexture() {
  if (barrelTex) return barrelTex;
  const [c, g] = canvas(256, 128);
  const rand = rng(3);
  const staves = 12;
  const sw = 256 / staves;
  for (let i = 0; i < staves; i++) {
    g.fillStyle = grey(0.86 + rand() * 0.14);
    g.fillRect(i * sw, 0, sw, 128);
    // Grain: thin wavy darker lines along the stave.
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.lineWidth = 1;
    for (let k = 0; k < 3; k++) {
      const x0 = i * sw + 3 + rand() * (sw - 6);
      g.beginPath();
      g.moveTo(x0, 0);
      g.bezierCurveTo(x0 + 2, 40, x0 - 2, 88, x0 + 1, 128);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(i * sw, 0, 1.5, 128);
  }
  // Iron hoops near the top and bottom (v runs bottom to top; canvas y down).
  for (const y of [18, 98]) {
    g.fillStyle = 'rgb(70,66,62)';
    g.fillRect(0, y, 256, 11);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(0, y + 1, 256, 2);
  }
  barrelTex = toTexture(c, { color: true });
  barrelTex.wrapT = THREE.ClampToEdgeWrapping;
  return barrelTex;
}

/**
 * A barrel's staves for the 3D-hooped barrel (no painted hoops), plain or
 * cracked: split staves, dark splits and a few chips (a colour map).
 */
const staveTex = {};
export function staveTexture(cracked = false) {
  const key = cracked ? 'cracked' : 'plain';
  if (staveTex[key]) return staveTex[key];
  const [c, g] = canvas(256, 128);
  const rand = rng(cracked ? 9 : 3);
  const staves = 12;
  const sw = 256 / staves;
  for (let i = 0; i < staves; i++) {
    g.fillStyle = grey(0.84 + rand() * 0.16);
    g.fillRect(i * sw, 0, sw, 128);
    g.strokeStyle = 'rgba(0,0,0,0.14)';
    g.lineWidth = 1;
    for (let k = 0; k < 3; k++) {
      const x0 = i * sw + 3 + rand() * (sw - 6);
      g.beginPath();
      g.moveTo(x0, 0);
      g.bezierCurveTo(x0 + 2, 40, x0 - 2, 88, x0 + 1, 128);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(i * sw, 0, 2, 128);
  }
  if (cracked) {
    // Splits running down the staves from the top, jagged, with dark gaps.
    g.strokeStyle = 'rgba(20,10,5,0.85)';
    for (let n = 0; n < 7; n++) {
      let x = rand() * 256;
      let y = 0;
      g.lineWidth = 2 + rand() * 2.5;
      g.beginPath();
      g.moveTo(x, y);
      const len = 50 + rand() * 60;
      while (y < len) {
        y += 6 + rand() * 10;
        x += (rand() - 0.5) * 8;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // Chips: darker patches where splinters came away.
    for (let n = 0; n < 6; n++) {
      g.fillStyle = 'rgba(30,15,5,0.55)';
      g.beginPath();
      const x = rand() * 256;
      const y = rand() * 50;
      g.moveTo(x, y);
      for (let k = 0; k < 5; k++) g.lineTo(x + (rand() - 0.3) * 18, y + (rand() - 0.2) * 14);
      g.fill();
    }
  }
  staveTex[key] = toTexture(c, { color: true });
  staveTex[key].wrapT = THREE.ClampToEdgeWrapping;
  return staveTex[key];
}

/** The red barrel's front plate: a gold shield with a black bomb on it (transparent round it). */
let bombPlate = null;
export function bombPlateTexture() {
  if (bombPlate) return bombPlate;
  const [c, g] = canvas(128, 144);
  const shield = () => {
    g.beginPath();
    g.moveTo(10, 12);
    g.lineTo(118, 12);
    g.lineTo(118, 70);
    g.quadraticCurveTo(116, 112, 64, 136);
    g.quadraticCurveTo(12, 112, 10, 70);
    g.closePath();
  };
  shield();
  g.fillStyle = '#2a1d14';
  g.fill();
  g.save();
  g.translate(64, 74);
  g.scale(0.88, 0.88);
  g.translate(-64, -74);
  shield();
  g.fillStyle = '#e3b65a';
  g.fill();
  g.restore();
  // The bomb: a round body, a stubby neck and a curled fuse.
  g.fillStyle = '#3a2a1e';
  g.beginPath();
  g.arc(60, 82, 25, 0, Math.PI * 2);
  g.fill();
  g.fillRect(70, 50, 12, 14);
  g.strokeStyle = '#3a2a1e';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(76, 50);
  g.quadraticCurveTo(80, 34, 94, 38);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.beginPath();
  g.arc(51, 73, 7, 0, Math.PI * 2);
  g.fill();
  bombPlate = toTexture(c, { repeat: false, color: true });
  return bombPlate;
}

/** A chest's wood: horizontal planks with seams and grain (a colour map). */
let chestTex = null;
export function chestTexture() {
  if (chestTex) return chestTex;
  const [c, g] = canvas(128, 128);
  const rand = rng(5);
  const planks = 4;
  const ph = 128 / planks;
  for (let i = 0; i < planks; i++) {
    g.fillStyle = grey(0.86 + rand() * 0.14);
    g.fillRect(0, i * ph, 128, ph);
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    for (let k = 0; k < 2; k++) {
      const y0 = i * ph + 4 + rand() * (ph - 8);
      g.beginPath();
      g.moveTo(0, y0);
      g.bezierCurveTo(40, y0 + 2, 88, y0 - 2, 128, y0 + 1);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(0, i * ph, 128, 1.5);
  }
  chestTex = toTexture(c, { color: true });
  return chestTex;
}

/**
 * Soft corner shading for a level: a small map, white over open floor and
 * black under walls, blurred, so the floor darkens toward every wall.
 * Rounded levels draw the true outline (`polys`, from loopPolygons); block
 * levels draw wall tiles. Returns { texture, rect } where rect maps world
 * (x, z) to the map's UVs: uv = (xz - rect.xy) * rect.zw.
 */
export function cornerShade(level, polys = null, contact = null) {
  const ppt = contact ? contact.pxPerTile : T.shadePxPerTile;
  const pad = 2; // tiles of margin, so the blur doesn't wrap at the edges
  const w = (level.width + pad * 2) * ppt;
  const h = (level.height + pad * 2) * ppt;
  const [c, g] = canvas(w, h);
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  const X = (x) => (x + pad) * ppt;
  if (polys) {
    g.beginPath();
    for (const poly of polys) {
      poly.forEach((p, i) => (i ? g.lineTo(X(p.x), X(p.z)) : g.moveTo(X(p.x), X(p.z))));
      g.closePath();
    }
    g.fill('evenodd');
  } else {
    for (let row = 0; row < level.height; row++) {
      for (let col = 0; col < level.width; col++) {
        if (tileAt(level, col, row) !== 'wall') g.fillRect(X(col), X(row), ppt, ppt);
      }
    }
  }
  // Blur in a second canvas (a filter applies to what's drawn next).
  const [c2, g2] = canvas(w, h);
  g2.filter = `blur(${T.shadeBlurTiles * ppt}px)`;
  g2.drawImage(c, 0, 0);
  if (contact) {
    // Two shadows in one map: red, the wide soft one, falling a little away
    // from the light; green, a tight one hugging the walls' feet.
    const layer = (blur, dx, dy, color) => {
      const [t, tg] = canvas(w, h);
      tg.fillStyle = '#000';
      tg.fillRect(0, 0, w, h);
      tg.filter = `blur(${blur * ppt}px)`;
      tg.drawImage(c, dx * ppt, dy * ppt);
      tg.filter = 'none';
      tg.globalCompositeOperation = 'multiply';
      tg.fillStyle = color;
      tg.fillRect(0, 0, w, h);
      return t;
    };
    g2.filter = 'none';
    g2.drawImage(layer(contact.softBlur, contact.fall[0], contact.fall[1], '#f00'), 0, 0);
    g2.globalCompositeOperation = 'lighter';
    g2.drawImage(layer(contact.tightBlur, 0, 0, '#0f0'), 0, 0);
  }
  const texture = toTexture(c2, { repeat: false });
  texture.flipY = false; // canvas rows run with z
  return { texture, rect: new THREE.Vector4(-pad, -pad, 1 / (level.width + pad * 2), 1 / (level.height + pad * 2)) };
}

// The level's corner shade, swapped in by buildLevelView for each level;
// and its theme's surfaces (setSurfaceTheme): floor, wall tops, wall sides.
const surfaceUniforms = {
  uStoneTex: { value: null }, // the floor
  uCapTex: { value: null }, // wall and half-wall tops
  uCourseTex: { value: null }, // wall sides
  uFloorScale: { value: 1 / T.floorTiles }, // world tiles -> texture repeats (each texture's userData.tiles)
  uCapScale: { value: 1 / T.floorTiles },
  uSideScale: { value: 0.5 },
  uSideRise: { value: 1 }, // share of the side texture's height that is one wall high
  uSideWrap: { value: 0 }, // 1: side textures run round each outline (the aSide attribute); 0: by world x or z
  uCapMap: { value: null }, // a level's own wall tops (setLevelMaps), or clear
  uMossMap: { value: null }, // and what grows on its floor along the walls
  uMapRect: { value: new THREE.Vector4(0, 0, 0, 0) },
  uHalfOffset: { value: 0 }, // half-walls show their sides' texture from this far up (0: the bottom half; 0.5: the top half, a grass fringe and all)
  uShadeTex: { value: null },
  uShadeRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  uShadeDepth: { value: 0 },
  uContact: { value: new THREE.Vector2(0, 0) }, // a theme's contact shadow: how dark the soft and the tight parts get (0, 0: the plain corner shade)
};
let blankShade = null;

/** Set (or clear, with null) the corner shade for the level being shown. */
export function setCornerShade(shade) {
  if (!blankShade) {
    const [c, g] = canvas(2, 2);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 2, 2);
    blankShade = toTexture(c, { repeat: false });
  }
  const old = surfaceUniforms.uShadeTex.value;
  if (old && old !== blankShade) old.dispose();
  surfaceUniforms.uShadeTex.value = shade?.texture ?? blankShade;
  if (shade) surfaceUniforms.uShadeRect.value.copy(shade.rect);
}

/**
 * Texture a flat floor or wall material (MeshBasicMaterial with baked vertex
 * colours) by world position, so the pattern follows any outline: `floor`
 * gets flagstones and the corner shade; `wall` gets flagstone caps on top
 * and stone courses up its sides (the side picked from the face's normal,
 * worked out from screen-space derivatives).
 */
export function stoneSurface(material, kind) {
  surfaceUniforms.uStoneTex.value ??= stoneTexture();
  surfaceUniforms.uCapTex.value ??= stoneTexture();
  surfaceUniforms.uCourseTex.value ??= courseTexture();
  surfaceUniforms.uShadeDepth.value = T.shadeDepth;
  if (!surfaceUniforms.uCapMap.value) setLevelMaps(null);
  if (!surfaceUniforms.uShadeTex.value) setCornerShade(null);
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey.bind(material);
  const wall = kind === 'wall' || kind === 'half';
  const half = kind === 'half';
  material.onBeforeCompile = (shader, renderer) => {
    prev?.call(material, shader, renderer);
    Object.assign(shader.uniforms, surfaceUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSide;\nvarying vec2 vSide;\nvarying vec3 vSurfWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSide = aSide;\nvSurfWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSurfWorld;
uniform sampler2D uStoneTex;
uniform sampler2D uCapTex;
uniform sampler2D uCourseTex;
uniform float uHalfOffset;
uniform float uFloorScale;
uniform float uCapScale;
uniform float uSideScale;
uniform float uSideRise;
uniform float uSideWrap;
uniform sampler2D uCapMap;
uniform sampler2D uMossMap;
uniform vec4 uMapRect;
varying vec2 vSide;
uniform sampler2D uShadeTex;
uniform vec4 uShadeRect;
uniform float uShadeDepth;
uniform vec2 uContact;
vec3 surfaceTone() {
  vec3 p = vSurfWorld;
${
  wall
    ? `  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
  if (abs(n.y) > 0.5) {
    vec3 tiled = texture2D(uCapTex, p.xz * uCapScale).rgb;
    // The level's own coping, where its map reaches (both sampled always, so their mip levels hold at the border).
    vec2 at = (p.xz - uMapRect.xy) * uMapRect.zw;
    vec3 laid = texture2D(uCapMap, at).rgb;
    bool on = uMapRect.z > 0.0 && all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)));
    return (on ? laid : tiled) * 1.25;
  }
  float u = abs(n.x) > abs(n.z) ? p.z : p.x;
  u = mix(u, vSide.x, vSide.y * uSideWrap);
  return texture2D(uCourseTex, vec2(u * uSideScale, p.y / ${CONFIG.render.wallHeight.toFixed(3)} * uSideRise${half ? ' + uHalfOffset' : ''})).rgb * 1.25;`
    : `  vec3 stone = texture2D(uStoneTex, p.xz * uFloorScale).rgb * 1.25;
  vec3 shades = texture2D(uShadeTex, (p.xz - uShadeRect.xy) * uShadeRect.zw).rgb;
  float shade = shades.r;
  if (uMapRect.z > 0.0) {
    vec4 moss = texture2D(uMossMap, (p.xz - uMapRect.xy) * uMapRect.zw);
    stone = mix(stone, moss.rgb * 1.25, moss.a);
  }
  if (uContact.y > 0.0) {
    // Exaggerated ambient occlusion (both maps read a half right at a wall's foot).
    float soft = clamp((1.0 - shade) * 1.7, 0.0, 1.0);
    float tight = smoothstep(0.03, 0.36, 1.0 - shades.g);
    return stone * (1.0 - uContact.x * soft) * (1.0 - uContact.y * tight);
  }
  return stone * mix(1.0 - uShadeDepth, 1.0, shade);`
}
}`,
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= surfaceTone();');
  };
  material.customProgramCacheKey = () => `stone-${kind}|${prevKey()}`;
  return material;
}

/**
 * Swap the surfaces for a theme (render/themes.js): `floor`, `cap` (wall
 * tops) and `sides` (wall sides) are texture makers; `halfOffset` is where
 * half-walls' sides start up the side texture.
 */
export function setSurfaceTheme({ floor, cap, sides, halfOffset = 0, wrapSides = false, contact = null }) {
  const U = surfaceUniforms;
  U.uContact.value.set(contact?.soft ?? 0, contact?.tight ?? 0);
  U.uStoneTex.value = floor();
  U.uCapTex.value = cap();
  U.uCourseTex.value = sides();
  // Each texture covers userData.tiles tiles (the old ones: textures.floorTiles; sides two).
  U.uFloorScale.value = 1 / (U.uStoneTex.value.userData.tiles ?? T.floorTiles);
  U.uCapScale.value = 1 / (U.uCapTex.value.userData.tiles ?? T.floorTiles);
  U.uSideScale.value = 1 / (U.uCourseTex.value.userData.tiles ?? 2);
  U.uSideRise.value = 1 / (U.uCourseTex.value.userData.walls ?? 1);
  U.uSideWrap.value = wrapSides ? 1 : 0;
  U.uHalfOffset.value = halfOffset;
}

let clearMap = null;
/**
 * A level's own maps, from its theme (moonlit.levelMaps): { cap, moss, rect },
 * or null for a theme whose wall tops just tile. The last level's are freed.
 */
export function setLevelMaps(maps) {
  const U = surfaceUniforms;
  clearMap ??= toTexture(canvas(2, 2)[0], { repeat: false });
  for (const k of ['uCapMap', 'uMossMap']) if (U[k].value && U[k].value !== clearMap) U[k].value.dispose();
  U.uCapMap.value = maps?.cap ?? clearMap;
  U.uMossMap.value = maps?.moss ?? clearMap;
  if (maps) U.uMapRect.value.set(...maps.rect);
  else U.uMapRect.value.set(0, 0, 0, 0);
}

// --- The Meadow theme (your mockup): an outdoor level ---------------------

/** A pebble: a grey rounded stone, lit on top, with a dark rim. */
function pebble(g, x, y, r, rand) {
  const tone = 140 + Math.floor(rand() * 40);
  g.fillStyle = 'rgba(40,30,25,0.35)';
  g.beginPath();
  g.ellipse(x + r * 0.15, y + r * 0.3, r * 1.05, r * 0.8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = `rgb(${tone},${tone - 4},${tone - 10})`;
  g.strokeStyle = 'rgba(50,42,38,0.9)';
  g.lineWidth = Math.max(1, r * 0.18);
  g.beginPath();
  g.ellipse(x, y, r, r * 0.75, (rand() - 0.5) * 0.6, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.ellipse(x - r * 0.25, y - r * 0.25, r * 0.4, r * 0.25, -0.4, 0, Math.PI * 2);
  g.fill();
}

/** Soft blotches of `colors` over the canvas (wrapping round its edges, so it tiles). */
function mottle(g, w, h, rand, colors, n, size) {
  for (let i = 0; i < n; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = size * (0.5 + rand());
    g.fillStyle = colors[Math.floor(rand() * colors.length)];
    for (const dx of [-w, 0, w]) {
      for (const dy of [-h, 0, h]) {
        g.beginPath();
        g.ellipse(x + dx, y + dy, r, r * (0.6 + rand() * 0.5), rand() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}

/** Grass (the meadow's wall tops and the land round the level): mottled green, tufts and pebbles. */
let grassTex = null;
export function grassTexture() {
  if (grassTex) return grassTex;
  const px = T.floorTiles * T.pxPerTile;
  const [c, g] = canvas(px, px);
  const rand = rng(21);
  g.fillStyle = '#6e9a34';
  g.fillRect(0, 0, px, px);
  mottle(g, px, px, rand, ['rgba(130,170,64,0.35)', 'rgba(88,128,40,0.35)', 'rgba(150,180,70,0.2)'], 90, px * 0.06);
  speckle(g, px, px, rand, 0.06);
  // Tufts: little fans of blades, dark at the root, lighter at the tips.
  const tufts = T.floorTiles * T.floorTiles * 1.6;
  for (let i = 0; i < tufts; i++) {
    const x = 24 + rand() * (px - 48);
    const y = 30 + rand() * (px - 50);
    const s = 26 + rand() * 14;
    const blades = 5 + Math.floor(rand() * 3);
    // A soft shadow at its root.
    g.fillStyle = 'rgba(40,70,20,0.35)';
    g.beginPath();
    g.ellipse(x, y + 1, s * 0.5, s * 0.16, 0, 0, Math.PI * 2);
    g.fill();
    for (let b = 0; b < blades; b++) {
      const a = -Math.PI / 2 + (b / (blades - 1) - 0.5) * 1.8 + (rand() - 0.5) * 0.3;
      const len = s * (0.7 + rand() * 0.5) * (1 - Math.abs(b / (blades - 1) - 0.5) * 0.6);
      const grad = g.createLinearGradient(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len);
      grad.addColorStop(0, '#568a26');
      grad.addColorStop(0.35, '#7fb53e');
      grad.addColorStop(1, '#c6e77c');
      g.fillStyle = grad;
      g.strokeStyle = 'rgba(46,80,18,0.25)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x - 3, y);
      g.quadraticCurveTo(x + Math.cos(a) * len * 0.5 - 2, y + Math.sin(a) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + 2, y + Math.sin(a) * len * 0.5, x + 3, y);
      g.fill();
      g.stroke();
    }
  }
  // Pebbles: a few, alone or in twos and threes.
  for (let i = 0; i < T.floorTiles * T.floorTiles * 1.4; i++) {
    const x = 16 + rand() * (px - 32);
    const y = 16 + rand() * (px - 32);
    pebble(g, x, y, 4 + rand() * 6, rand);
    if (rand() < 0.5) pebble(g, x + 10 + rand() * 8, y + 6 + rand() * 6, 2 + rand() * 3, rand);
  }
  grassTex = toTexture(c, { color: true });
  grassTex.flipY = false; // the canvas's top is north (up the screen): tufts stand up, pebbles lit from above

  return grassTex;
}

/** Packed earth (the meadow's floor): dark brown, softly mottled, a few small pebbles. */
let earthTex = null;
export function earthTexture() {
  if (earthTex) return earthTex;
  const px = T.floorTiles * T.pxPerTile;
  const [c, g] = canvas(px, px);
  const rand = rng(23);
  g.fillStyle = '#4a382d';
  g.fillRect(0, 0, px, px);
  mottle(g, px, px, rand, ['rgba(96,76,60,0.12)', 'rgba(50,36,28,0.14)'], 160, px * 0.035);
  speckle(g, px, px, rand, 0.08);
  for (let i = 0; i < T.floorTiles * T.floorTiles * 0.8; i++) {
    const x = 10 + rand() * (px - 20);
    const y = 10 + rand() * (px - 20);
    if (rand() < 0.35) pebble(g, x, y, 4 + rand() * 5, rand);
    else {
      // A crumb of earth.
      g.fillStyle = 'rgba(110,86,68,0.8)';
      g.beginPath();
      g.arc(x, y, 1.5 + rand() * 2.5, 0, Math.PI * 2);
      g.fill();
    }
  }
  earthTex = toTexture(c, { color: true });
  earthTex.flipY = false; // (as the grass: the canvas's top is north)

  return earthTex;
}

/**
 * The meadow's wall sides: a ragged grass fringe hanging over the top, then
 * bands of earth (tan, pale tan, orange-brown, red-brown) with wavy seams,
 * two tiles wide (u) by the wall's height (v; the top of the canvas is the
 * top of the wall). Half-walls show its top half.
 */
let strataTex = null;
export function strataTexture() {
  if (strataTex) return strataTex;
  const w = 2 * T.pxPerTile;
  const h = T.pxPerTile;
  const [c, g] = canvas(w, h);
  const rand = rng(29);
  // Bands, top to bottom: [bottom edge as a share of the height, colour].
  const bands = [
    [0.36, '#d29a62'],
    [0.56, '#e2b07a'],
    [0.78, '#c47a46'],
    [1.01, '#a95a38'],
  ];
  let top = () => 0.12 * h;
  for (const [edge, color] of bands) {
    const prevTop = top;
    const phase = rand() * 6;
    const bottom = (x) => edge * h + Math.sin((x / w) * Math.PI * 2 * 3 + phase) * 1.8 + Math.sin((x / w) * Math.PI * 2 * 7 + phase * 2) * 1.2;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, prevTop(0) - 2);
    for (let x = 0; x <= w; x += 4) g.lineTo(x, prevTop(x) - 2);
    for (let x = w; x >= 0; x -= 4) g.lineTo(x, bottom(x));
    g.closePath();
    g.fill();
    // A darker seam under the band, and a lighter lip along its top.
    g.strokeStyle = 'rgba(80,40,20,0.35)';
    g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= w; x += 4) (x ? g.lineTo : g.moveTo).call(g, x, bottom(x));
    g.stroke();
    top = bottom;
  }
  speckle(g, w, h, rand, 0.08);
  // The grass fringe: green over the top, its lower edge a row of ragged scallops.
  g.fillStyle = '#6e9a34';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  for (let x = w; x >= 0; x -= 6) g.lineTo(x, h * 0.1 + rand() * h * 0.06);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(60,100,30,0.6)';
  g.fillRect(0, h * 0.075, w, 2);
  strataTex = toTexture(c, { color: true });
  strataTex.wrapT = THREE.ClampToEdgeWrapping;
  return strataTex;
}

/**
 * Lava: plates of dark, cooling crust with glowing molten seams between
 * them, bright yellow in the narrowest cracks and orange out to the
 * plates' edges (Worley cells: each pixel's distance to the nearest
 * plate centre against the second nearest, wrapped so it tiles). Covers
 * two tiles each way; the lava's shader makes it churn (levelView.js).
 */
let lavaTex = null;
export function lavaTexture() {
  // Your pick from the noise experiments (number 10): eroded,
  // derivative-damped fBm through a charcoal-to-golden ramp (lavaPattern.js).
  if (lavaTex) return lavaTex;
  const { data, size } = lavaPixels();
  const [c, g] = canvas(size, size);
  const img = g.createImageData(size, size);
  img.data.set(data);
  g.putImageData(img, 0, 0);
  lavaTex = toTexture(c, { color: true });
  return lavaTex;
}
