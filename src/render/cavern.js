// The Caverns' look, "Spider's Lair" (design doc: Themes): a natural cavern,
// the roughest place in the game. Nothing in it is built:
//   - the rock is real geometry, not the walls' smooth outline extruded: it's
//     broken into blocks of uneven size (layRock), each its own faceted boulder
//     with a crooked foot, a leaning top at its own height, broken shoulders
//     and gaps cut down between it and the next (rockwork). It only strays a
//     few hundredths of a tile from the walls the balls really bounce off;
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

/** The rock's sides, a tile that repeats (the light and dark of them is in the geometry). */
export function rockFaceCanvas() {
  const u = V.sidePxPerTile;
  const [c, g] = canvas(V.sideTiles * u, Math.round(CONFIG.render.wallHeight * u * (1 + CONFIG.render.halfWallShare)));
  grit(g, c.width, c.height, u, rng(1013));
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
 * holds the boulders and loose stones, `ground` the dirt banked round their
 * feet (it wears the floor's own texture).
 */
function rockwork(level, walls, solids, plan, R) {
  const rock = { pos: [], col: [] };
  const ground = { pos: [], col: [] };
  const [a, b, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  /** One flat facet, lit by which way it faces; `dim(y)` darkens it by height. */
  const facet = (P, Q, S, tone, dim) => {
    a.set(Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]);
    b.set(S[0] - P[0], S[1] - P[1], S[2] - P[2]);
    n.crossVectors(a, b);
    if (n.lengthSq() < 1e-9) return;
    n.normalize();
    const lit = Math.max(V.shade[0], Math.min(V.shade[1], V.shade[2] + V.shade[3] * n.dot(SUN) + (R() - 0.5) * 0.11)) * tone[3];
    for (const p of [P, Q, S]) {
      rock.pos.push(...p);
      const k = lit * dim(p[1]);
      for (let i = 0; i < 3; i++) rock.col.push(0.8 * Math.max(0, k * tone[i]) ** 2.2);
    }
  };
  // The true wall edges, by tile, to set the rock's feet on.
  const lines = solids ? [...solids, ...walls] : walls;
  const edges = new Map();
  for (const p of lines) {
    p.forEach((q, i) => {
      const r = p[(i + 1) % p.length];
      for (let z = Math.floor(Math.min(q.z, r.z) - 0.15); z <= Math.floor(Math.max(q.z, r.z) + 0.15); z++) {
        for (let x = Math.floor(Math.min(q.x, r.x) - 0.15); x <= Math.floor(Math.max(q.x, r.x) + 0.15); x++) {
          const k = z * 10000 + x;
          if (!edges.has(k)) edges.set(k, []);
          edges.get(k).push([q.x, q.z, r.x, r.z]);
        }
      }
    });
  }
  const onEdge = (x, z) => {
    let best = 0.14;
    let at = null;
    for (const [ax, az, bx, bz] of edges.get(Math.floor(z) * 10000 + Math.floor(x)) ?? []) {
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l * l)));
      const [qx, qz] = [ax + (bx - ax) * t, az + (bz - az) * t];
      const d = Math.hypot(x - qx, z - qz);
      if (d < best) { best = d; at = [qx, qz, (bz - az) / l, -(bx - ax) / l]; } // (and which way the floor is)
    }
    return at;
  };
  /** A place on the plan as the rock really has it: feet on the walls' edge, spilling a little past it. */
  const settle = (x, z, floor) => {
    const e = floor && onEdge(x, z);
    if (!e) return [x + (chance(x, z, 1) - 0.5) * 0.07, z + (chance(x, z, 2) - 0.5) * 0.07];
    const o = V.spill[0] + (V.spill[1] - V.spill[0]) * chance(e[0], e[1], 3) ** 1.3;
    return [e[0] + e[2] * o, e[1] + e[3] * o];
  };

  const full = CONFIG.render.wallHeight;
  const rings = blockRings(plan);
  const w1 = plan.w + 1;
  // Corners of the plan that touch floor (every block there must agree).
  const touches = new Set();
  for (const { ring } of rings) ring.forEach((p, i) => { if (p.across === OPEN) for (const q of [p, ring[(i + 1) % ring.length]]) touches.add(Math.round((q.z + PAD) * K) * w1 + Math.round((q.x + PAD) * K)); });
  const onFloor = (p) => touches.has(Math.round((p.z + PAD) * K) * w1 + Math.round((p.x + PAD) * K));

  for (const { label, ring } of rings) {
    const low = plan.half[label - 1];
    // Runs of the outline with one neighbour across: straightened into crooked,
    // angular lines, the same whichever block of the two asks.
    let from = ring.findIndex((p, i) => p.across !== ring[(i + ring.length - 1) % ring.length].across);
    if (from < 0) from = 0;
    const runs = [];
    for (let i = 0; i < ring.length; i++) {
      const p = ring[(from + i) % ring.length];
      const last = runs[runs.length - 1];
      if (last && last.across === p.across) last.pts.push(p);
      else runs.push({ across: p.across, pts: [p] });
    }
    const verts = []; // [x, z, kind of the edge leaving it]
    runs.forEach((run, i) => {
      const end = runs[(i + 1) % runs.length].pts[0];
      const floor = run.across === OPEN;
      const kind = floor ? 'floor' : run.across === OUT ? 'out' : plan.half[run.across - 1] !== low ? 'step' : 'crack';
      let path = [...run.pts, end].map((p) => [p.x, p.z]);
      const flip = !floor && run.across > 0 && run.across < label;
      if (flip) path.reverse();
      if (floor) path = path.map(([x, z]) => onEdge(x, z)?.slice(0, 2) ?? [x, z]);
      let line = runs.length === 1 ? [...simplify(path.slice(0, (path.length >> 1) + 1), 0.045).slice(0, -1), ...simplify(path.slice(path.length >> 1), 0.045)] : simplify(path, floor ? 0.045 : 0.07);
      // No long clean stretches.
      line = line.flatMap((p, k) => {
        const q = line[k + 1];
        if (!q) return [p];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const m = Math.floor(l / span(() => chance(p[0], q[1], 4), 0.2, 0.42));
        return [p, ...Array.from({ length: m }, (_, j) => {
          const f = (j + 0.5 + chance(p[0], q[0], 5 + j) * 0.8) / (m + 0.8);
          const o = floor ? 0 : (chance(p[1], q[1], 9 + j) - 0.5) * 0.13;
          return [p[0] + (q[0] - p[0]) * f - ((q[1] - p[1]) / l) * o, p[1] + (q[1] - p[1]) * f + ((q[0] - p[0]) / l) * o];
        })];
      });
      const last = line.length - 1;
      const placed = line.map(([x, z], k) => (k === 0 || k === last ? settle(x, z, floor || onFloor({ x, z })) : floor ? settle(x, z, true) : [x, z]));
      if (floor) {
        // (Its ends are shared corners: the same as the plan's own, snapped.)
        placed[0] = settle(run.pts[0].x, run.pts[0].z, true);
        placed[last] = settle(end.x, end.z, true);
      }
      if (flip) placed.reverse();
      placed.pop();
      // How deep the crack between these two is.
      const pair = kind === 'crack' ? chance(Math.min(label, run.across), Math.max(label, run.across), 6) : 1;
      const cut = pair < V.seams ? 0.12 + pair * 0.4 : 1;
      for (const p of placed) verts.push([p[0], p[1], kind, cut]);
    });
    // No thin splinters sticking out over the earth.
    for (let i = 0; i < verts.length && verts.length > 4; i++) {
      const [o, p, q] = [verts[(i + verts.length - 1) % verts.length], verts[i], verts[(i + 1) % verts.length]];
      if (p[2] !== 'out' && o[2] !== 'out') continue;
      const [ax, az, bx, bz] = [o[0] - p[0], o[1] - p[1], q[0] - p[0], q[1] - p[1]];
      if ((ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1) > 0.45) {
        verts.splice(i, 1);
        i = Math.max(-1, i - 2);
      }
    }
    const foot = verts.filter((p, i) => Math.hypot(p[0] - verts[(i + 1) % verts.length][0], p[1] - verts[(i + 1) % verts.length][1]) > 0.035);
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
    if (area < 0.012) continue;
    const ease = Math.min(1, (area * 2) / around / 0.24); // small blocks have small shoulders
    const base = full * (low ? CONFIG.render.halfWallShare : 1);
    const H = base * span(R, V.heights[0], V.heights[1]);
    const lean = [(R() - 0.5) * V.lean, (R() - 0.5) * V.lean];
    const topAt = (x, z) => Math.max(base * 0.78, Math.min(base * 1.2, H + (x - cx) * lean[0] + (z - cz) * lean[1]));
    const hue = (R() - 0.5) * 0.07;
    const tone = [1 + hue, 1, 1 - hue * 0.6, 1 + (R() - 0.5) * 0.16];
    const N = foot.length;
    // A ring drawn in from the foot by its own amount at each corner.
    const draw = (by) => foot.map((p, i) => {
      const o = foot[(i + N - 1) % N];
      const q = foot[(i + 1) % N];
      const l1 = Math.hypot(p[0] - o[0], p[1] - o[1]) || 1;
      const l2 = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const m = [-(p[1] - o[1]) / l1 - (q[1] - p[1]) / l2, (p[0] - o[0]) / l1 + (q[0] - p[0]) / l2];
      const l = Math.hypot(...m) || 1;
      const d = by(p[2], o[2], i) * ease * Math.min(1.35, 2 / l);
      return [p[0] + (m[0] / l) * d, p[1] + (m[1] / l) * d];
    });
    const cut = (i) => Math.min(foot[i][3], foot[(i + N - 1) % N][3]);
    const open = (k, o) => k !== 'crack' || o !== 'crack';
    const g = Array.from({ length: N }, () => [R(), R(), R(), R()]);
    const waist = draw((k, o, i) => (open(k, o) ? 0.015 + 0.055 * g[i][0] : 0));
    const shoulder = draw((k, o, i) => (open(k, o) ? 0.04 + 0.085 * g[i][1] : (0.012 + 0.045 * g[i][1]) * cut(i)));
    const rim = draw((k, o, i) => (open(k, o) ? 0.1 + 0.19 * g[i][2] : (0.05 + 0.13 * g[i][2]) * cut(i)));
    const ys = foot.map((p, i) => {
      const t = topAt(rim[i][0], rim[i][1]);
      const free = open(p[2], foot[(i + N - 1) % N][2]);
      return [
        free ? 0 : base * 0.3,
        base * (free ? 0.3 + 0.32 * g[i][3] : 0.52),
        t - base * (free ? 0.08 + 0.26 * g[i][0] : (0.1 + 0.18 * g[i][0]) * cut(i)),
        t + (g[i][1] - 0.5) * 0.03,
      ];
    });
    const at = (ringOf, k) => ringOf.map((p, i) => [p[0], ys[i][k], p[1]]);
    const levels = [at(foot, 0), at(waist, 1), at(shoulder, 2), at(rim, 3)];
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const crack = foot[i][2] === 'crack';
        const [l0, l1, u0, u1] = [levels[k][i], levels[k][j], levels[k + 1][i], levels[k + 1][j]];
        // Down in a gap, or toward the foot, it's dark.
        const dim = crack ? (y) => 0.22 + 0.78 * Math.max(0, Math.min(1, (y / base - 0.6) / 0.42)) ** 1.2 : (y) => 0.56 + 0.44 * Math.min(1, y / (base * 0.8));
        if (R() < 0.5) {
          facet(l1, l0, u0, tone, dim);
          facet(l1, u0, u1, tone, dim);
        } else {
          facet(l1, l0, u1, tone, dim);
          facet(l0, u0, u1, tone, dim);
        }
      }
    }
    // The top: not a flat, a few uneven planes.
    const top = levels[3].slice();
    const plain = () => 1;
    const lay = (p, q, r, deep) => {
      const size = Math.abs((q[0] - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (q[2] - p[2])) / 2;
      if (size > V.plane && deep < 3) {
        const [f, k] = [span(R, 0.22, 0.45), span(R, 0.22, 0.45)];
        const m = [0, 1, 2].map((i) => p[i] * f + q[i] * k + r[i] * (1 - f - k));
        m[1] = Math.min(base * 1.24, m[1] + span(R, -0.022, 0.05) * Math.min(1, size / 0.12));
        lay(p, q, m, deep + 1);
        lay(q, r, m, deep + 1);
        lay(r, p, m, deep + 1);
      } else facet(p, q, r, tone, plain);
    };
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(rim.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
      const [p, q, r] = [top[i], top[j], top[k]];
      const up = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]) > 0;
      if (up) lay(p, q, r, 0);
      else lay(p, r, q, 0);
    }
  }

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
    const dim = (y) => 0.6 + 0.4 * Math.min(1, y / tall);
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
  // (Carried a little way in under the rock, whose feet hide where it stops.)
  const reach = [-1, 1, -plan.w, plan.w];
  plan.lab.forEach((l, i) => (img.data[i * 4 + 3] = l === OUT || (l > 0 && reach.some((d) => plan.lab[i + d] === OUT)) ? 255 : 0));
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
  t.userData.walls = 1 + CONFIG.render.halfWallShare;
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
