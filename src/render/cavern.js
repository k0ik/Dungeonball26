// The Caverns' look, "Spider's Lair" (design doc: Themes): a natural cavern,
// the roughest place in the game. Nothing in it is built:
//   - the rock is real geometry, one mass of fractured bedrock. Where balls
//     play it is honest: a continuous face standing exactly on the collision
//     outline, straight or curved, up to an unbroken rim (playingFace), with
//     no facets, gaps or bumps that could pass for something to bounce off.
//     Its roughness is all where no ball goes: on top (blocks of uneven size
//     and height, shallow fractures that die out before the rim) and down the
//     outer side, toward the earth (rockTops);
//   - the floor: the Meadow's packed earth (woodland.clayCanvas) in dusky
//     plum, with a level's own dust, bedrock and gravel over it (groundCanvas),
//     dirt banked against the rock and low rubble lying in it (all scenery);
//   - cobwebs, sparse, across the rock tops, never over the floor;
//   - past the walls: dark rocky earth.
// The textures carry their colour (textures.cavern, sRGB); all made from
// fixed seeds, in world space, rows running with z.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { tileAt } from '../level.js';
import { rng, canvas, toTexture } from './textures.js';
import { rgb, css, lum, span, poly, boxOf, shard, wrapped, cached, flat, earthCanvas, outlineOf, simplify } from './moonlit.js';
import { clayCanvas } from './woodland.js';

const V = CONFIG.textures.cavern;

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const ROCK = rgb(V.rock);

export const earthFloorCanvas = () => clayCanvas(V, 967);
export const beyondCanvas = () => earthCanvas(V);

/** Weathered rock: small uneven cleaved planes over one another, pits and hairlines. (The big shapes are geometry.) */
function grit(g, W, H, u, R, wrapY = true) {
  g.fillStyle = css(ROCK);
  g.fillRect(0, 0, W, H);
  const tiles = (W * H) / (u * u);
  const lay = (n, lo, hi, k, a) => {
    for (let i = 0; i < tiles * n; i++) {
      const r = span(R, lo, hi) * u;
      const p = shard(R, R() * W, R() * H, r, r * span(R, 0.35, 0.9), R() * 3, 4 + Math.floor(R() * 3));
      const t = (R() - 0.5) * 2 * k;
      const col = css(lum(ROCK, 1 + t), span(R, a * 0.5, a));
      wrapped(W, H, boxOf(p), (ox, oy) => {
        poly(g, p, ox, oy);
        g.fillStyle = col;
        g.fill();
      }, wrapY);
    }
  };
  lay(5, 0.16, 0.42, 0.13, 0.6);
  lay(16, 0.05, 0.15, 0.17, 0.6);
  lay(30, 0.012, 0.035, 0.32, 0.6);
}

/**
 * The rock's faces, a strip that repeats, as high as a wall (a half-wall
 * shows its upper half): bedrock broken along slanting fractures into planes
 * a little lighter or darker, spalled at the top edge, stained and streaked.
 * All paint: the face itself stays exactly the wall balls bounce off, so the
 * planes are kept close in tone, with no lit and shaded sides that would
 * look like corners.
 */
export function rockFaceCanvas() {
  const u = V.sidePxPerTile;
  const W = V.sideTiles * u;
  const h = Math.round(CONFIG.render.wallHeight * u);
  const [c, g] = canvas(W, h);
  const R = rng(1013);
  grit(g, W, h, u, R, false);
  const fill = (pts, color, alpha) => {
    for (const ox of [-W, 0, W]) {
      poly(g, pts, ox, 0);
      g.fillStyle = css(color, alpha);
      g.fill();
    }
  };
  /** A crooked line from (x, y) to (x2, y2). */
  const crooked = (x, y, x2, y2, bend = 0.07) => {
    const n = Math.max(2, Math.round(Math.hypot(x2 - x, y2 - y) / (0.11 * u)));
    return Array.from({ length: n + 1 }, (_, k) => {
      const f = k / n;
      const o = k && k < n ? (R() - 0.5) * 2 * bend * u * 0.6 : 0;
      return [x + (x2 - x) * f + o, y + (y2 - y) * f + (k && k < n ? (R() - 0.5) * 0.05 * u : 0)];
    });
  };
  const crack = (line, w, alpha) => {
    const n = line.length - 1;
    const wide = line.map((_, k) => w * u * span(R, 0.6, 1.3) * (1 - 0.65 * (k / n)));
    fill([...line.map(([x, y], k) => [x + wide[k] * 0.5, y]), ...line.map(([x, y], k) => [x + wide[k] * 0.5 + w * u * 0.7, y + 1]).reverse()], lum(ROCK, 1.2), alpha * 0.5); // a worn lip
    fill([...line.map(([x, y], k) => [x - wide[k] * 0.5, y]), ...line.map(([x, y], k) => [x + wide[k] * 0.5, y]).reverse()], rgb(V.crack), alpha);
  };
  // Fractures down the face, unevenly spaced, leaning either way.
  const falls = [];
  for (let x = 0; x < W - 0.25 * u; ) {
    falls.push(crooked(x, 0, x + (R() - 0.5) * 0.5 * u, h));
    x += span(R, 0.28, 1.05) * u;
  }
  // The planes between them, each cut again across its own way.
  falls.forEach((a, k) => {
    const b = falls[(k + 1) % falls.length].map(([x, y]) => [x + (k === falls.length - 1 ? W : 0), y]);
    const [f, q] = [span(R, 0.2, 0.75), span(R, 0.2, 0.75)];
    const cut = (l, t) => l.findIndex(([, y]) => y >= t * h);
    const [ia, ib] = [Math.max(1, cut(a, f)), Math.max(1, cut(b, q))];
    const across = crooked(...a[ia], ...b[ib], 0.03);
    const t = () => 1 + (R() - 0.5) * 2 * V.planeTone;
    const upper = [...a.slice(0, ia + 1), ...across.slice(1, -1), ...b.slice(0, ib + 1).reverse()];
    const lower = [...across, ...b.slice(ib + 1), ...a.slice(ia + 1).reverse()];
    fill(upper, lum(ROCK, t() + 0.04), 0.82);
    fill(lower, lum(ROCK, t() - 0.05), 0.82);
    if (R() < 0.7) crack(across, 0.013, 0.65);
  });
  // Here and there a flake has spalled off at the top edge: a paler, fresher
  // break, darker along its lower lip.
  for (let i = 0; i < V.sideTiles * V.spalls; i++) {
    const x = R() * W;
    const w = span(R, 0.1, 0.34) * u;
    const d = span(R, 0.12, 0.42) * h;
    const k = span(R, 0.25, 0.75);
    const low = [[x - w, 0], [x - w * span(R, 0.5, 0.8), d * span(R, 0.3, 0.6)], [x - w + 2 * w * k, d], [x + w * span(R, 0.55, 0.85), d * span(R, 0.3, 0.65)], [x + w, 0]];
    fill(low.map(([a1, b1], n) => [a1, b1 + (n && n < 4 ? 0.022 * u : 0)]), rgb(V.crack), 0.62);
    fill(low, lum(mix(ROCK, rgb(V.rockFresh), span(R, 0.3, 0.8)), span(R, 1.04, 1.2)), 0.9);
    fill([low[0], low[1], [x - w * 0.1, d * 0.35], low[4]], lum(ROCK, 1.32), 0.45);
  }
  // The fractures themselves, over all of it; some run only part way.
  falls.forEach((l) => {
    const whole = R() < 0.5;
    crack(whole ? l : l.slice(0, Math.max(3, Math.round(l.length * span(R, 0.45, 0.8)))), whole ? span(R, 0.018, 0.034) : 0.016, whole ? 0.88 : 0.72);
    if (R() < 0.5) {
      const p = l[1 + Math.floor(R() * (l.length - 2))];
      crack(crooked(...p, p[0] + (R() < 0.5 ? -1 : 1) * span(R, 0.12, 0.3) * u, p[1] + span(R, 0.05, 0.22) * h), 0.012, 0.62);
    }
  });
  // Damp: streaks and mineral stains let down from above.
  for (let i = 0; i < V.sideTiles * 3; i++) {
    const x = R() * W;
    const w = span(R, 0.03, 0.12) * u;
    const d = span(R, 0.35, 1) * h;
    fill([[x - w, 0], [x + w, 0], [x + w * 0.4, d * 0.6], [x + w * 0.1, d], [x - w * 0.5, d * 0.7]], R() < 0.6 ? lum(ROCK, 0.7) : rgb(V.rockFresh), span(R, 0.08, 0.2));
  }
  return c;
}

// --- Cobwebs --------------------------------------------------------------------

/**
 * A cobweb: a fan of strands from (x, y) toward `a`, `r` px long, with
 * sagging threads strung between them, some torn or missing.
 */
function web(g, x, y, a, r, R, u) {
  const wide = span(R, 1.5, 2.7); // radians
  const n = 5 + Math.floor(R() * 4);
  const rays = Array.from({ length: n }, (_, i) => {
    const t = a + ((i + (R() - 0.5) * 0.55) / (n - 1) - 0.5) * wide;
    return { t, l: r * span(R, 0.72, 1.12), bow: (R() - 0.5) * 0.12 };
  });
  const at = (q, k) => {
    const t = q.t + q.bow * k * k;
    return [x + Math.cos(t) * q.l * k, y + Math.sin(t) * q.l * k];
  };
  const threads = [];
  for (const q of rays) threads.push([[x, y], at(q, 0.5), at(q, 1)]);
  const rounds = 4 + Math.floor(R() * 3);
  for (let k = 1; k <= rounds; k++) {
    const f = ((k + (R() - 0.5) * 0.3) / (rounds + 0.35)) ** 0.9;
    for (let i = 0; i + 1 < n; i++) {
      if (R() < 0.1 + 0.16 * f) continue; // torn
      const p = at(rays[i], Math.min(1, f + (R() - 0.5) * 0.05));
      const q = at(rays[i + 1], Math.min(1, f + (R() - 0.5) * 0.05));
      const sag = span(R, 0.8, 0.93); // drawn in toward the middle
      threads.push([p, [x + ((p[0] + q[0]) / 2 - x) * sag, y + ((p[1] + q[1]) / 2 - y) * sag], q]);
    }
  }
  const draw = (color, alpha, w, d) => {
    g.lineCap = 'round';
    threads.forEach(([p, m, q], i) => {
      g.beginPath();
      g.moveTo(p[0] + d, p[1] + d);
      g.quadraticCurveTo(m[0] + d, m[1] + d, q[0] + d, q[1] + d);
      g.strokeStyle = css(color, alpha * (i < n ? 1 : 0.8));
      g.lineWidth = w * (i < n ? 1.15 : 0.85);
      g.stroke();
    });
  };
  draw(rgb(V.crack), 0.5, 0.03 * u, 0.025 * u); // its shadow on the rock
  draw(rgb(V.web), 0.95, 0.026 * u, 0);
}

// --- Laying a level's rock ----------------------------------------------------------

const K = 16; // cells per tile on the map the rock is planned on
const DEEP = 1; // tiles of rock round the rooms, before the earth
const PAD = 1; // tiles of margin round the level
const OPEN = -1; // a cell of floor...
const OUT = -2; // ...or of the earth past the rock

/** A number from 0 to 1 that depends only on a place, so neighbours agree on it. */
const chance = (x, z, k = 0) => {
  const v = Math.sin(Math.round(x * 512) * 12.9898 + Math.round(z * 512) * 78.233 + k * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * Plan a level's rock: which cells are floor, rock or the earth beyond, and
 * the blocks the rock is broken into. Returns { lab, w, h, half } in cells
 * (labels from 1; `half` marks the blocks that are half-walls).
 */
function layRock({ width, height }, walls, solids, R) {
  const [w, h] = [(width + PAD * 2) * K, (height + PAD * 2) * K];
  const mask = (polys, grow = 0, rough = false) => {
    const [, g] = canvas(w, h);
    g.fillStyle = g.strokeStyle = '#fff';
    g.lineJoin = 'round';
    g.lineWidth = grow * 2 * K;
    g.beginPath();
    for (const p of polys) {
      p.forEach((q, i) => (i ? g.lineTo((q.x + PAD) * K, (q.z + PAD) * K) : g.moveTo((q.x + PAD) * K, (q.z + PAD) * K)));
      g.closePath();
    }
    g.fill('evenodd');
    if (grow) g.stroke();
    if (rough) {
      // Its far edge, knocked about.
      for (const p of polys) {
        const o = outlineOf(p);
        for (let s = R(); s < o.S; s += span(R, 0.4, 1)) {
          const [x, z] = o.point(s);
          const [nx, nz] = o.normal(s);
          const d = grow * span(R, 0.75, 1);
          poly(g, shard(R, (x + nx * d + PAD) * K, (z + nz * d + PAD) * K, span(R, 0.2, 0.5) * K, span(R, 0.12, 0.3) * K, R() * 3, 5));
          g.fill();
        }
      }
    }
    const d = g.getImageData(0, 0, w, h).data;
    return (i) => d[i * 4 + 3] > 127;
  };
  const room = mask(walls);
  const low = solids && mask(solids);
  const near = mask(solids ?? walls, DEEP - 0.08, true);
  const lab = new Int32Array(w * h);
  // The earth is what's reached from outside; pockets shut in by the rock are rock.
  const queue = [0];
  lab[0] = OUT;
  const beside = (i) => [i % w ? i - 1 : -1, (i + 1) % w ? i + 1 : -1, i - w, i + w].filter((j) => j >= 0 && j < lab.length);
  while (queue.length) for (const j of beside(queue.pop())) if (!lab[j] && !near(j)) { lab[j] = OUT; queue.push(j); }
  // (With half-walls, `solids` leaves only the open floor; what's in the room besides is them.)
  const isLow = (i) => solids && room(i) && !low(i);
  for (let i = 0; i < lab.length; i++) if (room(i) && !isLow(i)) lab[i] = OPEN;

  // Seeds for the blocks: big in places, a crowd of small ones in others.
  const spots = [];
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) spots.push([Math.min(w - 1, x + Math.floor(R() * 3)), Math.min(h - 1, y + Math.floor(R() * 3))]);
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  const seeds = [];
  for (const [x, y] of spots) {
    const i = y * w + x;
    if (lab[i] < 0) continue;
    const l = isLow(i);
    const crowd = 0.5 + 0.5 * Math.sin(x * 0.045 + 1.3) * Math.cos(y * 0.057 + 0.4);
    const gap = K * V.blocks * span(R, 0.45, 1.35) * (0.7 + 0.55 * crowd);
    if (seeds.every((s) => s.l !== l || Math.hypot(s.x - x, s.y - y) > gap)) seeds.push({ x, y, l, squash: span(R, 0.75, 1.35), turn: R() * 3.14 });
  }
  // Each cell to its nearest seed, each seed reaching further one way than another.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (lab[i] < 0) continue;
      const l = isLow(i);
      let best = Infinity;
      for (let k = 0; k < seeds.length; k++) {
        const s = seeds[k];
        const [dx, dy] = [x - s.x, y - s.y];
        if (s.l !== l || dx > 56 || dx < -56 || dy > 56 || dy < -56) continue;
        const [a, b] = [dx * Math.cos(s.turn) + dy * Math.sin(s.turn), dy * Math.cos(s.turn) - dx * Math.sin(s.turn)];
        const d = (a * s.squash) ** 2 + (b / s.squash) ** 2;
        if (d < best) { best = d; lab[i] = k + 1; }
      }
    }
  }
  // Scraps join a neighbour.
  const seen = new Uint8Array(lab.length);
  for (let i = 0; i < lab.length; i++) {
    if (lab[i] <= 0 || seen[i]) continue;
    const cells = [i];
    seen[i] = 1;
    let next = 0;
    for (let k = 0; k < cells.length; k++) {
      for (const j of beside(cells[k])) {
        if (lab[j] === lab[i]) { if (!seen[j]) { seen[j] = 1; cells.push(j); } } else if (lab[j] > 0 && seeds[lab[j] - 1].l === seeds[lab[i] - 1].l) next = lab[j];
      }
    }
    if (cells.length < 0.12 * K * K && next) for (const j of cells) lab[j] = next;
  }
  return { lab, w, h, half: seeds.map((s) => s.l) };
}

/** Each block's outline on the plan: rings of [corner, who's across the edge that leaves it]. */
function blockRings({ lab, w, h }) {
  const w1 = w + 1;
  const next = new Map();
  const go = (l, from, to, across) => {
    if (!next.has(l)) next.set(l, new Map());
    const m = next.get(l);
    if (m.has(from)) m.get(from).push([to, across]);
    else m.set(from, [[to, across]]);
  };
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const i = r * w + c;
      const l = lab[i];
      if (l <= 0) continue;
      const at = r * w1 + c;
      const n = r ? lab[i - w] : OUT, e = c < w - 1 ? lab[i + 1] : OUT, s = r < h - 1 ? lab[i + w] : OUT, west = c ? lab[i - 1] : OUT;
      if (n !== l) go(l, at, at + 1, n);
      if (e !== l) go(l, at + 1, at + 1 + w1, e);
      if (s !== l) go(l, at + 1 + w1, at + w1, s);
      if (west !== l) go(l, at + w1, at, west);
    }
  }
  const out = [];
  for (const [label, m] of next) {
    for (const start of m.keys()) {
      const ring = [];
      let k = start;
      while (m.get(k)?.length) {
        const [to, across] = m.get(k).pop();
        ring.push([k, across]);
        k = to;
      }
      if (ring.length < 8) continue;
      let area = 0;
      ring.forEach(([a], i) => {
        const b = ring[(i + 1) % ring.length][0];
        area += (a % w1) * Math.floor(b / w1) - (b % w1) * Math.floor(a / w1);
      });
      if (area > 12) out.push({ label, ring: ring.map(([a, across]) => ({ x: (a % w1) / K - PAD, z: Math.floor(a / w1) / K - PAD, across })) });
    }
  }
  return out;
}

const SUN = new THREE.Vector3(-0.46, 0.78, -0.42).normalize();

/**
 * The rock as geometry: { rock, ground }, each { pos, col } triangles. `rock`
 * holds the bedrock and loose stones, `ground` the dirt banked round its
 * foot (it wears the floor's own texture).
 */
function rockwork(level, walls, solids, plan, R) {
  const rock = { pos: [], col: [], side: [] }; // side: how far round its outline each corner of a playing face is, and 1, or 2 on a half-wall (elsewhere 0, 0)
  const ground = { pos: [], col: [] };
  const [a, b, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const shade = (d) => Math.max(V.shade[0], Math.min(V.shade[1], V.shade[2] + V.shade[3] * d));
  const paint = (k, tone) => {
    for (let i = 0; i < 3; i++) rock.col.push(0.8 * Math.max(0, k * tone[i]) ** 2.2);
  };
  /** One flat facet, lit by which way it faces; `dim(p)` darkens each corner. */
  const facet = (P, Q, S, tone, dim) => {
    a.set(Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]);
    b.set(S[0] - P[0], S[1] - P[1], S[2] - P[2]);
    n.crossVectors(a, b);
    if (n.lengthSq() < 1e-10) return;
    n.normalize();
    const lit = (shade(n.dot(SUN)) + (R() - 0.5) * V.facetTone) * tone[3];
    for (const p of [P, Q, S]) {
      rock.pos.push(...p);
      paint(lit * dim(p), tone);
    }
  };
  const full = CONFIG.render.wallHeight;
  const half = full * CONFIG.render.halfWallShare;

  // The true wall outlines, with how far round each one every place on them
  // is; found by tile.
  const lines = (solids ? [...solids, ...walls] : walls).map((p, k) => ({ ...outlineOf(p), full: !solids || k >= solids.length }));
  const edges = new Map();
  const NEAR = 0.4;
  lines.forEach((o) => {
    o.pts.forEach((q, i) => {
      const r = o.pts[(i + 1) % o.n];
      for (let z = Math.floor(Math.min(q.z, r.z) - NEAR); z <= Math.floor(Math.max(q.z, r.z) + NEAR); z++) {
        for (let x = Math.floor(Math.min(q.x, r.x) - NEAR); x <= Math.floor(Math.max(q.x, r.x) + NEAR); x++) {
          const k = z * 10000 + x;
          if (!edges.has(k)) edges.set(k, []);
          edges.get(k).push([q.x, q.z, r.x, r.z, o, o.at[i]]);
        }
      }
    });
  });
  /** The nearest place on an outline within `most` tiles: { x, z, o, s, d }. (`which`: only a full wall's, true, or one round the half-walls too, false.) */
  const onEdge = (x, z, most = 0.14, which = null) => {
    let at = null;
    for (const [ax, az, bx, bz, o, s] of edges.get(Math.floor(z) * 10000 + Math.floor(x)) ?? []) {
      if (which !== null && o.full !== which) continue;
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l * l)));
      const [qx, qz] = [ax + (bx - ax) * t, az + (bz - az) * t];
      const d = Math.hypot(x - qx, z - qz);
      if (d < most) { most = d; at = { x: qx, z: qz, o, s: s + t * l, d }; }
    }
    return at;
  };
  const lowAt = (x, z) => {
    const l = plan.lab[Math.floor((z + PAD) * K) * plan.w + Math.floor((x + PAD) * K)];
    return l > 0 ? plan.half[l - 1] : null;
  };

  // --- The playing face: the outline itself, stood up. ---
  // Its shading runs smoothly round it, so a straight wall reads as straight
  // and a curve as a curve. Only its upper edge is worn: a narrow chamfer
  // whose lower line wavers, with a chip out of it here and there.
  for (const o of lines) {
    const h = o.full ? full : half;
    // (The strip meets itself at the far side, out of sight.)
    let start = 0;
    o.pts.forEach((p, i) => { if (p.z < o.pts[start].z) start = i; });
    const shift = chance(o.pts[start].x, o.pts[start].z, 8) * V.sideTiles; // (not from R: the blocks' shapes hang on its order)
    const m = o.n;
    const dir = o.pts.map((p, i) => {
      const q = o.pts[(i + 1) % m];
      const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      return [(q.z - p.z) / l, -(q.x - p.x) / l]; // out over the floor
    });
    const [f1, f2, f3] = [R() * 6, R() * 6, R() * 6];
    const worn = (s) => {
      // (The same whichever segment asks: it depends only on the place.)
      const k = Math.round((s % o.S) * 40);
      const chip = chance(k, 7, 1) < 0.12 ? 0.2 * chance(k, 9, 2) : 0;
      // (In places hardly worn at all: an even bevel all along looks cast.)
      const much = Math.max(0, 0.45 + 0.6 * Math.sin(s * 2.3 + f2) * Math.sin(s * 1.1 + f1) + 0.35 * Math.sin(s * 5.7 + f3));
      return h * (0.985 - 0.13 * much * (0.6 + 0.6 * chance(k, 3, 3)) - chip);
    };
    for (let i = 0; i < m; i++) {
      const [p, q] = [o.pts[i], o.pts[(i + 1) % m]];
      const l = o.at[i + 1] - o.at[i];
      if (l < 1e-6) continue;
      if (!o.full && lowAt((p.x + q.x) / 2 - dir[i][0] * 0.09, (p.z + q.z) / 2 - dir[i][1] * 0.09) === false) continue; // (a full wall's face stands here)
      const [before, after] = [dir[(i + m - 1) % m], dir[(i + 1) % m]];
      const soft = (u, v) => (u[0] * v[0] + u[1] * v[1] > 0.8 ? [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2] : u);
      const [n0, n1] = [soft(dir[i], before), soft(dir[i], after)];
      const cuts = Math.max(1, Math.round(l / 0.13));
      const post = (k) => {
        const t = k / cuts;
        const s = o.at[i] + l * t;
        const nx = n0[0] + (n1[0] - n0[0]) * t;
        const nz = n0[1] + (n1[1] - n0[1]) * t;
        let [x, z] = [p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t];
        if (solids && o.full) {
          // Where a half-wall joins it, balls meet the two as one shape, rounded a little differently: follow that.
          const e = onEdge(x, z, 0.09, false);
          const m = e?.o.normal(e.s);
          if (e && (x - e.x) * m[0] + (z - e.z) * m[1] < 0) [x, z] = [e.x, e.z];
        }
        const L = shade((nx * SUN.x + nz * SUN.z) * 0.95);
        const drift = 1 + 0.06 * Math.sin(s * 1.9 + f1) + 0.045 * Math.sin(s * 4.3 + f2) + 0.03 * Math.sin(s * 9.1 + f3);
        const rim = V.rim;
        const y = worn(s);
        const round = shift + ((s - o.at[start] + o.S * 2 - 1e-4) % o.S);
        return {
          round,
          pts: [[x + nx * 0.004, 0, z + nz * 0.004], [x + nx * 0.004, h * 0.42, z + nz * 0.004], [x + nx * 0.004, y, z + nz * 0.004], [x - nx * rim, h, z - nz * rim]],
          tone: [L * 0.58 * drift, L * 0.86 * drift, L * drift, (shade(nx * SUN.x * 0.6 + nz * SUN.z * 0.6 + SUN.y * 0.7) * 0.72 + L * 0.28) * drift * (0.9 + 0.2 * chance(Math.round(s * 9), 5, 4))],
        };
      };
      let was = post(0);
      for (let k = 1; k <= cuts; k++) {
        const now = post(k);
        for (let y = 0; y < 3; y++) {
          for (const [e, c] of [[now, y], [was, y], [was, y + 1], [now, y], [was, y + 1], [now, y + 1]]) {
            rock.pos.push(...e.pts[c]);
            rock.side.push(Math.abs(now.round - was.round) < 1 || e === was ? e.round : was.round + l / cuts, o.full ? 1 : 2);
            // (The chamfer is a plane of its own: its lower edge takes its light too.)
            paint(y === 2 ? e.tone[3] : e.tone[c], [1, 1, 1]);
          }
        }
        was = now;
      }
    }
  }

  // --- The tops, block by block, and the outer sides. ---
  const rings = blockRings(plan);
  const w1 = plan.w + 1;
  // Corners of the plan on a playing edge (every block there must agree), or on the earth.
  const [touches, outside] = [new Set(), new Set()];
  const key = (p) => Math.round((p.z + PAD) * K) * w1 + Math.round((p.x + PAD) * K);
  const plays = (across, low) => across === OPEN || (!low && across > 0 && plan.half[across - 1]); // (a full wall's edge above a half-wall is a face too)
  for (const { label, ring } of rings) {
    ring.forEach((p, i) => {
      const set = plays(p.across, plan.half[label - 1]) ? touches : p.across === OUT ? outside : null;
      if (set) for (const q of [p, ring[(i + 1) % ring.length]]) set.add(key(q));
    });
  }
  /** A corner of the plan as the rock really has it: exactly on the outline if it touches it. */
  const settle = (p) => {
    const e = touches.has(key(p)) && onEdge(p.x, p.z);
    if (e) return [e.x, e.z];
    return [p.x + (chance(p.x, p.z, 1) - 0.5) * 0.07, p.z + (chance(p.x, p.z, 2) - 0.5) * 0.07];
  };

  for (const { label, ring } of rings) {
    const low = plan.half[label - 1];
    const base = low ? half : full;
    let from = ring.findIndex((p, i) => p.across !== ring[(i + ring.length - 1) % ring.length].across);
    if (from < 0) from = 0;
    const runs = [];
    for (let i = 0; i < ring.length; i++) {
      const p = ring[(from + i) % ring.length];
      const last = runs[runs.length - 1];
      if (last && last.across === p.across) last.pts.push(p);
      else runs.push({ across: p.across, pts: [p] });
    }
    const verts = []; // [x, z, kind of the edge leaving it, how deep its crack is]
    runs.forEach((run, i) => {
      const end = runs[(i + 1) % runs.length].pts[0];
      const kind = plays(run.across, low) ? 'face' : run.across === OUT ? 'out' : run.across > 0 && plan.half[run.across - 1] !== low ? 'step' : 'crack';
      let placed;
      if (kind === 'face') {
        // The outline's own points, from where this block meets it to where it leaves.
        const whole = runs.length === 1;
        const [e0, e1] = [onEdge(run.pts[0].x, run.pts[0].z), onEdge(end.x, end.z)];
        const o = e0?.o;
        const len = o && e1?.o === o ? (whole ? o.S : (((e1.s - e0.s) % o.S) + o.S) % o.S) : -1;
        if (len >= 0 && len < run.pts.length / K + 0.3) {
          const at = [];
          for (let k = 0; k < o.n * 2; k++) {
            const s = o.at[k % o.n] + (k >= o.n ? o.S : 0) - e0.s;
            if (s > 0.02 && s < len - 0.02) at.push(s);
          }
          const cuts = [0, ...at, len];
          const more = cuts.flatMap((s, k) => {
            const g = (cuts[k + 1] ?? s) - s;
            const m = Math.max(1, Math.round(g / 0.24));
            return g > 0 ? Array.from({ length: m }, (_, q) => s + (g * q) / m) : [];
          });
          placed = [...more.map((s) => o.point(e0.s + s)), [e1.x, e1.z]];
        } else placed = [...run.pts, end].map((p) => { const e = onEdge(p.x, p.z); return e ? [e.x, e.z] : [p.x, p.z]; });
      } else {
        let path = [...run.pts, end].map((p) => [p.x, p.z]);
        const flip = run.across > 0 && run.across < label;
        if (flip) path.reverse();
        let line = simplify(path, 0.07);
        line = line.flatMap((p, k) => {
          const q = line[k + 1];
          if (!q) return [p];
          const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          const m = Math.floor(l / span(() => chance(p[0], q[1], 4), 0.2, 0.42));
          return [p, ...Array.from({ length: m }, (_, j) => {
            const f = (j + 0.5 + chance(p[0], q[0], 5 + j) * 0.8) / (m + 0.8);
            const w = (chance(p[1], q[1], 9 + j) - 0.5) * 0.13;
            return [p[0] + (q[0] - p[0]) * f - ((q[1] - p[1]) / l) * w, p[1] + (q[1] - p[1]) * f + ((q[0] - p[0]) / l) * w];
          })];
        });
        placed = line;
        const ends = flip ? [end, run.pts[0]] : [run.pts[0], end];
        placed[0] = settle(ends[0]);
        placed[placed.length - 1] = settle(ends[1]);
        if (flip) placed.reverse();
      }
      placed.pop();
      const pair = kind === 'crack' ? chance(Math.min(label, run.across), Math.max(label, run.across), 6) : 1;
      for (const p of placed) verts.push([p[0], p[1], kind, pair < V.seams ? 0.1 + pair * 0.5 : 0.55 + 0.45 * pair]);
    });
    // No thin splinters sticking out over the earth.
    for (let i = 0; i < verts.length && verts.length > 4; i++) {
      const [o, p, q] = [verts[(i + verts.length - 1) % verts.length], verts[i], verts[(i + 1) % verts.length]];
      if (p[2] !== 'out' || o[2] !== 'out') continue;
      const [ax, az, bx, bz] = [o[0] - p[0], o[1] - p[1], q[0] - p[0], q[1] - p[1]];
      if ((ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1) > 0.45) {
        verts.splice(i, 1);
        i = Math.max(-1, i - 2);
      }
    }
    const foot = verts.filter((p, i) => Math.hypot(p[0] - verts[(i + 1) % verts.length][0], p[1] - verts[(i + 1) % verts.length][1]) > 0.015);
    if (foot.length < 3) continue;
    let area = 0;
    let around = 0;
    let [cx, cz] = [0, 0];
    foot.forEach((p, i) => {
      const q = foot[(i + 1) % foot.length];
      area += (p[0] * q[1] - q[0] * p[1]) / 2;
      around += Math.hypot(q[0] - p[0], q[1] - p[1]);
      cx += p[0] / foot.length;
      cz += p[1] / foot.length;
    });
    if (area < 0.004) continue;
    const ease = Math.min(1, (area * 2) / around / 0.24);
    const H = base + full * span(R, V.heights[0], V.heights[1]) * (low ? 0.6 : 1) * ease;
    const lean = [(R() - 0.5) * V.lean, (R() - 0.5) * V.lean];
    const topAt = (x, z) => Math.max(base * 0.98, Math.min(base + full * V.heights[1] * 1.3, H + (x - cx) * lean[0] + (z - cz) * lean[1]));
    const hue = (R() - 0.5) * 0.06;
    const tone = [1 + hue, 1, 1 - hue * 0.6, 1 + (R() - 0.5) * 0.1];
    const N = foot.length;
    const kinds = foot.map((p, i) => [p[2], foot[(i + N - 1) % N][2]]);
    const on = (i, k) => kinds[i][0] === k || kinds[i][1] === k;
    // How the outer side is drawn in going up; inward at each corner.
    const inward = foot.map((p, i) => {
      const o = foot[(i + N - 1) % N];
      const q = foot[(i + 1) % N];
      const l1 = Math.hypot(p[0] - o[0], p[1] - o[1]) || 1;
      const l2 = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const m = [-(p[1] - o[1]) / l1 - (q[1] - p[1]) / l2, (p[0] - o[0]) / l1 + (q[0] - p[0]) / l2];
      const l = Math.hypot(...m) || 1;
      const k = Math.min(1.3, 2 / l) / l;
      return [m[0] * k, m[1] * k];
    });
    const levels = [[], [], [], []];
    const dark = new Map(); // a crack's bottom, darker
    foot.forEach((p, i) => {
      const g = [R(), R(), R(), R()];
      const at = (d, y) => [p[0] + inward[i][0] * d, y, p[1] + inward[i][1] * d];
      let ring4;
      if (on(i, 'face')) {
        // The rim: level, and just inside the outline all along it. The top starts there.
        // (Drawn in along the outline's own normal, so the blocks either side of a fracture share it: no gap.)
        const e = onEdge(p[0], p[1], 0.05);
        if (e) inward[i] = e.o.normal(e.s);
        const rim = at(V.rim, base);
        // (Where the rock is a thin neck, less far in: the two sides mustn't cross.)
        let into = V.rim + (0.05 + 0.1 * g[0]) * ease;
        for (let go = 0; go < 3 && into > V.rim * 1.5; go++) {
          const [x, , z] = at(into, 0);
          if ((onEdge(x, z)?.d ?? into) >= into * 0.8) break;
          into = Math.max(V.rim * 1.5, into * 0.6);
        }
        ring4 = [rim, rim, rim, at(into, base + (topAt(p[0], p[1]) - base) * (0.25 + 0.4 * g[1]) + 0.012 * g[2])];
      } else if (on(i, 'out')) {
        const t = topAt(p[0], p[1]);
        ring4 = [at(0, 0), at((0.015 + 0.055 * g[0]) * ease, base * (0.3 + 0.32 * g[3])), at((0.085 + 0.08 * g[1]) * ease, t - base * (0.08 + 0.26 * g[0])), at((0.17 + 0.14 * g[2]) * ease, t)];
      } else {
        // A fracture: a shallow groove, gone before it reaches the playing edge.
        const e = onEdge(p[0], p[1], NEAR);
        const away = e ? Math.max(0, Math.min(1, (e.d - 0.1) / 0.24)) : 1;
        const t = topAt(p[0], p[1]);
        const deep = kinds[i].includes('step') ? 0 : V.groove * p[3] * away;
        const floor = base + 0.02 * away - deep; // (the same for both blocks along it: it doesn't depend on either)
        const lowest = [p[0], floor, p[1]];
        dark.set(lowest, 1 - 0.62 * away * Math.min(1, p[3] * 1.3));
        ring4 = [lowest, lowest, at((0.014 + 0.03 * g[0] * away) * ease, floor + Math.max(0, t - floor) * (0.55 + 0.3 * g[1]) * Math.max(0.2, away)), at((0.05 + 0.1 * g[2]) * ease, base + (t - base) * Math.max(0.3, away))];
      }
      // Nothing of the tops may stand out past the rim, over the floor.
      for (const q of new Set(ring4)) {
        for (let go = 0; go < 4; go++) { // (in a tight corner, moving in from one edge can meet the next)
          const m = onEdge(q[0], q[2], NEAR, solids ? !low : null);
          if (!m) break;
          const [nx, nz] = m.o.normal(m.s);
          if ((q[0] - m.x) * nx + (q[2] - m.z) * nz >= V.rim * 0.98) break;
          q[0] = m.x + nx * V.rim;
          q[2] = m.z + nz * V.rim;
        }
      }
      ring4.forEach((q, k) => levels[k].push(q));
    });
    const dim = (p) => dark.get(p) ?? (p[1] < base * 0.8 ? 0.56 + 0.44 * Math.max(0, p[1] / (base * 0.8)) : 1);
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const [l0, l1, u0, u1] = [levels[k][i], levels[k][j], levels[k + 1][i], levels[k + 1][j]];
        if (R() < 0.5) {
          facet(l1, l0, u0, tone, dim);
          facet(l1, u0, u1, tone, dim);
        } else {
          facet(l1, l0, u1, tone, dim);
          facet(l0, u0, u1, tone, dim);
        }
      }
    }
    // The middle of the top: a few uneven planes.
    const top = levels[3];
    const plain = () => 1;
    const lay = (p, q, r, deep) => {
      const size = Math.abs((q[0] - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (q[2] - p[2])) / 2;
      if (size > V.plane && deep < 3) {
        const [f, k] = [span(R, 0.22, 0.45), span(R, 0.22, 0.45)];
        const m = [0, 1, 2].map((i) => p[i] * f + q[i] * k + r[i] * (1 - f - k));
        m[1] = Math.min(base + full * V.heights[1] * 1.5, m[1] + span(R, -0.012, 0.03) * Math.min(1, size / 0.12));
        lay(p, q, m, deep + 1);
        lay(q, r, m, deep + 1);
        lay(r, p, m, deep + 1);
      } else facet(p, q, r, tone, plain);
    };
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(top.map(([x, , z]) => new THREE.Vector2(x, z)), [])) {
      const [p, q, r] = [top[i], top[j], top[k]];
      const up = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]) > 0;
      if (up) lay(p, q, r, 0);
      else lay(p, r, q, 0);
    }
  }
  while (rock.side.length < (rock.pos.length / 3) * 2) rock.side.push(0);
  rock.bedrock = rock.pos.length; // (what follows is loose stones)

  // Dirt banked against the rock, and stones fallen from it, half sunk.
  const clear = (x, z) => ['floor', 'divot', 'bump'].includes(tileAt(level, Math.floor(x), Math.floor(z)));
  const soil = (P, Q, S) => {
    ground.pos.push(...P, ...Q, ...S);
    a.set(Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]);
    b.set(S[0] - P[0], S[1] - P[1], S[2] - P[2]);
    n.crossVectors(a, b).normalize();
    const k = 0.8 * (0.86 + 0.42 * n.dot(SUN) + (R() - 0.5) * 0.12);
    for (let i = 0; i < 9; i++) ground.col.push(k);
  };
  const stone = (x, z, r) => {
    const m = 5 + Math.floor(R() * 2);
    const t0 = R() * 6.28;
    const tall = r * span(R, 0.45, 0.8);
    const tone = [1, 1, 1, span(R, 0.8, 1.05)];
    const lowRing = [];
    const highRing = [];
    const tip = [(R() - 0.5) * r * 0.5, (R() - 0.5) * r * 0.5];
    for (let i = 0; i < m; i++) {
      const t = t0 + ((i + (R() - 0.5) * 0.5) / m) * 6.283;
      const d = r * span(R, 0.8, 1.15);
      lowRing.push([x + Math.cos(t) * d, 0.001, z + Math.sin(t) * d * 0.85]);
      const e = d * span(R, 0.4, 0.68);
      highRing.push([x + tip[0] + Math.cos(t) * e, tall * span(R, 0.75, 1.1), z + tip[1] + Math.sin(t) * e * 0.85]);
    }
    const dim = (p) => 0.6 + 0.4 * Math.min(1, p[1] / tall);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      facet(lowRing[j], lowRing[i], highRing[i], tone, dim);
      facet(lowRing[j], highRing[i], highRing[j], tone, dim);
      if (i > 0 && i < m - 1) facet(highRing[0], highRing[j], highRing[i], tone, dim);
    }
  };
  for (const p of solids ?? walls) {
    const o = outlineOf(p);
    const out = (s, d) => {
      const [x, z] = o.point(s);
      const [nx, nz] = o.normal(s);
      return [x - nx * d, z - nz * d];
    };
    const steps = Math.max(6, Math.round(o.S / 0.2));
    const [f1, f2] = [Math.max(1, Math.round(o.S / 2.6)), Math.max(2, Math.round(o.S / 1.1))];
    const [t1, t2] = [R() * 6.28, R() * 6.28];
    const prof = Array.from({ length: steps }, (_, i) => {
      const s = ((i + (R() - 0.5) * 0.5) / steps) * o.S;
      const much = Math.max(0, 0.5 + 0.38 * Math.sin((s / o.S) * 6.283 * f1 + t1) + 0.24 * Math.sin((s / o.S) * 6.283 * f2 + t2) + (R() - 0.5) * 0.3);
      const wide = V.bank[0] * much * span(R, 0.75, 1.15);
      const [x1, z1] = out(s, 0.03 + wide * 0.45);
      const [x2, z2] = out(s, 0.05 + wide);
      const [x0, z0] = out(s, -0.09);
      const tall = V.bank[1] * much * span(R, 0.8, 1.2);
      return { ok: clear(x2, z2) && clear(...out(s, 0.02)), a: [x0, tall, z0], b: [x1, tall * 0.55, z1], c: [x2, 0.002, z2] };
    });
    prof.forEach((q, i) => {
      const r = prof[(i + 1) % steps];
      if (!q.ok || !r.ok) return;
      soil(q.a, r.b, r.a);
      soil(q.a, q.b, r.b);
      soil(q.b, r.c, r.b);
      soil(q.b, q.c, r.c);
    });
    // Falls of stones, gathered here and there along the foot.
    for (let s = R() * V.falls; s < o.S; s += V.falls * span(R, 0.45, 1.6)) {
      const m = 2 + Math.floor(R() * 7);
      for (let i = 0; i < m; i++) {
        const r = i ? span(R, 0.016, 0.045) : span(R, 0.045, 0.085);
        const [x, z] = out(s + (R() - 0.5) * 0.9, span(R, 0.05, 0.12) + R() ** 2 * 0.2);
        if (clear(x, z)) stone(x, z, r);
      }
    }
  }
  while (rock.side.length < (rock.pos.length / 3) * 2) rock.side.push(0);
  return { rock, ground };
}

/** What lies on a level's floor over the packed earth: dust, bedrock showing through, gravel, all thicker by the rock. */
function groundCanvas(level, walls, u, R) {
  const { width, height } = level;
  const [W, H] = [(width + PAD * 2) * u, (height + PAD * 2) * u];
  const [c, g] = canvas(W, H);
  const P = (x, z) => [(x + PAD) * u, (z + PAD) * u];
  const fill = (pts, color, alpha) => {
    poly(g, pts);
    g.fillStyle = css(color, alpha);
    g.fill();
  };
  const [dust, clay, dark] = [rgb(V.dust), rgb(V.clay), rgb(V.clayDark)];
  const pebble = (x, z, r) => {
    const [px, py] = P(x, z);
    const s = r * u;
    const p = shard(R, px, py, s, s * span(R, 0.6, 0.85), R() * 3, 5);
    fill(p.map(([a, b]) => [a + s * 0.22, b + s * 0.42]), dark, 0.75);
    const col = lum(mix(ROCK, clay, span(R, 0.1, 0.6)), span(R, 0.75, 1.05));
    fill(p, col, 1);
    fill([p[0], p[1], p[2], [px, py]].map(([a, b]) => [a - s * 0.06, b - s * 0.1]), lum(col, 1.22), 0.6);
  };
  const area = width * height;
  // Bedrock: low shelves of the same rock, worn level with the dirt that laps over them.
  for (let i = 0; i < area * V.bedrock; i++) {
    const [x, z] = [R() * width, R() * height];
    const turn = R() * 3;
    const m = 2 + Math.floor(R() * 4);
    for (let k = 0; k < m; k++) {
      const [px, py] = P(x + (R() - 0.5) * 0.9, z + (R() - 0.5) * 0.6);
      const s = span(R, 0.16, 0.44) * u;
      const p = shard(R, px, py, s, s * span(R, 0.4, 0.75), turn + (R() - 0.5) * 0.5, 5 + Math.floor(R() * 2));
      const col = mix(lum(ROCK, span(R, 0.58, 0.72)), clay, 0.62);
      fill(p.map(([a, b]) => [a + 0.012 * u, b + 0.024 * u]), dark, 0.45);
      fill(p, col, 0.7);
      fill([p[0], p[1], p[2], p[3]], lum(col, span(R, 1.05, 1.13)), 0.5);
      for (let q = 0; q < 6; q++) {
        const [ax, ay] = p[Math.floor(R() * p.length)];
        const e = span(R, 0.05, 0.16) * u;
        fill(shard(R, ax, ay, e, e * 0.6, R() * 3, 6), mix(clay, dust, R() * 0.5), 0.8);
      }
    }
  }
  // Dust: thin drifts, built of small torn pieces.
  const drift = (x, z, size, n, alpha) => {
    const col = mix(clay, dust, span(R, 0.5, 1));
    for (let k = 0; k < n; k++) {
      const t = R() * 6.28;
      const d = R() ** 0.7 * size;
      const s = span(R, 0.06, 0.24) * u;
      const [px, py] = P(x + Math.cos(t) * d, z + Math.sin(t) * d * 0.6);
      fill(shard(R, px, py, s, s * span(R, 0.3, 0.6), (R() - 0.5) * 0.8, 5 + Math.floor(R() * 3)), lum(col, span(R, 0.94, 1.06)), alpha * span(R, 0.5, 1));
    }
  };
  for (let i = 0; i < area * V.drifts; i++) drift(R() * width, R() * height, span(R, 0.35, 1), 14, 0.26);
  // Along the rock.
  for (const p of walls) {
    const o = outlineOf(p);
    for (let s = R() * 0.3; s < o.S; s += span(R, 0.15, 0.5)) {
      const [x, z] = o.point(s);
      const [nx, nz] = o.normal(s);
      const d = span(R, 0.05, 0.3);
      drift(x - nx * d, z - nz * d, 0.22, 4, 0.34);
      const m = Math.floor(R() ** 2 * 6);
      for (let k = 0; k < m; k++) {
        const e = 0.1 + R() ** 1.8 * 0.6;
        const f = (R() - 0.5) * 0.5;
        pebble(x - nx * e + nz * f, z - nz * e - nx * f, span(R, 0.01, 0.034));
      }
    }
  }
  // Gravel further out: a scatter, and a few loose gatherings.
  for (let i = 0; i < area * V.gravel; i++) pebble(R() * width, R() * height, span(R, 0.008, 0.024));
  for (let i = 0; i < area * V.gathers; i++) {
    const [x, z] = [R() * width, R() * height];
    const m = 5 + Math.floor(R() * 10);
    for (let k = 0; k < m; k++) {
      const [t, d] = [R() * 6.28, R() ** 0.8 * 0.45];
      pebble(x + Math.cos(t) * d, z + Math.sin(t) * d * 0.65, k < 2 ? span(R, 0.035, 0.06) : span(R, 0.01, 0.03));
    }
  }
  return c;
}

/**
 * A level's own maps: `cap`, its weathered rock from above with the cobwebs on
 * it, and the earth past it; `moss`, what lies on its floor; and `rock`, its
 * geometry. (`solids`, walls together with half-walls, or null: as
 * moonlit.levelCanvases.)
 */
export function levelCanvases(level, walls, solids = null) {
  const { width, height } = level;
  const [w, h] = [width + PAD * 2, height + PAD * 2];
  const u = Math.floor(Math.min(V.capPxPerTile, Math.sqrt(V.capMaxPx / (w * h))));
  const [W, H] = [w * u, h * u];
  const R = rng(width * 137 + height * 19 + walls.length);
  for (let i = 0; i < 4; i++) R();
  const plan = layRock(level, walls, solids, R);
  const isRock = (x, y) => plan.lab[Math.floor(y * K) * plan.w + Math.floor(x * K)] > 0; // (tiles, margin and all)
  const [cap, g] = canvas(W, H);
  const rough = roughOnce();
  const pattern = (gg, tile, tiles) => {
    const p = gg.createPattern(tile, 'repeat');
    p.setTransform(new DOMMatrix().translate(PAD * u, PAD * u).scale((tiles * u) / tile.width));
    return p;
  };
  g.fillStyle = pattern(g, rough, ROUGH);
  g.fillRect(0, 0, W, H);

  // Cobwebs: at the thickest rock first (bends and junctions), then anywhere.
  const depthAt = (x, y) => {
    let d = 0;
    while (d < 1.6) {
      d += 0.1;
      for (let k = 0; k < 8; k++) if (!isRock(x + Math.cos(k * 0.785) * d, y + Math.sin(k * 0.785) * d)) return d;
    }
    return d;
  };
  let cells = 0;
  for (const l of plan.lab) if (l > 0) cells++;
  const spots = [];
  while (spots.length < 700) {
    const [x, y] = [R() * w, R() * h];
    if (!isRock(x, y)) continue;
    const deep = depthAt(x, y);
    spots.push({ x, y, deep, d: deep + R() * 0.45 });
  }
  spots.sort((p, q) => q.d - p.d);
  const webs = [];
  const want = Math.max(3, Math.round(cells / (K * K) / V.webEvery));
  for (const s of spots) {
    if (webs.length >= want) break;
    if (webs.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < V.webApart * span(R, 0.8, 1.5))) continue;
    // Hung from the rock's edge nearest it (its shoulder, a little in), fanning in across the top.
    let best = null;
    for (let k = 0; k < 24; k++) {
      const t = (k / 24) * 6.283;
      let d = 0;
      while (d < 1.5 && isRock(s.x + Math.cos(t) * d, s.y + Math.sin(t) * d)) d += 0.05;
      const score = d + R() * 0.25;
      if (!best || score < best.score) best = { t, d, score };
    }
    const d = Math.max(0, best.d - 0.13);
    webs.push({ x: s.x, y: s.y });
    web(g, (s.x + Math.cos(best.t) * d) * u, (s.y + Math.sin(best.t) * d) * u, best.t + Math.PI + (R() - 0.5) * 0.7, Math.min(span(R, ...V.webSize), s.deep * 2.1) * u, R, u);
  }

  // The earth past the rock, in its shadow by it.
  const [m, mg] = canvas(plan.w, plan.h);
  const img = mg.createImageData(plan.w, plan.h);
  plan.lab.forEach((l, i) => (img.data[i * 4 + 3] = l === OUT ? 255 : 0));
  mg.putImageData(img, 0, 0);
  const [under, ug] = canvas(W, H);
  ug.drawImage(m, 0, 0, W, H);
  ug.globalCompositeOperation = 'source-in';
  ug.fillStyle = pattern(ug, beyondOnce(), V.earthTiles);
  ug.fillRect(0, 0, W, H);
  // (Worked out on the plan's own small grid: it's all blur.)
  const [sh, sg] = canvas(plan.w, plan.h);
  sg.fillStyle = css(lum(rgb(V.earth), 0.3));
  sg.fillRect(0, 0, plan.w, plan.h);
  sg.globalCompositeOperation = 'destination-out';
  sg.filter = `blur(${0.26 * K}px)`;
  for (let i = 0; i < 2; i++) sg.drawImage(m, -K, -K, plan.w + 2 * K, plan.h + 2 * K); // (over the edges, or they'd darken too)
  ug.globalCompositeOperation = 'source-atop';
  ug.drawImage(sh, 0, 0, W, H);
  // Under the rock's outer edge the ground is dark, where its broken foot shows it (its alpha: the rock itself doesn't see that).
  const [rim, ri] = canvas(plan.w, plan.h);
  ri.fillStyle = '#000';
  const near = [-1, 0, 1, -2, 2].flatMap((x) => [-1, 0, 1, -2, 2].map((y) => y * plan.w + x));
  plan.lab.forEach((l, i) => { if (l > 0 && near.some((d) => plan.lab[i + d] === OUT)) ri.fillRect(i % plan.w, Math.floor(i / plan.w), 1, 1); });
  g.globalCompositeOperation = 'destination-out';
  g.globalAlpha = 0.8;
  g.drawImage(rim, 0, 0, W, H);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.drawImage(under, 0, 0);

  return { cap, moss: groundCanvas(level, solids ?? walls, u, R), rock: rockwork(level, walls, solids, plan, R), pad: PAD, pxPerTile: u };
}

const ROUGH = 8; // tiles the rock's weathering covers before it repeats
const roughOnce = cached(() => {
  const [c, g] = canvas(ROUGH * 96, ROUGH * 96);
  grit(g, c.width, c.height, 96, rng(1021));
  return c;
});
const beyondOnce = cached(beyondCanvas);
export const earthFloorTexture = cached(() => flat(earthFloorCanvas(), V.clayTiles));
export const beyondTexture = cached(() => flat(beyondOnce(), V.earthTiles));
export const rockFaceTexture = cached(() => {
  const t = toTexture(rockFaceCanvas(), { color: true });
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.userData.tiles = V.sideTiles;
  t.userData.walls = 1;
  return t;
});

/** The same as textures, with where they lie (textures.setLevelMaps), and the rock's geometry (levelView). */
export function levelMaps(level, walls, solids) {
  const { cap, moss, rock } = levelCanvases(level, walls, solids);
  const tex = (c) => {
    const t = toTexture(c, { repeat: false, color: true });
    t.flipY = false;
    return t;
  };
  return { cap: tex(cap), moss: tex(moss), rock, rect: [-PAD, -PAD, 1 / (level.width + PAD * 2), 1 / (level.height + PAD * 2)] };
}
