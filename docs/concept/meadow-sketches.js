// Throwaway sketches behind docs/concept/meadow-crazy-8.jpg: eight looks for the
// Meadow theme. Not part of the game. To run: copy to src/, export the helpers it
// imports from render/moonlit.js (and a setRubble(canvas) there), import it from
// main.js, then call sketch(1..8) before loading a meadow level.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { THEMES } from './render/themes.js';
import { rng, canvas, toTexture } from './render/textures.js';
import { boxOf, walk, hewn, slab, wrapped, toned, creep, sprig, paving, outlineOf, rgb, css, lum, span, mod, poly, setRubble, levelCanvases, faceCanvas } from './render/moonlit.js';
const M = CONFIG.textures.moonlit;
const pick = (R, a) => a[Math.floor(R() * a.length)];
const shard = (R, cx, cy, rx, ry, rot, n = 4 + Math.floor(R() * 4)) => {
  const p = []; let a = R() * 6.28;
  for (let i = 0; i < n; i++) { a += (6.28 / n) * span(R, .6, 1.4); const k = span(R, .6, 1.1), x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k; p.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]); }
  return p;
};
const fillP = (g, p, c, a = 1) => { poly(g, p); g.fillStyle = css(c, a); g.fill(); };
const both = (W, H, p, f) => wrapped(W, H, boxOf(p), (ox, oy) => f(p.map(([x, y]) => [x + ox, y + oy])));
/** Overlapping flat planes: the dungeon's facets, for soft ground. */
function field(g, W, H, u, R, cols, n, [a, b], [al, ah], squash = .5, rot = .5) {
  for (let i = 0; i < n; i++) { const r = span(R, a, b) * u; const p = shard(R, R() * W, R() * H, r, r * span(R, squash * .7, squash * 1.4), (R() - .5) * rot); const c = lum(rgb(pick(R, cols)), span(R, .93, 1.07)), al_ = span(R, al, ah); both(W, H, p, (q) => fillP(g, q, c, al_)); }
}
/** Blades standing up the screen from (x, y): dark behind, light in front. */
function tuft(g, x, y, h, R, cols, k = 7, spread = .5) {
  for (let i = 0; i < k; i++) {
    const t = i / (k - 1 || 1), c = rgb(cols[Math.min(cols.length - 1, Math.floor(t * cols.length))]);
    const dx = (R() - .5) * h * spread * 1.3, hh = h * span(R, .5, 1), lean = dx * span(R, .6, 1.4) + (R() - .5) * h * .3, w = h * span(R, .05, .1);
    fillP(g, [[x + dx - w, y], [x + dx + lean * .4 - w * .7, y - hh * .55], [x + dx + lean, y - hh], [x + dx + lean * .4 + w * .7, y - hh * .5], [x + dx + w, y]], lum(c, span(R, .9, 1.1)));
  }
}
/** A carpet of tufts that tiles, near rows over far ones. */
function sward(g, W, H, u, R, cols, step, h, k = 5) {
  const L = [];
  for (let y = 0; y < H; y += step * u) for (let x = 0; x < W; x += step * u * 1.15) L.push([x + (R() - .5) * step * u, y + (R() - .5) * step * u * .9, span(R, h * .6, h * 1.25) * u, Math.floor(R() * 1e6) + 1]);
  const all = [...L, ...L.filter((t) => t[1] < u).map((t) => [t[0], t[1] + H, t[2], t[3]])].sort((a, b) => a[1] - b[1]);
  for (const [x, y, hh, s] of all) for (const ox of [-W, 0, W]) if (x + ox > -u && x + ox < W + u) tuft(g, x + ox, y, hh, rng(s), cols, k, .9);
}
/** A leaf in two planes, lit and shaded, with a hard shadow. */
function leaf(g, x, y, s, a, c, sh = .45) {
  const T = (pts, o = 0) => pts.map(([px, py]) => [x + (px * Math.cos(a) - py * Math.sin(a)) * s + o, y + (px * Math.sin(a) + py * Math.cos(a)) * s + o]);
  const up = [[-1, 0], [-.35, -.5], [.35, -.42], [1, 0]], dn = [[-1, 0], [-.35, .5], [.35, .42], [1, 0]];
  if (sh) fillP(g, T([...up, ...[...dn].reverse()], s * .3), [8, 12, 10], sh);
  const lit = Math.cos(a) > 0;
  fillP(g, T(up), lum(c, lit ? 1.13 : .82)); fillP(g, T(dn), lum(c, lit ? .82 : 1.13));
}
function foliage(g, W, H, u, R, cols, n, s, clump = 1) {
  const cl = Array.from({ length: 26 }, () => [R() * W, R() * H, span(R, .72, 1.25)]);
  for (let i = 0; i < n; i++) {
    const x = R() * W, y = R() * H, z = span(R, s * .7, s * 1.35) * u, a = R() * 6.28, f = i / n;
    let near = 1e9, k = 1; for (const [cx, cy, t] of cl) { const d = Math.hypot(mod(x - cx + W / 2, W) - W / 2, mod(y - cy + H / 2, H) - H / 2); if (d < near) { near = d; k = t; } }
    const c = lum(rgb(pick(R, cols)), (.62 + f * .42) * (1 + (k - 1) * clump));
    wrapped(W, H, { x: x - z * 1.5, y: y - z * 1.5, w: z * 3, h: z * 3 }, (ox, oy) => leaf(g, x + ox, y + oy, z, a, c, .3));
  }
}
const stones = (g, W, H, u, R, cols, n, [a, b]) => { for (let i = 0; i < n; i++) { const r = span(R, a, b) * u, cx = R() * W, cy = R() * H, p = shard(R, cx, cy, r, r * .68, (R() - .5), 7), c = toned(rgb(pick(R, cols)), R), s = Math.floor(R() * 1e6) + 1; both(W, H, p, (q) => { fillP(g, q.map(([x, y]) => [x + r * .1, y + r * .2]), [10, 10, 12], .4); slab(g, q, c, rng(s), u, { relief: Math.min(1, r / u * 3) }); }); } };
const sheet = (px, tiles, base, draw, seed) => { const [c, g] = canvas(px, px); g.fillStyle = css(rgb(base)); g.fillRect(0, 0, px, px); draw(g, px, px / tiles, rng(seed)); c.tiles = tiles; return c; };
const tex = (c) => { const t = toTexture(c, { color: true }); t.flipY = false; t.userData.tiles = c.tiles; return t; };

/** A bank's side: angular layers of soil, each with a broken lit lip, and whatever hangs over the top. */
function bank(layers, seed, { fringe, extra } = {}) {
  const u = 192, tiles = 6, W = tiles * u, H = Math.round(CONFIG.render.wallHeight * u); const [c, g] = canvas(W, H); const R = rng(seed);
  let y = 0;
  layers.forEach(([share, col], i) => {
    const n = 22, o = Array.from({ length: n }, () => (R() - .5) * H * (i ? .13 : 0)); const line = Array.from({ length: n + 1 }, (_, k) => [(k / n) * W + (k % n ? (o[k % n] * 1.2) : 0), y + o[k % n]]);
    g.save(); poly(g, [...line, [W, H], [0, H]]); g.clip(); g.fillStyle = css(rgb(col)); g.fillRect(0, 0, W, H);
    for (let k = 0; k < 46; k++) { const p = shard(R, R() * W, y + R() * H * share, u * span(R, .12, .4), u * span(R, .03, .1), (R() - .5) * .3), cc = lum(rgb(col), R() < .5 ? span(R, 1.05, 1.16) : span(R, .84, .95)); both(W, H * 9, p, (q) => fillP(g, q, cc, .7)); }
    if (i) for (let k = 0; k < n; k++) { const [a, b] = [line[k], line[k + 1]]; const lit = R() < .6; const t = u * span(R, .012, .03); fillP(g, [a, b, [b[0], b[1] + t * R()], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + t], a], lum(rgb(col), lit ? 1.35 : .7), .8); }
    g.restore(); y += H * share;
  });
  extra?.(g, W, H, u, R);
  const s = g.createLinearGradient(0, H * .5, 0, H); s.addColorStop(0, 'rgba(10,8,12,0)'); s.addColorStop(1, 'rgba(10,8,12,.42)'); g.fillStyle = s; g.fillRect(0, 0, W, H);
  fringe?.(g, W, H, u, R);
  const t = toTexture(c, { color: true }); t.userData.tiles = tiles; return t;
}
const hang = (cols, len, step = .035) => (g, W, H, u, R) => { cols.forEach((col, k) => { const L = len * (1 - k * .24); for (let x = 0; x < W; x += step * u) { const l = L * H * span(R, .35, 1) * (.7 + .3 * Math.sin(x / u * 4.2 + k)), w = u * span(R, .02, .04), d = (R() - .5) * w * 2; const p = [[x - w, -2], [x + w, -2], [x + d, l]]; both(W, H * 9, p, (q) => fillP(g, q, lum(rgb(col), span(R, .92, 1.08)))); } }); };

/** A level's wall tops from a tile, dressed along their true edges; and what grows at their feet. */
function dressed(level, walls, solids, { tile, edge, foot }) {
  const pad = 1, W = level.width + 2, H = level.height + 2, u = Math.floor(Math.min(96, Math.sqrt(6e6 / (W * H))));
  const [cap, g] = canvas(W * u, H * u); const k = (tile.tiles * u) / tile.width;
  g.save(); g.translate(u, u); g.scale(k, k); g.fillStyle = g.createPattern(tile, 'repeat'); g.fillRect(-u / k, -u / k, W * u / k, H * u / k); g.restore();
  const [moss, mg] = canvas(W * u, H * u); const R = rng(77);
  for (const p of solids ?? walls) { const o = outlineOf(p); const at = []; for (let s = 0; s < o.S; s += .03) { const [x, z] = o.point(s), [nx, nz] = o.normal(s); at.push([(x + pad) * u, (z + pad) * u, -nx, -nz]); } foot?.(mg, at, u, R); edge?.(g, at, u, R); }
  return pack({ cap, moss, pad }, level);
}
const pack = ({ cap, moss, pad }, level) => { const t = (c) => { const x = toTexture(c, { repeat: false, color: true }); x.flipY = false; return x; }; return { cap: t(cap), moss: t(moss), rect: [-pad, -pad, 1 / (level.width + 2), 1 / (level.height + 2)] }; };
/** A broken line of light and shade along a wall's edge. */
const rim = (lit, dark, w = .05) => (g, at, u, R) => { for (let i = 0; i < at.length - 2;) { const n = Math.min(at.length - 1 - i, 3 + Math.floor(R() * 14)); const [, , nx, ny] = at[i]; const d = -(nx * .5 + ny * .87); const c = d > .1 ? lit : dark; const T = w * u * span(R, .5, 1.2); const pts = at.slice(i, i + n + 1); if (R() < .85) fillP(g, [...pts.map((p) => [p[0] + p[2] * 2, p[1] + p[3] * 2]), ...pts.map((p, k) => [p[0] - p[2] * T * Math.sin((k / n) * 3.14) , p[1] - p[3] * T * Math.sin((k / n) * 3.14)]).reverse()], rgb(c), .8); i += n; } };
const feet = (cols, h, p) => (g, at, u, R) => { const L = at.filter(() => R() < p).sort((a, b) => a[1] - b[1]); for (const [x, y, nx, ny] of L) { const o = span(R, 0, .07) * u; tuft(g, x + nx * o, y + ny * o + h * u * .3, span(R, .5, 1.2) * h * u, R, cols, 5, .9); } };
const strew = (cols, s, p, out) => (g, at, u, R) => { for (const [x, y, nx, ny] of at) if (R() < p) { const o = R() ** 1.6 * out * u; leaf(g, x + nx * o, y + ny * o, span(R, .7, 1.3) * s * u, R() * 6.28, lum(rgb(pick(R, cols)), span(R, .85, 1.1)), .35); } };
const all = (...f) => (...a) => f.forEach((x) => x?.(...a));

/** Borrow the dungeon's masonry in other colours. */
function masonry(cols, fn) { const was = { ...M }; Object.assign(M, cols); try { return fn(); } finally { Object.assign(M, was); } }
function walled(cols, outside, { edge, foot } = {}) {
  return (level, walls, solids) => masonry({ ...cols, rubbleTiles: outside.tiles }, () => { setRubble(outside); const r = levelCanvases(level, walls, solids); const u = r.pxPerTile, mu = r.moss.width / (level.width + 2); const g = r.cap.getContext('2d'), mg = r.moss.getContext('2d'), R = rng(77);
    for (const p of solids ?? walls) { const o = outlineOf(p); for (const [f, G, U] of [[foot, mg, mu], [edge, g, u]]) { const at = []; for (let s = 0; s < o.S; s += .03) { const [x, z] = o.point(s), [nx, nz] = o.normal(s); at.push([(x + 1) * U, (z + 1) * U, -nx, -nz]); } f?.(G, at, U, R); } }
    setRubble(null); return pack(r, level); });
}
const stoneFace = (cols) => { const t = toTexture(masonry(cols, faceCanvas), { color: true }); t.userData.tiles = M.sideTiles; t.userData.walls = 1.5; return t; };
const W0 = 0xe7e7e7, faces = { floor: W0, wallTop: W0, halfWallTop: 0xdcdcdc, wallFront: W0, wallSide: 0xcccccc, wallBack: 0xb8b8b8 };
const bankT = (floor, tile, sides, opt, light) => { const F = tex(floor), C = tex(tile); return { surfaces: { floor: () => F, cap: () => C, sides: () => sides, halfOffset: .5, wrapSides: true }, levelMaps: (l, w, s) => dressed(l, w, s, { tile, ...opt }), colors: faces, borderFade: .93, ...light }; };
const wallT = (floor, outside, sides, cols, opt, light) => { const F = tex(floor), C = tex(outside); return { surfaces: { floor: () => F, cap: () => C, sides: () => sides, halfOffset: 2 / 3, wrapSides: true }, levelMaps: walled(cols, outside, opt), colors: faces, borderFade: .93, ...light }; };

const G = { day: [0x3d5228, 0x55702f, 0x708a3a, 0x8fa548], olive: [0x3a4a2a, 0x4f6233, 0x687c40, 0x86975a], chalk: [0x47602f, 0x5f7d3b, 0x7f9c4d, 0xa3b968], night: [0x1c3540, 0x28505a, 0x3a6c72, 0x5d9490], hedge: [0x2c4a2a, 0x3a5f33, 0x4b763d, 0x628c49] };
const turf = (cols, seed, h = .2, extra) => sheet(768, 6, cols[1], (g, W, u, R) => { field(g, W, W, u, R, cols.slice(0, 3), 160, [.3, .9], [.4, .7], .6, 3); sward(g, W, W, u, R, cols, .3, h, 6); extra?.(g, W, u, R); }, seed);
const earth = (base, cols, seed, { rocks = [0x6e675f, 0x7d746a], n = 9, extra, cracks = true } = {}) => sheet(1024, 8, base, (g, W, u, R) => { field(g, W, W, u, R, cols, 420, [.25, .95], [.25, .55], .42, .7); if (cracks) for (let i = 0; i < 26; i++) { let x = R() * W, y = R() * W, a = R() * 6.28; const p = [[x, y]]; for (let k = 0; k < 5; k++) { a += (R() - .5) * 1.4; x += Math.cos(a) * u * .16; y += Math.sin(a) * u * .1; p.push([x, y]); } const q = [...p, ...p.map(([a, b], k) => [a + 1.5, b + (5 - k) * .7 + .6]).reverse()]; both(W, W, q, (r) => fillP(g, r, lum(rgb(base), .6), .7)); } stones(g, W, W, u, R, rocks, n, [.12, .3]); stones(g, W, W, u, R, rocks, n * 5, [.03, .07]); extra?.(g, W, u, R); }, seed);
const blooms = (cols, n, s) => (g, W, u, R) => { for (let i = 0; i < n; i++) { const x = R() * W, y = R() * W, c = rgb(pick(R, cols)), z = span(R, .7, 1.2) * s * u; for (let k = 0; k < 5; k++) { const a = k * 1.256 + R() * .3; both(W, W, [[x, y], [x + Math.cos(a - .5) * z, y + Math.sin(a - .5) * z * .8], [x + Math.cos(a) * z * 1.3, y + Math.sin(a) * z], [x + Math.cos(a + .5) * z, y + Math.sin(a + .5) * z * .8]], (q) => fillP(g, q, lum(c, k % 2 ? .9 : 1.05))); } both(W, W, shard(R, x, y, z * .35, z * .3, 0, 5), (q) => fillP(g, q, [226, 176, 64])); } };
const amber = { gain: [2.6, 1.0, -.4], pools: .5, light: 0xffc078, sword: 0xb4d2ff };

const make = [
  // 1 Cut earth
  () => { const t = turf(G.day, 11); return bankT(earth(0x54422f, [0x4a392a, 0x5e4a35, 0x67523b, 0x503f30], 12), t, bank([[.3, 0xb08a58], [.24, 0x96683f], [.24, 0x7a4c30], [.22, 0x5a3a2a]], 13, { fringe: hang(G.day, .42) }), { edge: rim(0xa3b75c, 0x34471f), foot: feet(G.day, .15, .1) }, { background: 0x3f5226, ambient: .95, ambientTint: [1.05, 1, .92], torch: amber, vignette: .35, bloom: .6 }); },
  // 2 Drystone pasture
  () => { const t = turf(G.olive, 21, .2, blooms([0xe8e2cc, 0xd9b648], 16, .05)); const c = { wallTop: 0xb7ab93, capJoint: 0x40392e, wallFront: 0x8f8067, faceMortar: 0x342d24, moss: 0x6c7c3c, mossShadow: 0x4a5a2c, mossLight: 0x8d9a50, wallMossEvery: 1.6 }; return wallT(earth(0x6a5a42, [0x5d4f3a, 0x74644a, 0x7c6c50, 0x64553f], 22, { rocks: [0x9a8e78, 0xa89c85], extra: (g, W, u, R) => { for (let i = 0; i < 26; i++) { const x = R() * W, y = R() * W; for (let k = 0; k < 3; k++) { const a = x + (R() - .5) * u * .5, b = y + (R() - .5) * u * .25, s = Math.floor(R() * 1e6) + 1; wrapped(W, W, { x: a - u * .3, y: b - u * .3, w: u * .6, h: u * .4 }, (ox, oy) => tuft(g, a + ox, b + oy, u * .16, rng(s), G.olive, 6, 1.1)); } } } }), t, stoneFace(c), c, { foot: feet(G.olive, .17, .3) }, { background: 0x3b4a2a, ambient: .95, ambientTint: [1.04, 1, .93], torch: amber, vignette: .35, bloom: .6 }); },
  // 3 Reclaimed ruins
  () => { const t = turf(G.day, 31, .22); const c = { wallTop: 0xaeb0a6, capJoint: 0x3a4032, wallFront: 0x7f8378, faceMortar: 0x2e3429, moss: 0x6f8a38, mossShadow: 0x47602a, mossLight: 0x97ad4e, floor: 0x7a7a70, mortar: 0x3c4a2a, wallMossEvery: 1, capMossShare: .9, floorJoint: [.03, .1] }; const f = masonry(c, () => paving(131, 1024, 8, c.floor, c.mortar, { bands: M.floorBands, wide: M.floorStones, joint: [.03, .1], wander: .07, split: .4 }, { moss: 34, cracks: .2, facet: .09 })); const fg = f.getContext('2d'); f.tiles = 8; return wallT(f, t, stoneFace(c), c, { edge: strew([0x4d6b30, 0x5f8038, 0x769645], .06, .13, -.32), foot: feet(G.day, .18, .22) }, { background: 0x3f5226, ambient: .92, ambientTint: [1.03, 1.01, .94], torch: amber, vignette: .35, bloom: .6 }); },
  // 4 Chalk downs
  () => { const t = turf(G.chalk, 41, .16, blooms([0xf1efe2, 0xb79ad0], 14, .045)); return bankT(sheet(1024, 8, 0x4a6136, (g, W, u, R) => { field(g, W, W, u, R, [0x425931, 0x50693a, 0x58723e, 0x465e33], 480, [.25, .9], [.3, .6], .4, .6); stones(g, W, W, u, R, [0xd8d5c6, 0xc6c3b4], 26, [.03, .08]); stones(g, W, W, u, R, [0xd8d5c6], 5, [.12, .24]); }, 42), t, bank([[.38, 0xe4e0d0], [.3, 0xd3cfbf], [.32, 0xbdb9ab]], 43, { fringe: hang(G.chalk, .32), extra: (g, W, H, u, R) => { for (let i = 0; i < 44; i++) { const x = R() * W, y = H * (R() < .5 ? .42 : .72) + (R() - .5) * H * .08; both(W, H * 9, shard(R, x, y, u * span(R, .03, .07), u * .025, 0, 6), (q) => fillP(g, q, [70, 74, 84])); } } }), { edge: rim(0xf0ecdc, 0x4d6632, .06), foot: strew([0xe4e0d0, 0xcfcbbb], .03, .12, .35) }, { background: 0x4b6530, ambient: 1, ambientTint: [1, 1.01, .98], torch: amber, vignette: .3, bloom: .6 }); },
  // 5 Autumn wood
  () => { const L = [0xb5562a, 0xc97b32, 0x9a3f26, 0xd2a044, 0x7d4a2a]; const t = sheet(768, 6, 0x4a3522, (g, W, u, R) => foliage(g, W, W, u, R, L, 2600, .1), 51); return bankT(earth(0x43352c, [0x3b2e27, 0x4c3d32, 0x534338, 0x40332b], 52, { rocks: [0x5d5852], extra: (g, W, u, R) => { for (let i = 0; i < 150; i++) { const x = R() * W, y = R() * W, s = span(R, .05, .09) * u, a = R() * 6.28, c = lum(rgb(pick(R, L)), .72); wrapped(W, W, { x: x - s * 2, y: y - s * 2, w: s * 4, h: s * 4 }, (ox, oy) => leaf(g, x + ox, y + oy, s, a, c, .4)); } } }), t, bank([[.3, 0x6b4a33], [.36, 0x553a2b], [.34, 0x412d24]], 53, { fringe: (g, W, H, u, R) => { for (let i = 0; i < 330; i++) { const x = R() * W, y = R() ** 2 * H * .34; wrapped(W, H, { x: x - 30, y: 0, w: 60, h: H }, (ox) => leaf(g, x + ox, y, u * .07, R() * 6.28, rgb(L[i % 5]), .4), false); } }, extra: (g, W, H, u, R) => { for (let i = 0; i < 26; i++) { let x = R() * W, y = H * .1; const p = [[x, y]]; for (let k = 0; k < 4; k++) { x += (R() - .5) * u * .3; y += H * .22; p.push([x, y]); } const w = u * span(R, .02, .05); both(W, H * 9, [...p, ...p.map(([a, b], k) => [a + w * (1 - k / 5), b]).reverse()], (q) => fillP(g, q, [126, 92, 64])); } } }), { edge: rim(0xe0a850, 0x54301c), foot: strew(L, .07, .55, .6) }, { background: 0x4a2f1c, ambient: .9, ambientTint: [1.08, .98, .86], torch: amber, vignette: .42, bloom: .6 }); },
  // 6 Harvest
  () => { const Y = [0x8d6a2c, 0xb3893a, 0xcfa64c, 0xe6c673]; const t = sheet(768, 6, 0x9a7431, (g, W, u, R) => { sward(g, W, W, u, R, Y, .2, .24, 5); for (let i = 0; i < 520; i++) { const x = R() * W, y = R() * W, s = span(R, .07, .1) * u, a = -1.57 + (R() - .5) * .9; wrapped(W, W, { x: x - s * 2, y: y - s * 2, w: s * 4, h: s * 4 }, (ox, oy) => leaf(g, x + ox, y + oy, s, a, rgb(Y[2 + (i % 2)]), .3)); } }, 61); return bankT(earth(0x7a6040, [0x6c5438, 0x866b48, 0x8f7450, 0x745b3d], 62, { rocks: [0x9b8a72], n: 5, cracks: false, extra: (g, W, u, R) => { for (let i = 0; i < 700; i++) { const x = R() * W, y = Math.round(R() * 20) / 20 * W + (R() - .5) * u * .12, l = span(R, .08, .2) * u, a = (R() - .5) * .8 + (R() < .3 ? 1.57 : 0), w = u * .012; const dx = Math.cos(a) * l, dy = Math.sin(a) * l, c = lum(rgb(pick(R, Y)), .92); both(W, W, [[x, y], [x + dx, y + dy], [x + dx, y + dy + w * 2], [x, y + w * 2.4]], (q) => fillP(g, q, c, .75)); } } }), t, bank([[1, 0x8a662c]], 63, { fringe: (g, W, H, u, R) => { for (let k = 0; k < 4; k++) for (let x = 0; x < W; x += u * .035) { const w = u * span(R, .012, .025), top = H * span(R, 0, .12), d = (R() - .5) * u * .06, c = lum(rgb(Y[k]), span(R, .8, 1.05)); const p = [[x - w, H], [x + d - w * .6, top], [x + d + w * .6, top], [x + w, H]]; if (R() < .75 - k * .12) both(W, H * 9, p, (q) => fillP(g, q, c)); } const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(.25, 'rgba(50,26,10,0)'); s.addColorStop(1, 'rgba(50,26,10,.62)'); g.fillStyle = s; g.fillRect(0, 0, W, H); } }), { edge: rim(0xf3dc92, 0x7a5522), foot: feet(Y, .16, .22) }, { background: 0x8a6830, ambient: .95, ambientTint: [1.08, .98, .84], torch: amber, vignette: .4, bloom: .6 }); },
  // 7 Blue hour
  () => { const t = turf(G.night, 71, .22, blooms([0xdfe6f2, 0xb9c6ea, 0xf0dca0], 30, .055)); return bankT(earth(0x3f3f4c, [0x373845, 0x494958, 0x50505f, 0x3c3c4a], 72, { rocks: [0x6a7080, 0x7a8090] }), t, bank([[.3, 0x7d7c8c], [.26, 0x67657a], [.24, 0x524f66], [.2, 0x3f3d52]], 73, { fringe: hang(G.night, .42) }), { edge: rim(0x8fc0b8, 0x15282f), foot: all(feet(G.night, .16, .14), strew([0xdfe6f2, 0xb9c6ea], .025, .02, .3)) }, { background: 0x152830, dimBackground: true, ambient: .8, ambientTint: [.86, .98, 1.16], torch: { gain: [5.2, 1.45, -1.6], pools: .4, light: 0xffc078, sword: 0xfff0dc }, vignette: .6, vignetteFrom: '42%', vignetteColor: '10, 13, 20', borderFade: .8, bloom: .45 }); },
  // 8 Hedge maze
  () => { const t = sheet(768, 6, 0x243d24, (g, W, u, R) => { foliage(g, W, W, u, R, G.hedge, 3400, .085); }, 81); const f = masonry({ moss: 0x6f8240, mossShadow: 0x4c5c30, mossLight: 0x8f9c56 }, () => paving(133, 1024, 8, 0xa08a70, 0x574836, { bands: [.7, 1.2], wide: [.9, 1.7], joint: [.015, .05], wander: .03, split: .25 }, { moss: 8, cracks: .12, facet: .08 })); f.tiles = 8; return bankT(f, t, bank([[1, 0x243d24]], 83, { fringe: (g, W, H, u, R) => { const N = 1500; for (let i = 0; i < N; i++) { const x = R() * W, y = R() * H, k = (.5 + .5 * i / N) * (1.12 - .55 * y / H); wrapped(W, H, { x: x - 30, y: 0, w: 60, h: H }, (ox) => leaf(g, x + ox, y, u * span(R, .05, .08), R() * 6.28, lum(rgb(G.hedge[i % 4]), k), .3), false); } } }), { edge: all(strew([0x628c49, 0x7aa356], .07, .5, -.12)), foot: strew(G.hedge, .06, .14, .3) }, { background: 0x1f3520, ambient: .95, ambientTint: [1.04, 1, .93], torch: amber, vignette: .38, borderFade: .86, bloom: .6 }); },
];
const base = { ...THEMES.meadow };
window.sketch = (n) => { for (const k of Object.keys(THEMES.meadow)) delete THEMES.meadow[k]; Object.assign(THEMES.meadow, base, n ? make[n - 1]() : {}); };
