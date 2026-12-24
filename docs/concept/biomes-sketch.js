// Throwaway sketch behind docs/concept/biomes-meadow-to-dungeon.jpg (design doc: Biomes as dials).
// Not part of the game. To run: copy to src/, export the helpers it imports from
// render/moonlit.js and render/woodland.js, import it from main.js, then call
// biome(0..1) (or biome(0.5, true) to flow up the level) before loading a meadow level.
// A sketch of "biomes as dials": one place painted anywhere between the
// Meadow and the Dungeon. Things are swapped whole (this flagstone, that
// coping stone, this patch of turf), never cross-faded.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { THEMES } from './render/themes.js';
import { tileAt } from './level.js';
import { rng, canvas, toTexture } from './render/textures.js';
import * as S from './render/moonlit.js';
import * as F from './render/woodland.js';
const M = CONFIG.textures.moonlit, D = CONFIG.textures.woodland;
const { rgb, css, lum, span, poly, boxOf, slab, wrapped, toned, shard, outlineOf } = S;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lerp = (a, b, t) => a + (b - a) * t;
const once = (f) => { let v; return () => (v ??= f()); };
const turf = once(F.turfCanvas), clay = once(F.clayCanvas), earth = once(S.earthCanvas), cliff = once(F.cliffCanvas), wall = once(S.faceCanvas);
const flags = once(() => { const R = rng(131); return S.layFlags(R, 8, { cells: M.floorCells, sizes: M.floorSizes, joint: M.floorJoint, wander: .075 }).map((c) => ({ c, seed: Math.floor(R() * 1e6) + 1 })); });
/** Smooth clumping noise with a little of each thing's own whim. */
const grid = once(() => { const R = rng(77); return Array.from({ length: 4096 }, () => R()); });
const noise = (x, z, s = 2.4) => { const g = grid(), at = (i, j) => g[(((i % 64) + 64) % 64) * 64 + (((j % 64) + 64) % 64)]; x /= s; z /= s; const i = Math.floor(x), j = Math.floor(z), f = x - i, h = z - j, e = (t) => t * t * (3 - 2 * t); return lerp(lerp(at(i, j), at(i + 1, j), e(f)), lerp(at(i, j + 1), at(i + 1, j + 1), e(f)), e(h)); };
/** Which of a set of things are there, given how much there should be at each one's spot. */
const present = (items, want) => { const r = items.map((it, i) => [i, noise(it.x, it.z) * .72 + noise(it.x * 7.3 + 9, it.z * 7.1, 1) * .28]).sort((a, b) => a[1] - b[1]); const on = new Set(); r.forEach(([i], k) => { if ((k + .5) / r.length < want(items[i].x, items[i].z)) on.add(i); }); return on; };
const pattern = (g, tile, tiles, u, off) => { const k = (tiles * u) / tile.width, p = g.createPattern(tile, 'repeat'); p.setTransform(new DOMMatrix().translate(off, off).scale(k)); return p; };

/** The ground outside: earth, with as much turf left on it as `green` (wraps over 10 tiles). */
function outside(green) {
  const n = 1200, u = 120, [c, g] = canvas(n, n); g.drawImage(earth(), 0, 0, n, n); if (green <= 0) return c;
  const [m, mg] = canvas(n, n); const R = rng(31);
  if (green >= 1) { mg.fillRect(0, 0, n, n); } else {
    const spots = Array.from({ length: 1500 }, () => ({ x: R() * 10, z: R() * 10, r: span(R, .22, .6), k: 0 }));
    const wn = (x, z) => { const a = Math.sin(x * .628 + 1) + Math.sin(z * .628 * 2 + x * .628) + Math.sin(z * .628 - x * 1.257 + 2); return a; };
    spots.forEach((s) => (s.k = wn(s.x, s.z) + R() * .8)); spots.sort((a, b) => b.k - a.k);
    for (const s of spots.slice(0, Math.floor(1500 * green ** 1.5))) { const p = shard(R, s.x * u, s.z * u, s.r * u, s.r * u * .7, R() * 3, 9); wrapped(n, n, boxOf(p), (ox, oy) => { poly(mg, p, ox, oy); mg.fill(); }); }
  }
  // Turf stands a little proud: its shadow, then itself.
  const [t, tg] = canvas(n, n); tg.drawImage(m, 0, 0); tg.globalCompositeOperation = 'source-in'; tg.drawImage(turf(), 0, 0, n, n);
  const [sh, sg] = canvas(n, n); sg.drawImage(m, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = 'rgba(14,16,8,.7)'; sg.fillRect(0, 0, n, n);
  g.filter = 'blur(4px)'; g.drawImage(sh, 0, 7); g.filter = 'none'; g.drawImage(t, 0, 0); return c;
}

/** Wall faces: dark earth where the masonry hasn't taken over, in broken runs of blocks. */
function faces(t) {
  const a = cliff(), b = wall(), W = b.width, H = b.height, [c, g] = canvas(W, H); g.drawImage(a, 0, 0, W, H);
  if (t <= 0) return c;
  const u = 192, half = Math.round(H / 3), R = rng(53);
  for (const [y0, h] of [[0, half], [half, H - half]]) {
    const n = 36, runs = Array.from({ length: n }, (_, i) => ({ i, k: Math.sin(i / n * 6.283 * 3 + 1) + Math.sin(i / n * 6.283 * 5) * .7 + R() * 1.1 })).sort((p, q) => p.k - q.k).slice(0, Math.round(n * t));
    g.save(); g.beginPath();
    for (const { i } of runs) { const x0 = (i / n) * W, x1 = ((i + 1) / n) * W, j = () => (R() - .5) * u * .16; const l = j(), r = j(); g.moveTo(x0 + l, y0); g.lineTo(x1 + r, y0); g.lineTo(x1 + r * -.6, y0 + h * .48); g.lineTo(x1 + r, y0 + h); g.lineTo(x0 + l * .7, y0 + h); g.lineTo(x0 - l * .8, y0 + h * .52); g.closePath(); }
    if (t < 1) { g.save(); g.shadowColor = 'rgba(8,8,12,.9)'; g.shadowBlur = 8; g.fillStyle = '#16181f'; g.fill(); g.restore(); }
    g.clip(); g.drawImage(b, 0, y0, W, h, 0, y0, W, h); g.restore();
  }
  // What still hangs over the edge.
  const G = F.greens(); for (const y0 of [0, half]) for (let x = 0; x < W; x += u * .05) { if (noise(x / u * 1.1, y0, 1) * .8 + R() * .3 < t * 1.05) continue; const l = (y0 ? .2 : .32) * (H - half) * span(R, .4, 1), w = span(R, .03, .055) * u; poly(g, [[x - w, y0 - 1], [x + w, y0 - 1], [x + (R() - .5) * w, y0 + l]]); g.fillStyle = css(lum(R() < .5 ? G.base : G.mid, span(R, .9, 1.1))); g.fill(); }
  return c;
}

function maps(level, walls, solids, T, K) {
  const pad = 1, w = level.width + 2, h = level.height + 2, u = Math.floor(Math.min(80, Math.sqrt(5e6 / (w * h)))), off = u;
  const R = rng(19), G = F.greens(), lines = solids ? [...solids, ...walls] : walls;
  const at = (o, s) => { const [x, z] = o.point(s), [nx, nz] = o.normal(s); return [(x + 1) * u, (z + 1) * u, -nx, -nz, x, z]; };
  // --- The floor: soil, and the flagstones that are laid here.
  const [floor, f] = canvas(w * u, h * u); f.fillStyle = pattern(f, clay(), D.clayTiles, u, off); f.fillRect(0, 0, w * u, h * u);
  for (let z = -1; z < h; z++) { const t = T(level.width / 2, z); f.fillStyle = css(mix(rgb(0x5a3a2c), rgb(M.mortar), Math.min(1, t * 1.1)), Math.min(.96, t * 1.25)); f.fillRect(0, (z + 1) * u, w * u, u + 1); }
  const list = []; for (let a = -1; a < w / 8 + 1; a++) for (let b = -1; b < h / 8 + 1; b++) for (const s of flags()) { const c = s.c.map(([x, z]) => [x + a * 8, z + b * 8]); const bx = boxOf(c); const x = bx.x + bx.w / 2, z = bx.y + bx.h / 2; if (x < -1 || z < -1 || x > level.width + 1 || z > level.height + 1) continue; list.push({ c, x, z, seed: s.seed + a * 31 + b * 57 }); }
  const on = present(list, (x, z) => K.floor(T(x, z)));
  const laid = [];
  list.forEach((s, i) => { if (!on.has(i)) return; const Q = rng(s.seed); const pts = S.hewn(s.c.map(([x, z]) => [(x + 1) * u, (z + 1) * u]), Q, u); const t = T(s.x, s.z); laid.push({ ...s, pts, t }); poly(f, pts, .012 * u, .03 * u); f.fillStyle = 'rgba(12,12,16,.75)'; f.fill(); slab(f, pts, toned(mix(rgb(0x6d6c68), rgb(M.floor), Math.min(1, t * 1.15)), Q, .09), Q, u, { relief: .8, facet: M.floorFacet, cracks: lerp(.35, .07, t) });
    if (Q() < (1 - t) * .85) { const b = boxOf(pts), p = shard(Q, b.x + b.w * Q(), b.y + (Q() < .5 ? 0 : b.h), b.w * .4, b.h * .14, 0, 8); poly(f, p); f.fillStyle = css(mix(rgb(0x7d4630), rgb(0x2b2d33), t), .85); f.fill(); } });
  // Growth along the joints: grass where it's light, moss as it closes in.
  for (const s of laid) { const Q = rng(s.seed + 5), grow = K.growth(s.t); if (Q() > grow) continue; const e = s.pts; const n = e.length, i0 = Math.floor(Q() * n); const run = []; for (let i = 0; i < 4 + Q() * 5; i++) { const a = e[(i0 + i) % n], b = e[(i0 + i + 1) % n], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = Math.max(1, Math.round(d / (.045 * u))); for (let j = 0; j < k; j++) run.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k, (b[1] - a[1]) / d, -(b[0] - a[0]) / d]); }
    (Q() < .5 ? S.sprig : S.creep)(f, run, Q, u, span(Q, .03, .08) * u, span(Q, .05, .14) * u);
    if (Q() < 1.1 - s.t * 1.4) for (let i = 0; i < run.length; i += 3 + Math.floor(Q() * 6)) F.tuft(f, run[i][0], run[i][1] + .03 * u, span(Q, .1, .2) * u, Q, [G.dark, G.base, G.mid], 4); }
  // --- The tops: what's outside, turf dressed at its edges, then the coping that stands.
  const out = K.outside, [cap, g] = canvas(w * u, h * u); g.fillStyle = pattern(g, out, 10, u, off); g.fillRect(0, 0, w * u, h * u);
  // (Nearer the rooms the turf holds on longest.)
  g.save(); g.beginPath(); for (const p of lines) { const o = outlineOf(p); for (let s = 0; s < o.S; s += .22) { const [x, y, nx, ny, wx, wz] = at(o, s); if (noise(wx + 40, wz, 1.8) > K.bank(T(wx, wz))) continue; const q = shard(R, x - nx * u * .5, y - ny * u * .5, u * .62, u * .5, R() * 3, 9); q.forEach((v, i) => (i ? g.lineTo(v[0], v[1]) : g.moveTo(v[0], v[1]))); g.closePath(); } } g.clip(); g.fillStyle = pattern(g, turf(), D.turfTiles, u, off); g.fillRect(0, 0, w * u, h * u); g.restore();
  for (const p of lines) { const o = outlineOf(p); for (const [tones, step, len, back] of [[[G.dark, G.base], .13, .23, .14], [[G.base, G.mid], .1, .22, .09], [[G.mid, G.light], .09, .2, .05]]) for (let s = R() * step; s < o.S; s += step * span(R, .6, 1.5)) { const [x, y, nx, ny, wx, wz] = at(o, s); if (noise(wx + 40, wz, 1.8) > K.bank(T(wx, wz))) continue; F.tuft(g, x - nx * back * u, y - ny * back * u, len * u * span(R, .7, 1.1), R, tones, 3, Math.atan2(nx, -ny) + (R() - .5) * 1.7); } }
  const isWall = (half) => (c, r) => { const k = c < 0 || r < 0 || c >= level.width || r >= level.height ? 'wall' : tileAt(level, c, r); return k === 'wall' || (half && k === 'half'); };
  for (const [ls, half] of solids ? [[solids, true], [walls, false]] : [[walls, false]]) {
    const all = S.layCoping(ls, level.width, level.height, rng(5), isWall(half)); const spots = all.map((r) => { const b = boxOf(r); return { x: b.x + b.w / 2, z: b.y + b.h / 2 }; });
    const keep = present(spots, (x, z) => K.coping(T(x, z))); const list = all.filter((_, i) => keep.has(i));
    if (list.length) { g.save(); g.shadowColor = 'rgba(8,10,8,.65)'; g.shadowBlur = .12 * u; for (const r of list) { poly(g, r.map(([x, z]) => [(x + 1) * u, (z + 1) * u])); g.fillStyle = '#2a2c30'; g.fill(); } g.restore(); S.paintCoping(g, list, R, u, off, mix(rgb(0xa9a89d), rgb(M.wallTop), K.mid), K.mid > .55); }
  }
  // Moss and grass climbing back over the stones' edges.
  for (const p of lines) { const o = outlineOf(p); for (let s = R() * 2; s < o.S; s += span(R, .5, 1.5) * lerp(1.1, 3, K.mid)) { const a = at(o, s), t = T(a[4], a[5]); if (K.coping(t) < .05 || R() > K.growth(t) * 1.3) continue; const len = span(R, .5, 2), run = []; for (let d = 0; d < len; d += .05) { const q = at(o, s + d); run.push([q[0], q[1], q[2], q[3]]); } (R() < .5 ? S.sprig : S.creep)(g, run, R, u, .03 * u, span(R, .1, .32) * u); if (t < .75) for (let i = 0; i < run.length; i += 4) F.tuft(g, run[i][0] - run[i][2] * .06 * u, run[i][1] - run[i][3] * .06 * u, .18 * u, R, [G.dark, G.base, G.mid], 4, Math.atan2(run[i][2], -run[i][3]) + (R() - .5)); } }
  const tex = (c) => { const t = toTexture(c, { repeat: false, color: true }); t.flipY = false; return t; };
  return { cap: tex(cap), moss: tex(floor), rect: [-1, -1, 1 / w, 1 / h] };
}

const clamp = (v) => Math.max(0, Math.min(1, v));
/** The dials, each moving at its own pace along the way. */
const dials = (mid) => ({ mid, floor: (t) => clamp((t - .04) * 1.12), coping: (t) => clamp((t - .1) * 1.2), growth: (t) => clamp(.12 + Math.sin(clamp(t * 1.05) * 3.14) * .75), bank: (t) => clamp(1.15 - t * 1.25), outside: outside(clamp(1.1 - mid * 1.35)) });
const base = { ...THEMES.meadow }, dn = { ...THEMES.dungeon };
window.biome = (t, flow) => {
  const K = dials(t), T = flow ? (x, z) => clamp(1.02 - (z - 7) / 24) : () => t;
  const side = toTexture(faces(clamp((t - .06) * 1.12)), { color: true }); side.wrapT = THREE.ClampToEdgeWrapping; side.userData.tiles = 8; side.userData.walls = 1.5;
  const flat = (c, n) => { const x = toTexture(c, { color: true }); x.flipY = false; x.userData.tiles = n; return x; }; const cl = flat(clay(), D.clayTiles), ou = flat(K.outside, 10);
  const A = base, B = dn, L = (k) => lerp(A[k], B[k], t), hex = (a, b) => { const p = mix(rgb(a), rgb(b), t).map(Math.round); return (p[0] << 16) | (p[1] << 8) | p[2]; };
  const th = { ...A, surfaces: { ...A.surfaces, floor: () => cl, cap: () => ou, sides: () => side, contact: { ...M.contact, soft: lerp(D.contact.soft, M.contact.soft, t), tight: lerp(D.contact.tight, M.contact.tight, t) } }, levelMaps: (l, w, s) => maps(l, w, s, T, K), colors: Object.fromEntries(Object.keys(A.colors).map((k) => [k, hex(A.colors[k], k === 'floor' ? A.colors.floor : B.colors[k])])),
    background: hex(A.background, B.background), ringEnd: hex(A.ringEnd, B.ringEnd), borderFade: L('borderFade'), ambient: L('ambient'), ambientTint: mix([1, 1, 1], B.ambientTint, t), vignette: L('vignette'), torch: { gain: mix(A.torch.gain, B.torch.gain, t ** 1.3), pools: lerp(.22, .4, t), light: 0xffe0b0, lightScale: lerp(.35, 1, t), sword: 0xb4d2ff }, bloom: L('bloom') };
  for (const k of Object.keys(THEMES.meadow)) delete THEMES.meadow[k]; Object.assign(THEMES.meadow, th);
};
