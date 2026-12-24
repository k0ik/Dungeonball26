// The Meadow's look, "Woodland & Red Clay" (design doc: Themes): a fantasy
// woodland clearing, painted in the dungeon's manner (moonlit.js: angular,
// softly faceted shapes lit from the upper left), but of soft things:
//   - the floor: red clay, broad overlapping planes of slightly different
//     tone, no seams or outlines, a stone half buried here and there;
//   - turf: woodland greens in broad patches, short angular blades in
//     clusters of uneven size and density, a few wildflowers;
//   - cliff faces: a thin ochre topsoil, then dark earth in broken layers
//     and facets, with stones and roots, darker toward the foot;
//   - each level's turf edges, dressed along its real outlines: a brighter,
//     ragged fringe of blades (levelMaps).
// The textures carry their colour (textures.woodland, sRGB); all drawn from
// fixed seeds, in world space, rows running with z.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { rng, canvas, toTexture } from './textures.js';
import { rgb, css, lum, span, mod, poly, boxOf, slab, wrapped, toned, shard, cached, flat, outlineOf } from './moonlit.js';

const W = CONFIG.textures.woodland;

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const pick = (R, list) => list[Math.floor(R() * list.length)];

/** Fill a shape at every wrap it needs. */
function stamp(g, size, pts, color, alpha = 1, wrapY = true) {
  wrapped(size[0], size[1], boxOf(pts), (ox, oy) => {
    poly(g, pts, ox, oy);
    g.fillStyle = css(color, alpha);
    g.fill();
  }, wrapY);
}

/** Stones sunk in the ground: soil dark round them, lapped up over the near side. */
function sunk(g, size, u, R, n, [lo, hi], ground, W) {
  for (let i = 0; i < n; i++) {
    const s = span(R, lo, hi) * u;
    const x = R() * size[0];
    const y = R() * size[1];
    const pts = shard(R, x, y, s, s * span(R, 0.5, 0.68), (R() - 0.5) * 0.5, 6 + Math.floor(R() * 2));
    const col = toned(rgb(W.stone), R, 0.08);
    const seed = Math.floor(R() * 1e6) + 1;
    stamp(g, size, pts.map(([px, py]) => [px + (px - x) * 0.14, py + (py - y) * 0.16 + s * 0.1]), lum(ground, 0.58), 0.7);
    wrapped(size[0], size[1], boxOf(pts), (ox, oy) => slab(g, pts.map(([px, py]) => [px + ox, py + oy]), col, rng(seed), u, { relief: Math.min(0.8, (s / u) * 3), facet: 0.07 }));
  }
}

/** The floor: compacted red clay (or another theme's earth, in its own style `S`: colours, planes and stones as textures.woodland's clay). */
export function clayCanvas(S = W, seed = 911) {
  const px = S.clayPx;
  const u = px / S.clayTiles;
  const size = [px, px];
  const [c, g] = canvas(px, px);
  const R = rng(seed);
  const base = rgb(S.clay);
  const light = rgb(S.clayLight);
  const dark = rgb(S.clayDark);
  g.fillStyle = css(base);
  g.fillRect(0, 0, px, px);
  // Broad planes, wide rather than tall (the ground lies flat), each only a
  // little lighter or darker; smaller ones settle over their edges.
  for (const [n, lo, hi, k, a] of S.clayPlanes) {
    for (let i = 0; i < n; i++) {
      const s = span(R, lo, hi) * u;
      const t = R();
      const col = t < 0.5 ? mix(base, light, (0.5 - t) * 2 * k) : mix(base, dark, (t - 0.5) * 2 * k);
      stamp(g, size, shard(R, R() * px, R() * px, s, s * span(R, 0.32, 0.62), (R() - 0.5) * 0.7, 5 + Math.floor(R() * 4)), col, a);
    }
  }
  sunk(g, size, u, R, S.clayStones, [0.1, 0.2], base, S);
  sunk(g, size, u, R, S.clayPebbles, [0.035, 0.07], base, S);
  return c;
}

/**
 * A tuft of short blades standing up the screen (or along `turn` from up):
 * angular slivers fanned from one foot, dark ones behind, light in front.
 */
function tuft(g, x, y, h, R, tones, n = 5, turn = 0) {
  const ct = Math.cos(turn);
  const st = Math.sin(turn);
  for (let i = 0; i < n; i++) {
    const col = lum(tones[Math.min(tones.length - 1, Math.floor((i / n) * tones.length + R() * 0.8))], span(R, 0.94, 1.06));
    const lean = (R() - 0.5) * 1.5;
    const len = h * span(R, 0.55, 1.1) * (1 - Math.abs(lean) * 0.25);
    const w = h * span(R, 0.09, 0.16);
    const fx = (R() - 0.5) * h * 0.5;
    const blade = [[fx - w * 0.6, 0], [fx + lean * len * 0.3 - w, -len * 0.45], [fx + lean * len * 0.75, -len], [fx + lean * len * 0.35 + w, -len * 0.5], [fx + w * 0.6, 0]];
    poly(g, blade.map(([a, b]) => [x + a * ct - b * st, y + a * st + b * ct]));
    g.fillStyle = css(col);
    g.fill();
  }
}

/** A wildflower: four or five angular petals and a golden heart. */
function flower(g, x, y, r, R, color) {
  const n = R() < 0.6 ? 5 : 4;
  const a0 = R() * 6.28;
  poly(g, shard(R, x + r * 0.15, y + r * 0.4, r * 1.15, r * 0.8, 0, 7));
  g.fillStyle = 'rgba(28,38,14,0.45)';
  g.fill();
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * 6.28;
    const at = (k, d) => [x + Math.cos(a + d) * r * k, y + Math.sin(a + d) * r * k * 0.78];
    poly(g, [[x, y], at(0.75, -0.52), at(1.08, -0.16), at(1.05, 0.22), at(0.72, 0.52)]);
    g.fillStyle = css(lum(color, Math.sin(a) > 0.2 ? 0.88 : 1.02));
    g.fill();
  }
  poly(g, shard(R, x, y, r * 0.3, r * 0.26, 0, 5));
  g.fillStyle = css(rgb(W.flowerHeart));
  g.fill();
}

const greens = () => ({ dark: rgb(W.grassDark), base: rgb(W.grass), mid: mix(rgb(W.grass), rgb(W.grassLight), 0.45), light: rgb(W.grassLight), tip: lum(rgb(W.grassLight), 1.14) });

/** Turf. */
export function turfCanvas() {
  const px = W.turfPx;
  const u = px / W.turfTiles;
  const size = [px, px];
  const [c, g] = canvas(px, px);
  const R = rng(923);
  const G = greens();
  g.fillStyle = css(G.base);
  g.fillRect(0, 0, px, px);
  // Broad tonal patches under the blades.
  for (const [n, lo, hi, a] of [[90, 0.6, 1.7, 0.45], [420, 0.18, 0.6, 0.42], [700, 0.07, 0.2, 0.4]]) {
    for (let i = 0; i < n; i++) {
      const s = span(R, lo, hi) * u;
      stamp(g, size, shard(R, R() * px, R() * px, s, s * span(R, 0.4, 0.75), R() * 3, 6 + Math.floor(R() * 3)), mix(G.base, R() < 0.55 ? G.dark : G.mid, span(R, 0.3, 0.9)), a);
    }
  }
  // Blades, thick in some places and nearly bare in others: each patch has
  // its own density, height and tone.
  const patches = Array.from({ length: 34 }, () => ({ x: R() * px, y: R() * px, much: R() ** 1.4, tall: span(R, 0.75, 1.35), lit: R() }));
  const tufts = [];
  for (let i = 0; i < W.tufts; i++) {
    const x = R() * px;
    const y = R() * px;
    let near = Infinity;
    let at = patches[0];
    for (const p of patches) {
      const d = Math.hypot(mod(p.x - x + px / 2, px) - px / 2, mod(p.y - y + px / 2, px) - px / 2) * span(R, 0.7, 1.3); // (loosely: they blend at their edges)
      if (d < near) { near = d; at = p; }
    }
    if (R() > 0.12 + at.much) continue;
    const h = span(R, W.blade[0], W.blade[1]) * at.tall * u;
    const tones = at.lit < 0.35 ? [G.dark, G.dark, G.base] : at.lit < 0.8 ? [G.dark, G.base, G.mid] : [G.base, G.mid, G.mid, mix(G.mid, G.light, 0.5)];
    tufts.push({ x, y, h, n: 3 + Math.floor(R() * 4), tones, seed: Math.floor(R() * 1e6) + 1 });
  }
  // A few proper clumps, brighter, standing out of the rest.
  for (let i = 0; i < W.clumps; i++) tufts.push({ x: R() * px, y: R() * px, h: span(R, 0.17, 0.27) * u, n: 7 + Math.floor(R() * 4), tones: [G.dark, G.base, G.mid, mix(G.mid, G.light, 0.6)], seed: Math.floor(R() * 1e6) + 1 });
  // Near ones over far ones, across the wrap too.
  const all = [...tufts, ...tufts.filter((t) => t.y < u).map((t) => ({ ...t, y: t.y + px }))].sort((a, b) => a.y - b.y);
  for (const t of all) for (const ox of [-px, 0, px]) if (t.x + ox > -u && t.x + ox < px + u) tuft(g, t.x + ox, t.y, t.h, rng(t.seed), t.tones, t.n);
  // Wildflowers in small, stray groups.
  for (let i = 0; i < W.flowerGroups; i++) {
    const x = R() * px;
    const y = R() * px;
    const color = rgb(R() < 0.55 ? W.cream : W.yellow);
    const n = 1 + Math.floor(R() * 3.4);
    for (let k = 0; k < n; k++) {
      const fx = x + (k ? (R() - 0.5) * 0.65 * u : 0);
      const fy = y + (k ? (R() - 0.5) * 0.4 * u : 0);
      const r = span(R, 0.075, 0.12) * u;
      const seed = Math.floor(R() * 1e6) + 1;
      wrapped(px, px, { x: fx - r * 2, y: fy - r * 2, w: r * 4, h: r * 4 }, (ox, oy) => flower(g, fx + ox, fy + oy, r, rng(seed), color));
    }
  }
  return c;
}

/** A root: a tapering crooked limb that forks as it goes. */
function root(g, size, x, y, a, len, w, R, u, forks = 2) {
  const col = rgb(W.root);
  const n = 3 + Math.floor(R() * 2);
  for (let i = 0; i < n; i++) {
    const x2 = x + Math.cos(a) * (len / n);
    const y2 = y + Math.sin(a) * (len / n);
    const w2 = w * 0.74;
    const px = -Math.sin(a);
    const py = Math.cos(a);
    const limb = (o, k) => [[x + px * w * k + o, y + py * w * k + o], [x2 + px * w2 * k + o, y2 + py * w2 * k + o], [x2 - px * w2 * k + o, y2 - py * w2 * k + o], [x - px * w * k + o, y - py * w * k + o]];
    stamp(g, size, limb(0.012 * u, 1.35), lum(rgb(W.cliff), 0.42), 0.85, false);
    stamp(g, size, limb(0, 1), lum(col, span(R, 0.88, 1)), 1, false);
    // (Lit along its upper side.)
    stamp(g, size, [[x + px * w * 0.9, y + py * w * 0.9], [x2 + px * w2 * 0.9, y2 + py * w2 * 0.9], [x2 + px * w2 * 0.2, y2 + py * w2 * 0.2]].map(([p, q]) => (py < 0 ? [p, q] : [p - px * w * 1.1, q - py * w * 1.1])), lum(col, 1.28), 0.7, false);
    if (forks && i > 0 && R() < 0.75) root(g, size, x2, y2, a + (R() < 0.5 ? -1 : 1) * span(R, 0.5, 1), len * span(R, 0.35, 0.55), w2 * 0.75, R, u, forks - 1);
    x = x2;
    y = y2;
    w = w2;
    a += (R() - 0.5) * 0.9;
  }
}

/** One cliff face, `H` px high: topsoil, dark earth, stones, roots, the turf hanging over. */
function cliff(seed, Wd, H, u, full) {
  const [c, g] = canvas(Wd, H);
  const size = [Wd, H];
  const R = rng(seed);
  const earth = rgb(W.cliff);
  g.fillStyle = css(earth);
  g.fillRect(0, 0, Wd, H);
  // Broken layers: long lenses of slightly different earth, none running far.
  for (let i = 0; i < W.sideTiles * (full ? 9 : 5); i++) {
    const s = span(R, 0.25, 0.8) * u;
    stamp(g, size, shard(R, R() * Wd, span(R, 0.2, 1) * H, s, s * span(R, 0.07, 0.2), (R() - 0.5) * 0.16, 6), lum(earth, R() < 0.5 ? span(R, 1.08, 1.26) : span(R, 0.72, 0.9)), 0.75, false);
  }
  // Blocky facets of hard earth: a lit plane, a shaded foot, a dark crack beside.
  for (let i = 0; i < W.sideTiles * (full ? 7 : 5); i++) {
    const s = span(R, 0.14, 0.34) * u;
    const x = R() * Wd;
    const y = span(R, 0.35, 0.95) * H;
    const p = shard(R, x, y, s, s * span(R, 0.45, 0.75), (R() - 0.5) * 0.5, 5 + Math.floor(R() * 2));
    stamp(g, size, p.map(([a, b]) => [a + 0.014 * u, b + 0.026 * u]), lum(earth, 0.45), 0.9, false);
    const k = Math.floor(R() * 1e6) + 1;
    const col = toned(lum(earth, span(R, 1.0, 1.32)), R, 0.06);
    wrapped(Wd, H, boxOf(p), (ox) => slab(g, p.map(([a, b]) => [a + ox, b]), col, rng(k), u, { relief: 0.4, facet: 0.12 }), false);
  }
  // Stones set in it.
  for (let i = 0; i < (full ? W.cliffStones : W.cliffStones * 0.5); i++) {
    const s = span(R, 0.045, 0.1) * u;
    const p = shard(R, R() * Wd, span(R, 0.45, 0.9) * H, s, s * 0.68, (R() - 0.5) * 0.4, 6);
    const k = Math.floor(R() * 1e6) + 1;
    const col = toned(rgb(W.stone), R, 0.1);
    stamp(g, size, p.map(([a, b]) => [a + 0.01 * u, b + 0.02 * u]), lum(earth, 0.45), 0.9, false);
    wrapped(Wd, H, boxOf(p), (ox) => slab(g, p.map(([a, b]) => [a + ox, b]), col, rng(k), u, { relief: 0.35, facet: 0.08 }), false);
  }
  // The topsoil: a thin ochre band whose lower edge breaks up into the dark.
  const soil = rgb(W.topsoil);
  const n = W.sideTiles * 9;
  const deep = Array.from({ length: n }, () => (R() < 0.1 ? 0.12 : span(R, 0.22, 0.36)) * (full ? 1 : 1.5) * H);
  for (let i = 0; i < n; i++) {
    const x0 = (i / n) * Wd;
    const x1 = ((i + 1) / n) * Wd;
    const [d0, d1] = [deep[i], deep[(i + 1) % n]];
    const xm = x0 + (x1 - x0) * span(R, 0.3, 0.7);
    const dm = (d0 + d1) / 2 + (R() - 0.5) * 0.07 * H;
    // Its own shadow on the earth, the band, and a lit lip.
    stamp(g, size, [[x0, 0], [x1, 0], [x1, d1 + 0.02 * u], [xm, dm + 0.026 * u], [x0, d0 + 0.02 * u]], lum(earth, 0.5), 0.75, false);
    poly(g, [[x0 - 0.5, 0], [x1 + 0.5, 0], [x1 + 0.5, d1], [xm, dm], [x0 - 0.5, d0]]);
    g.fillStyle = css(lum(soil, span(R, 0.9, 1.05)));
    g.fill();
    if (R() < 0.5) stamp(g, size, [[x0, d0 * 0.45], [xm, dm * 0.4], [x1, d1 * 0.62], [xm, dm * 0.75]], lum(soil, span(R, 1.08, 1.2)), 0.6, false);
  }
  // Roots, here and there, out of the topsoil and down.
  if (full) {
    for (let i = 0; i < W.roots; i++) root(g, size, ((i + span(R, 0.15, 0.85)) / W.roots) * Wd, span(R, 0.3, 0.45) * H, 1.57 + (R() < 0.5 ? -1 : 1) * span(R, 0.35, 0.95), span(R, 0.45, 0.65) * H, 0.02 * u, R, u);
  }
  // Darker toward the foot.
  const foot = g.createLinearGradient(0, H * 0.3, 0, H);
  foot.addColorStop(0, 'rgba(22,12,10,0)');
  foot.addColorStop(1, 'rgba(22,12,10,0.7)');
  g.fillStyle = foot;
  g.fillRect(0, 0, Wd, H);
  // The turf's ragged edge hanging over, with its shadow.
  const G = greens();
  for (const [col, len, step, shade] of [[[14, 16, 8], 0.25, 0.05, true], [G.dark, 0.21, 0.05], [G.mid, 0.17, 0.055], [G.light, 0.13, 0.07]]) {
    for (let x = 0; x < Wd; x += step * u) {
      const l = len * (full ? 1 : 1.6) * H * span(R, 0.35, 1) * (0.72 + 0.28 * Math.sin((x / Wd) * 6.283 * 7 + len * 30));
      const w = span(R, 0.03, 0.055) * u;
      const lean = (R() - 0.5) * 0.05 * u;
      stamp(g, size, [[x - w, -1], [x + w, -1], [x + lean + w * 0.35, l * 0.7], [x + lean * 1.6, l]], lum(col, span(R, 0.93, 1.07)), shade ? 0.4 : 1, false);
    }
  }
  return c;
}

/** The cliff faces: a full wall's strip below, a half-wall's above (as the dungeon's: see moonlit.faceCanvas). */
export function cliffCanvas() {
  const u = W.sidePxPerTile;
  const wide = W.sideTiles * u;
  const h = Math.round(CONFIG.render.wallHeight * u);
  const half = Math.round(h * CONFIG.render.halfWallShare);
  const [c, g] = canvas(wide, h + half);
  g.drawImage(cliff(941, wide, h, u, true), 0, half);
  g.drawImage(cliff(953, wide, half, u, false), 0, 0);
  return c;
}

const turfOnce = cached(turfCanvas);
const clayOnce = cached(clayCanvas);
export const clayTexture = cached(() => flat(clayOnce(), W.clayTiles));
export const turfTexture = cached(() => flat(turfOnce(), W.turfTiles));
export const cliffTexture = cached(() => {
  const t = toTexture(cliffCanvas(), { color: true });
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.userData.tiles = W.sideTiles;
  t.userData.walls = 1 + CONFIG.render.halfWallShare;
  return t;
});

/**
 * A level's own maps: `cap`, its turf with every edge dressed along the real
 * wall outlines, and `moss`, the little that lies on the clay at the cliffs'
 * feet. (`walls` and `solids` as in moonlit.levelCanvases.)
 */
export function levelCanvases({ width, height }, walls, solids = null) {
  const pad = 1;
  const w = width + pad * 2;
  const h = height + pad * 2;
  const u = Math.floor(Math.min(W.capPxPerTile, Math.sqrt(W.capMaxPx / (w * h))));
  const lay = (g, tile, tiles) => {
    // A tiling texture, where it would lie by itself.
    const k = (tiles * u) / tile.width;
    const p = g.createPattern(tile, 'repeat');
    p.setTransform(new DOMMatrix().translate(pad * u, pad * u).scale(k));
    return p;
  };
  const [cap, g] = canvas(w * u, h * u);
  g.fillStyle = lay(g, turfOnce(), W.turfTiles);
  g.fillRect(0, 0, w * u, h * u);
  const clay = lay(g, clayOnce(), W.clayTiles);
  const [moss, mg] = canvas(w * u, h * u);
  const R = rng(width * 71 + height * 13 + walls.length);
  const G = greens();
  const lines = solids ? [...solids, ...walls] : walls;
  for (const p of lines) {
    const o = outlineOf(p);
    const at = (s) => {
      const [x, z] = o.point(s);
      const [nx, nz] = o.normal(s);
      return [(x + pad) * u, (z + pad) * u, -nx, -nz]; // (facing out over the floor)
    };
    // The fringe: blades leaning out over the edge, dark, then mid, then the
    // sunlit ones; thicker in places.
    for (const [tones, step, len, back] of [[[G.dark, G.base], 0.13, 0.23, 0.14], [[G.base, G.mid], 0.1, 0.22, 0.09], [[G.mid, G.mid, G.light], 0.085, 0.2, 0.05], [[G.light, G.tip], 0.2, 0.17, 0.03]]) {
      for (let s = R() * step; s < o.S; s += step * span(R, 0.6, 1.5)) {
        const [x, y, nx, ny] = at(s);
        const wave = 0.75 + 0.35 * Math.sin(s * 2.1 + p.length) * Math.sin(s * 0.73);
        const b = back * span(R, 0.6, 1.5) * u;
        tuft(g, x - nx * b, y - ny * b, len * wave * u, R, tones, 3, Math.atan2(nx, -ny) + (R() - 0.5) * 1.7);
      }
    }
    // Where the turf's edge faces away up the screen no cliff shows below it:
    // there the raggedness is cut into the edge itself, clay between the blades.
    g.fillStyle = clay;
    for (let s = 0; s < o.S; s += span(R, 0.05, 0.14)) {
      const [x, y, nx, ny] = at(s);
      if (ny > -0.35) continue;
      const d = span(R, 0.02, W.ragged) * u;
      const t = span(R, 0.02, 0.05) * u;
      const k = (R() - 0.5) * 0.04 * u;
      poly(g, [[x + ny * t + nx * 3, y - nx * t + ny * 3], [x - ny * t + nx * 3, y + nx * t + ny * 3], [x - nx * d + ny * k, y - ny * d - nx * k]]);
      g.fill();
    }
  }
  // At the cliffs' feet: a crumb of fallen earth or a pebble, now and then.
  for (const p of solids ?? walls) {
    const o = outlineOf(p);
    for (let s = R() * W.fallEvery; s < o.S; s += span(R, 0.4, 1.6) * W.fallEvery) {
      const [x, z] = o.point(s);
      const [nx, nz] = o.normal(s);
      const n = 1 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        const r = span(R, 0.03, i ? 0.06 : 0.11) * u;
        const d = span(R, 0.05, 0.3);
        const cx = (x + pad - nx * d + (R() - 0.5) * 0.4) * u;
        const cy = (z + pad - nz * d + (R() - 0.5) * 0.4) * u;
        const pts = shard(R, cx, cy, r, r * 0.64, (R() - 0.5) * 0.6, 6);
        poly(mg, pts, r * 0.1, r * 0.22);
        mg.fillStyle = css(lum(rgb(W.clay), 0.5), 0.7);
        mg.fill();
        slab(mg, pts, toned(rgb(W.stone), R, 0.1), R, u, { relief: Math.min(0.7, (r / u) * 5), facet: 0.08 });
      }
    }
  }
  return { cap, moss, pad, pxPerTile: u };
}

/** The same as textures, with where they lie (textures.setLevelMaps). */
export function levelMaps(level, walls, solids) {
  const { cap, moss, pad } = levelCanvases(level, walls, solids);
  const tex = (c) => {
    const t = toTexture(c, { repeat: false, color: true });
    t.flipY = false;
    return t;
  };
  return { cap: tex(cap), moss: tex(moss), rect: [-pad, -pad, 1 / (level.width + pad * 2), 1 / (level.height + pad * 2)] };
}
