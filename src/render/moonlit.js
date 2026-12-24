// The dungeon's look, "Classic Cool Moonlit" (design doc: Themes): weathered,
// hand-cut slate. Everything is built from one painter, `slab`: an angular,
// chipped stone with overlapping tonal facets, broken highlights along the
// edges that face the light (up and to the left) and shadow along the rest.
//   - the floor: rough-coursed paving, one tiling texture;
//   - wall faces: coursed masonry, one tiling texture, a separate strip for
//     half-walls so their courses are whole too;
//   - wall caps: laid per level (capMap), coping stones following the real
//     wall outlines, so a pillar is one stone and a wall is a row of them;
//   - the ground the rooms are dug into, outside their walls: dark earth, tiling;
//   - moss: ragged growth along the joints, wall feet and cap edges.
// The textures carry their colour (textures.moonlit, sRGB). All drawn from
// fixed seeds, in world space. Canvas rows run with z: the canvas's top is
// north, up the screen.

import { CONFIG } from '../config.js';
import { tileAt } from '../level.js';
import { rng, canvas, toTexture } from './textures.js';

const M = CONFIG.textures.moonlit;
const LIGHT = [-0.5, -0.87]; // toward the light, on the canvas (up, a little left)

export const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
export const css = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
export const lum = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * k)));
export const span = (R, a, b) => a + (b - a) * R();
export const mod = (v, m) => ((v % m) + m) % m;

/** Trace a closed polygon with straight edges. */
export function poly(g, pts, dx = 0, dy = 0) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p[0] + dx, p[1] + dy) : g.moveTo(p[0] + dx, p[1] + dy)));
  g.closePath();
}

function area2(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a;
}

export function boxOf(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Points along a path every `step` px, each with its outward normal. */
export function walk(pts, step, closed = true) {
  const sign = closed ? Math.sign(area2(pts)) || 1 : 1;
  const out = [];
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const nx = ((b[1] - a[1]) / len) * sign;
    const ny = (-(b[0] - a[0]) / len) * sign;
    const k = Math.max(1, Math.round(len / step));
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k, nx, ny]);
  }
  return out;
}

/** A rough dressed edge from a to b: short straight breaks, in and out a little. */
function roughEdge(a, b, R, u, rough) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = -(b[1] - a[1]) / (len || 1);
  const ny = (b[0] - a[0]) / (len || 1);
  const out = [];
  let s = span(R, 0.1, 0.4) * u;
  let o = 0;
  while (s < len - 0.08 * u) {
    const f = s / len;
    // Mostly a gentle wander; now and then a flake is missing (a sharp step in).
    o = (R() - 0.5) * 2 * rough * u;
    out.push([a[0] + (b[0] - a[0]) * f + nx * o, a[1] + (b[1] - a[1]) * f + ny * o]);
    if (R() < 0.16) {
      const f2 = Math.min(0.97, (s + span(R, 0.02, 0.05) * u) / len);
      const o2 = o + rough * u * span(R, 0.8, 1.7); // (+ is into the stone: corners run clockwise)
      out.push([a[0] + (b[0] - a[0]) * f2 + nx * o2, a[1] + (b[1] - a[1]) * f2 + ny * o2]);
      s = f2 * len;
    }
    s += span(R, 0.14, 0.55) * u;
  }
  return out;
}

/** A stone's silhouette from its four (clockwise) corners: broken corners, rough edges. */
function hewn(corners, R, u, rough = M.rough) {
  const n = corners.length;
  const cut = corners.map((c, i) => {
    const p = corners[(i + n - 1) % n];
    const q = corners[(i + 1) % n];
    const lp = Math.hypot(p[0] - c[0], p[1] - c[1]);
    const lq = Math.hypot(q[0] - c[0], q[1] - c[1]);
    const big = R() < M.brokenCorners;
    const size = () => (big ? span(R, 0.1, 0.24) : span(R, 0.015, 0.075)) * u;
    const a = Math.min(size(), lp * 0.3);
    const b = Math.min(size(), lq * 0.3);
    const A = [c[0] + ((p[0] - c[0]) / lp) * a, c[1] + ((p[1] - c[1]) / lp) * a];
    const B = [c[0] + ((q[0] - c[0]) / lq) * b, c[1] + ((q[1] - c[1]) / lq) * b];
    // A big break isn't a clean chamfer: it has a kink of its own.
    const mid = big ? [[(A[0] + B[0]) / 2 + (c[0] - (A[0] + B[0]) / 2) * span(R, -0.15, 0.45), (A[1] + B[1]) / 2 + (c[1] - (A[1] + B[1]) / 2) * span(R, -0.15, 0.45)]] : [];
    return [A, ...mid, B];
  });
  const pts = [];
  for (let i = 0; i < n; i++) {
    pts.push(...cut[i]);
    pts.push(...roughEdge(cut[i][cut[i].length - 1], cut[(i + 1) % n][0], R, u, rough));
  }
  return pts;
}

/**
 * Paint one stone. `R` is the stone's own random stream (the same for every
 * wrapped copy); `u` px per tile.
 */
export function slab(g, pts, col, R, u, { relief = 1, facet = M.facet, bright = 1, cracks = 0 } = {}) {
  const lip = facet / M.facet;
  const b = boxOf(pts);
  g.save();
  poly(g, pts);
  g.clip();
  g.fillStyle = css(col);
  g.fillRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);

  // Facets: broad, flat, hard-edged planes where the stone has cleaved, lying
  // roughly along one grain, overlapping one another.
  const grain = (R() - 0.5) * 1.1;
  const cg = Math.cos(grain);
  const sg = Math.sin(grain);
  const count = Math.round(Math.max(4, Math.min(13, ((b.w * b.h) / (u * u)) * 6.5)));
  const reach = Math.min(Math.max(b.w, b.h) * 0.42, 0.75 * u);
  for (let i = 0; i < count; i++) {
    const cx = b.x + R() * b.w;
    const cy = b.y + R() * b.h;
    const rx = reach * span(R, 0.35, 1);
    const ry = rx * span(R, 0.22, 0.65);
    const n = 4 + Math.floor(R() * 4);
    const f = [];
    let a = R() * 6.28;
    for (let j = 0; j < n; j++) {
      a += (6.28 / n) * span(R, 0.6, 1.4);
      const k = span(R, 0.6, 1.1);
      const x = Math.cos(a) * rx * k;
      const y = Math.sin(a) * ry * k;
      f.push([cx + x * cg - y * sg, cy + x * sg + y * cg]);
    }
    // (Planes nearer the light side of the stone lean brighter.)
    const lean = ((cx - b.x) / b.w - 0.5) * LIGHT[0] + ((cy - b.y) / b.h - 0.5) * LIGHT[1];
    const up = R() < 0.5 + lean * 0.7;
    const t = up ? 1 + facet * bright * span(R, 0.5, 1.3) : 1 - facet * span(R, 0.5, 1.4);
    const hue = (R() - 0.5) * 0.05;
    poly(g, f);
    g.fillStyle = css([col[0] * t * (1 + hue), col[1] * t, col[2] * t * (1 - hue)], span(R, 0.4, 0.8));
    g.fill();
    // Some planes end in a small step: one thin, straight, lit or dark lip.
    if (R() < 0.32) {
      const j = Math.floor(R() * n);
      const p = f[j];
      const q = f[(j + 1) % n];
      const w = span(R, 0.008, 0.022) * u;
      poly(g, [p, q, [q[0] + w * 0.2, q[1] + w * 0.3], [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + w]]);
      g.fillStyle = css(lum(col, up ? 1 + 0.26 * lip * bright : 1 - 0.32 * lip), 0.6);
      g.fill();
    }
  }

  if (R() < cracks) crack(g, b, col, R, u);

  // The arris: broken runs of light on the edges facing it, shadow on the
  // others, every run a different length and thickness, tapering to nothing.
  const e = walk(pts, 0.035 * u);
  const n = e.length;
  const step = 0.035;
  let i = 0;
  while (i < n) {
    const len = Math.max(3, Math.round(span(R, 0.08, 0.62) / step));
    const [, , nx, ny] = e[(i + 1) % n];
    const d = nx * LIGHT[0] + ny * LIGHT[1];
    let m = 1;
    while (m < len && i + m < n && e[i + m][2] * nx + e[i + m][3] * ny > 0.72) m++;
    const lit = d > 0.15 ? R() < 0.7 : d > -0.2 ? R() < 0.16 : false;
    const dark = !lit && d < -0.05 && R() < 0.88;
    if ((lit || dark) && m > 2) {
      const T = (lit ? span(R, 0.012, 0.05) : span(R, 0.02, 0.075)) * u * relief;
      const peak = span(R, 0.15, 0.85);
      const outer = [];
      const inner = [];
      const knots = 2 + Math.floor(R() * 3);
      for (let j = 0; j <= m; j++) {
        const p = e[(i + j) % n];
        outer.push([p[0] + p[2] * 2, p[1] + p[3] * 2]);
      }
      for (let k = 0; k <= knots; k++) {
        const f = k / knots;
        const p = e[(i + Math.round(f * m)) % n];
        const t = k === 0 || k === knots ? T * span(R, 0, 0.45) : T * (1 - Math.abs(f - peak) * 0.7) * span(R, 0.6, 1.2);
        inner.push([p[0] - p[2] * t, p[1] - p[3] * t]);
      }
      poly(g, [...outer, ...inner.reverse()]);
      g.fillStyle = lit ? css(lum(col, span(R, 1.2, 1.5)), span(R, 0.55, 0.95)) : css(lum(col, span(R, 0.5, 0.68)), span(R, 0.55, 0.9));
      g.fill();
    }
    i += m + (R() < 0.45 ? Math.round(span(R, 0.02, 0.2) / step) : 0);
  }
  g.restore();
}

/** One old fracture, angular, with a sliver of light on its lower lip. */
function crack(g, b, col, R, u) {
  const across = b.w > b.h;
  let x = b.x + b.w * span(R, 0.25, 0.75);
  let y = across ? b.y : b.y + b.h * span(R, 0.25, 0.75);
  if (!across) x = b.x;
  const pts = [[x, y]];
  const n = 3 + Math.floor(R() * 3);
  const far = span(R, 0.4, 0.95) / n;
  for (let i = 0; i < n; i++) {
    x += across ? (R() - 0.5) * 0.3 * u : b.w * far;
    y += across ? b.h * far : (R() - 0.5) * 0.3 * u;
    pts.push([x, y]);
  }
  for (const [d, c, a] of [[0.014 * u, lum(col, 1.25), 0.5], [0, lum(col, 0.45), 0.8]]) {
    const w = 0.013 * u;
    const back = pts.map(([px, py], i) => [px + w * (1 - i / n) + d, py + w * 0.5 * (1 - i / n) + d]).reverse();
    poly(g, [...pts.map(([px, py]) => [px + d, py + d]), ...back]);
    g.fillStyle = css(c, a);
    g.fill();
  }
}

/** Draw `fn(ox, oy)` at every wrap of a box that crosses the canvas edges, so it tiles. */
export function wrapped(W, H, box, fn, wrapY = true) {
  for (const ox of [-W, 0, W]) {
    for (const oy of wrapY ? [-H, 0, H] : [0]) {
      if (box.x + ox > W || box.x + box.w + ox < 0 || box.y + oy > H || box.y + box.h + oy < 0) continue;
      fn(ox, oy);
    }
  }
}

/** Each stone its own tone, a little bluer or greyer. */
export function toned(base, R, tone = M.tone) {
  const k = 1 + (R() - 0.5) * 2 * tone;
  const hue = (R() - 0.5) * 0.05;
  return lum([base[0] * (1 - hue), base[1], base[2] * (1 + hue)], k);
}

/**
 * Lay rough courses over a W×H tile area that wraps: bands of quite different
 * heights, their beds wandering; tall bands are broken up into smaller stones
 * between the big ones. Returns each stone's four corners (tiles), already
 * drawn back from its neighbours by an uneven joint.
 */
function layCourses(R, W, H, { bands, wide, joint, wander, wrapY = true, split = 0.55 }) {
  const hs = [];
  let sum = 0;
  while (sum < H - bands[0] * 0.5) {
    let h = span(R, bands[0], bands[1]);
    // (No two like bands in a row.)
    if (hs.length && Math.abs(h - hs[hs.length - 1]) < (bands[1] - bands[0]) * 0.22) h = bands[0] + bands[1] - h;
    hs.push(h);
    sum += h;
  }
  const fit = H / sum;
  // Each bed: a line wandering up and down, joining up at the wrap.
  const beds = hs.map((_, i) => {
    const n = Math.max(3, Math.round(W / 1.1));
    const o = Array.from({ length: n }, () => (R() - 0.5) * 2 * (wrapY || i ? wander : 0));
    return (x) => {
      const f = (mod(x, W) / W) * n;
      const k = Math.floor(f);
      return o[k % n] + (o[(k + 1) % n] - o[k % n]) * (f - k);
    };
  });
  const flat = () => 0;
  const gap = () => span(R, joint[0], joint[1]) / 2;
  const stones = [];
  // A stone between two leaning joints and two beds.
  const put = (xa, xb, top, bot) => {
    const c = [
      [xa.t, top(xa.t)],
      [xb.t, top(xb.t)],
      [xb.b, bot(xb.b)],
      [xa.b, bot(xa.b)],
    ];
    const s = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    stones.push(c.map(([x, y], i) => [x + s[i][0] * gap(), y + s[i][1] * gap()]));
  };
  let y = 0;
  let above = [];
  for (let r = 0; r < hs.length; r++) {
    const h = hs[r] * fit;
    const y0 = y;
    const y1 = y + h;
    const top = (x) => y0 + beds[r](x);
    const next = wrapY || r + 1 < hs.length ? beds[(r + 1) % hs.length] : flat;
    const bot = (x) => y1 + next(x);
    const ws = [];
    let left = W;
    while (left > 1e-6) {
      let w = span(R, wide[0], wide[1]) * (h > (bands[0] + bands[1]) / 2 ? 1.1 : 0.95);
      if (left - w < wide[0] * 0.7) w = left;
      ws.push(w);
      left -= w;
    }
    // Start the row where its joints clear the row above's best.
    let x0 = 0;
    let bestGap = -1;
    for (let t = 0; t < 14; t++) {
      const off = R() * W;
      let x = off;
      let least = Infinity;
      for (const w of ws) {
        for (const j of above) least = Math.min(least, Math.abs(mod(x - j + W / 2, W) - W / 2));
        x += w;
      }
      if (least > bestGap) { bestGap = least; x0 = off; }
    }
    const lean = () => (R() - 0.5) * 0.14 * Math.min(1, h);
    const joints = ws.map((w, i) => {
      const x = x0 + ws.slice(0, i).reduce((a, v) => a + v, 0);
      const l = lean();
      return { t: x + l, b: x - l };
    });
    joints.push({ t: joints[0].t + W, b: joints[0].b + W });
    above = joints.map((j) => j.b);
    for (let i = 0; i < ws.length; i++) {
      const a = joints[i];
      const b = joints[i + 1];
      if (h > M.splitFrom * (bands[0] + bands[1]) && R() < split) {
        // Two or three smaller stones fill this stretch, one course over another.
        const f = span(R, 0.36, 0.64);
        const l0 = (R() - 0.5) * 0.08;
        const mid = (x) => top(x) + (bot(x) - top(x)) * f + l0 * Math.sin(x * 3);
        const at = (j, k) => j.t + (j.b - j.t) * k;
        const rows = [
          [{ t: a.t, b: at(a, f) }, { t: b.t, b: at(b, f) }, top, mid],
          [{ t: at(a, f), b: a.b }, { t: at(b, f), b: b.b }, mid, bot],
        ];
        const one = R() < 0.5 ? 0 : 1;
        rows.forEach(([p, q, tp, bt], k) => {
          if (k === one && q.t - p.t > wide[0] * 1.1) {
            const m = p.t + (q.t - p.t) * span(R, 0.35, 0.65);
            const l = lean() * 0.6;
            put(p, { t: m + l, b: m - l }, tp, bt);
            put({ t: m + l, b: m - l }, q, tp, bt);
          } else put(p, q, tp, bt);
        });
      } else put(a, b, top, bot);
    }
    y = y1;
  }
  return stones;
}

/**
 * Lay flagstones over a square of `tiles` that wraps: rectangles of mixed
 * sizes and proportions, as many upright as lying, interlocked so no joint
 * runs far in either direction (rows of them read as a wall's bricks). They
 * lie on a grid whose points are all knocked a little out of place; stones
 * share those points, so neighbours still fit. Returns each stone's outline
 * (tiles, clockwise), drawn back from its neighbours by an uneven joint.
 */
function layFlags(R, tiles, { cells, sizes, wander, joint }) {
  const n = cells;
  const at = (c, r) => mod(r, n) * n + mod(c, n);
  // The best of several goes: the one whose longest straight joints are shortest.
  let best = null;
  for (let go = 0; go < 24; go++) {
    const own = new Int32Array(n * n).fill(-1);
    const flags = [];
    const fits = (c, r, w, h) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (own[at(c + x, r + y)] >= 0) return false;
      return true;
    };
    const put = (c, r, w, h) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) own[at(c + x, r + y)] = flags.length;
      flags.push([c, r, w, h]);
    };
    const total = sizes.reduce((a, s) => a + s[2], 0);
    const pick = () => {
      let t = R() * total;
      for (const [w, h, p] of sizes) if ((t -= p) <= 0) return R() < 0.5 ? [w, h] : [h, w];
      return [1, 1];
    };
    for (let i = 0; i < n * n * 3; i++) {
      const [w, h] = pick();
      const c = Math.floor(R() * n);
      const r = Math.floor(R() * n);
      if (fits(c, r, w, h)) put(c, r, w, h);
    }
    // What's left is filled with whatever fits, biggest first.
    for (let i = 0; i < n * n; i++) {
      const c = i % n;
      const r = Math.floor(i / n);
      if (own[i] >= 0) continue;
      const flip = R() < 0.5;
      for (const [w, h] of [[2, 2], flip ? [2, 1] : [1, 2], flip ? [1, 2] : [2, 1], [1, 1]]) if (fits(c, r, w, h)) { put(c, r, w, h); break; }
    }
    // Lengths of unbroken joint, squared: long runs cost most. Tiny stones cost too.
    let cost = flags.filter(([, , w, h]) => w * h === 1).length * 6;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      for (let i = 0; i < n; i++) {
        let run = 0;
        for (let j = 0; j < n * 2; j++) {
          const [c, r] = dx ? [j, i] : [i, j];
          if (own[at(c, r)] !== own[at(c - dy, r - dx)]) run++;
          else { cost += run ** 2; run = 0; }
        }
        cost += run ** 2;
      }
    }
    if (!best || cost < best.cost) best = { cost, flags };
  }
  const u = tiles / n;
  const knock = Array.from({ length: n * n }, () => [(R() - 0.5) * 2 * wander, (R() - 0.5) * 2 * wander]);
  const point = (c, r) => {
    const k = knock[at(c, r)];
    return [c * u + k[0], r * u + k[1]];
  };
  return best.flags.map(([c, r, w, h]) => {
    const ring = [];
    for (let x = 0; x < w; x++) ring.push(point(c + x, r));
    for (let y = 0; y < h; y++) ring.push(point(c + w, r + y));
    for (let x = w; x > 0; x--) ring.push(point(c + x, r + h));
    for (let y = h; y > 0; y--) ring.push(point(c, r + y));
    // Each point drawn in, square to both its edges.
    return ring.map((p, i) => {
      const a = ring[(i + ring.length - 1) % ring.length];
      const b = ring[(i + 1) % ring.length];
      const d1 = [-(p[1] - a[1]), p[0] - a[0]];
      const d2 = [-(b[1] - p[1]), b[0] - p[0]];
      const l1 = Math.hypot(...d1) || 1;
      const l2 = Math.hypot(...d2) || 1;
      const m = [d1[0] / l1 + d2[0] / l2, d1[1] / l1 + d2[1] / l2];
      const k = (span(R, joint[0], joint[1]) / 2) * (2 / Math.max(0.5, m[0] ** 2 + m[1] ** 2));
      return [p[0] + m[0] * k, p[1] + m[1] * k];
    });
  });
}

// --- Moss -----------------------------------------------------------------

/**
 * Flat growth hugging a line: `line` is [x, y, nx, ny] points; it spreads
 * `out` px along the normal and `into` px against it, raggedly, thinning to
 * nothing at both ends, with thin spurs creeping off it.
 */
function creep(g, line, R, u, out, into, spurs = true) {
  const n = line.length;
  if (n < 4) return;
  const ragged = (w, k) => {
    // Knots every few points, joined straight: torn, not scalloped.
    const o = [];
    let at = 0;
    while (at < n - 1) {
      const f = at / (n - 1);
      const env = Math.min(1, Math.min(f, 1 - f) * 5) ** 0.7;
      o.push([at, w * k * env * span(R, 0.25, 1.15)]);
      at += 1 + Math.floor(R() * 4);
    }
    o.push([n - 1, 0]);
    return o;
  };
  const patch = (from, to, k, color, alpha) => {
    const A = ragged(out, k).filter(([i]) => i >= from && i <= to);
    const B = ragged(into, k).filter(([i]) => i >= from && i <= to);
    if (A.length < 2 || B.length < 2) return;
    poly(g, [...A.map(([i, w]) => [line[i][0] + line[i][2] * w, line[i][1] + line[i][3] * w]), ...B.reverse().map(([i, w]) => [line[i][0] - line[i][2] * w, line[i][1] - line[i][3] * w])]);
    g.fillStyle = css(color, alpha);
    g.fill();
  };
  patch(0, n - 1, 1, rgb(M.mossShadow), 0.95);
  // Spurs: thin forked slivers off either side.
  for (let i = 3; spurs && i < n - 3; i += 4 + Math.floor(R() * 10)) {
    const p = line[i];
    const side = R() < 0.4 ? 1 : -1;
    const L = span(R, 0.03, 0.1) * u;
    const w = span(R, 0.02, 0.05) * u;
    const tx = -p[3];
    const ty = p[2];
    const sk = (R() - 0.5) * 1.8;
    const tip = [p[0] + (p[2] * side + tx * sk) * L, p[1] + (p[3] * side + ty * sk) * L];
    poly(g, [[p[0] - tx * w, p[1] - ty * w], [(p[0] + tip[0]) / 2 - tx * w * 0.9, (p[1] + tip[1]) / 2 - ty * w * 0.2], tip, [p[0] + tx * w, p[1] + ty * w]]);
    g.fillStyle = css(rgb(M.mossShadow), 0.9);
    g.fill();
  }
  // The living top: broken stretches of the lighter tones.
  let at = Math.floor(R() * 3);
  while (at < n - 4) {
    const to = Math.min(n - 1, at + 5 + Math.floor(R() * 14));
    patch(at, to, 0.66, rgb(M.moss), 0.95);
    if (R() < 0.45) patch(at + 1, Math.min(to, at + 5), 0.32, rgb(M.mossLight), 0.7);
    at = to + Math.floor(R() * 5);
  }
}

/**
 * A finer growth along a line: a thread hugging it, with slender twigs that
 * fork as they creep away over the stone (and a little into the joint).
 */
function sprig(g, line, R, u, out, into) {
  const n = line.length;
  if (n < 4) return;
  creep(g, line, R, u, out * 0.5, into * 0.45, false);
  const twig = (x, y, a, len, w, depth) => {
    // Two or three straight, narrowing pieces, bending a little at each.
    const k = 2 + Math.floor(R() * 2);
    for (let i = 0; i < k; i++) {
      const x2 = x + Math.cos(a) * (len / k);
      const y2 = y + Math.sin(a) * (len / k);
      const w2 = w * 0.62;
      const px = -Math.sin(a);
      const py = Math.cos(a);
      poly(g, [[x + px * w, y + py * w], [x2 + px * w2, y2 + py * w2], [x2 - px * w2, y2 - py * w2], [x - px * w, y - py * w]]);
      g.fillStyle = css(rgb(R() < 0.45 ? M.moss : M.mossShadow), 0.92);
      g.fill();
      if (depth && R() < 0.75) twig(x2, y2, a + (R() < 0.5 ? -1 : 1) * span(R, 0.5, 1.1), len * span(R, 0.35, 0.6), w2, depth - 1);
      x = x2;
      y = y2;
      w = w2;
      a += (R() - 0.5) * 0.7;
    }
  };
  for (let i = 1 + Math.floor(R() * 3); i < n - 1; i += 2 + Math.floor(R() * 5)) {
    const [x, y, nx, ny] = line[i];
    const side = out > into ? 1 : R() < 0.25 ? 1 : -1;
    // Leaning along the line, so it hugs rather than sticks straight out.
    const a = Math.atan2(ny * side, nx * side) + (R() < 0.5 ? -1 : 1) * span(R, 0.35, 1.15);
    twig(x, y, a, span(R, 0.07, 0.2) * u, span(R, 0.009, 0.018) * u, 1);
  }
}

/** Moss on paving: from a joint, along the edges of the stones that meet there. */
function jointMoss(g, stones, R, u, W, H, count) {
  const lines = stones.map((s) => walk(s.pts, 0.04 * u));
  for (let i = 0; i < count; i++) {
    const s = Math.floor(R() * stones.length);
    const line = lines[s];
    const k = Math.floor(R() * line.length);
    const [px, py] = line[k];
    const grow = R() < M.fineMoss ? sprig : creep;
    lines.forEach((l, j) => {
      // Every stone touching this spot (its nearest edge point, across the wrap).
      let best = -1;
      let near = 0.14 * u;
      l.forEach((p, q) => {
        const d = Math.hypot(mod(p[0] - px + W / 2, W) - W / 2, mod(p[1] - py + H / 2, H) - H / 2);
        if (d < near) { near = d; best = q; }
      });
      if (best < 0) return;
      const back = Math.round(span(R, 0.1, 0.8) / 0.04);
      const on = Math.round(span(R, 0.1, 0.9) / 0.04);
      const run = [];
      for (let q = -back; q <= on; q++) run.push(l[mod(best + q, l.length)]);
      const b = boxOf(run);
      const m = 0.25 * u;
      const seed = Math.floor(R() * 1e6) + 1;
      const w = span(R, 0.03, 0.08) * u;
      const into = span(R, 0.05, 0.15) * u;
      wrapped(W, H, { x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 }, (ox, oy) => grow(g, run.map(([x, y, nx, ny]) => [x + ox, y + oy, nx, ny]), rng(seed), u, w, into));
    });
  }
}

// --- The tiling textures ----------------------------------------------------

/** Paving: dark bedding, the stones, then moss along some joints. */
function paving(seed, px, tiles, base, bed, laid, { moss = 0, relief = 1, cracks = 0, tone, facet } = {}) {
  const u = px / tiles;
  const [c, g] = canvas(px, px);
  const R = rng(seed);
  g.fillStyle = css(rgb(bed));
  g.fillRect(0, 0, px, px);
  const stones = (laid.cells ? layFlags(R, tiles, laid) : layCourses(R, tiles, tiles, laid)).map((corners) => {
    const pts = hewn(corners.map(([x, y]) => [x * u, y * u]), R, u);
    return { pts, col: toned(rgb(base), R, tone), seed: Math.floor(R() * 1e6) + 1 };
  });
  for (const s of stones) {
    wrapped(px, px, boxOf(s.pts), (ox, oy) => {
      const at = s.pts.map(([x, y]) => [x + ox, y + oy]);
      // (Its shadow in the joint below it.)
      poly(g, at, 0.012 * u, 0.022 * u);
      g.fillStyle = css(lum(rgb(bed), 0.55), 0.8);
      g.fill();
      slab(g, at, s.col, rng(s.seed), u, { relief, cracks, facet });
    });
  }
  jointMoss(g, stones, R, u, px, px, moss);
  return c;
}

/** The floor: slate flagstones. */
export const floorCanvas = () =>
  paving(131, M.floorPx, M.floorTiles, M.floor, M.mortar, { cells: M.floorCells, sizes: M.floorSizes, joint: M.floorJoint, wander: 0.075 }, { moss: M.floorMoss, cracks: 0.07, facet: M.floorFacet, tone: M.floorTone, relief: M.floorRelief });

/** An irregular flat-sided shape about (cx, cy). */
export function shard(R, cx, cy, rx, ry, turn, n = 4 + Math.floor(R() * 4)) {
  const c = Math.cos(turn);
  const t = Math.sin(turn);
  let a = R() * 6.28;
  return Array.from({ length: n }, () => {
    a += (6.28 / n) * span(R, 0.6, 1.4);
    const k = span(R, 0.6, 1.1);
    const x = Math.cos(a) * rx * k;
    const y = Math.sin(a) * ry * k;
    return [cx + x * c - y * t, cy + x * t + y * c];
  });
}

/**
 * The ground outside the walls: packed earth, dark and quiet (it mustn't draw
 * the eye from the room), in broad soft-toned planes, with crumbs of soil and
 * a few angular stones half buried in it.
 */
export function earthCanvas(S = M) {
  const W = S.earthPx;
  const u = W / S.earthTiles;
  const [c, g] = canvas(W, W);
  const R = rng(263);
  const base = rgb(S.earth);
  g.fillStyle = css(base);
  g.fillRect(0, 0, W, W);
  const drop = (pts, color, alpha) => wrapped(W, W, boxOf(pts), (ox, oy) => {
    poly(g, pts, ox, oy);
    g.fillStyle = css(color, alpha);
    g.fill();
  });
  // Broad planes first, then smaller clods over them.
  for (const [n, lo, hi, k] of [[260, 0.5, 1.5, 0.1], [700, 0.12, 0.45, 0.13]]) {
    for (let i = 0; i < n; i++) {
      const s = span(R, lo, hi) * u;
      drop(shard(R, R() * W, R() * W, s, s * span(R, 0.3, 0.65), (R() - 0.5) * 0.9), lum(base, 1 + (R() - 0.5) * 2 * k), span(R, 0.3, 0.6));
    }
  }
  // Clods with a lit lip: short broken strokes, sparse.
  for (let i = 0; i < 130; i++) {
    const x = R() * W;
    const y = R() * W;
    const l = span(R, 0.05, 0.16) * u;
    const h = span(R, 0.015, 0.035) * u;
    const up = R() < 0.5;
    drop([[x - l, y + h * R()], [x - l * 0.2, y - h], [x + l, y], [x + l * 0.3, y + h * 0.7]], lum(base, up ? 1.35 : 0.62), 0.6);
  }
  for (let i = 0; i < S.earthStones; i++) {
    const big = i < S.earthStones * 0.35;
    const s = (big ? span(R, 0.16, 0.3) : span(R, 0.05, 0.12)) * u;
    const x = R() * W;
    const y = R() * W;
    const pts = shard(R, x, y, s, s * 0.6, (R() - 0.5) * 0.5, 6);
    const col = toned(rgb(S.earthStone), R, M.tone);
    const seed = Math.floor(R() * 1e6) + 1;
    drop(pts.map(([px, py]) => [px + (px - x) * 0.18, py + (py - y) * 0.18 + s * 0.1]), lum(base, 0.5), 0.7); // the soil it sits in
    wrapped(W, W, boxOf(pts), (ox, oy) => slab(g, pts.map(([px, py]) => [px + ox, py + oy]), col, rng(seed), u, { relief: Math.min(0.9, (s / u) * 3) }));
    // Soil lapped up over its lower side.
    drop(shard(R, x + (R() - 0.5) * s, y + s * 0.55, s * 0.9, s * 0.22, 0, 6), base, 0.85);
  }
  return c;
}

/**
 * Wall faces: courses of uneven height, now and then a stone as tall as the
 * wall. Two strips: the lower two thirds is a full wall's face, the upper
 * third a half-wall's, so its stones are whole too (see faceTexture).
 */
export function faceCanvas() {
  const u = M.sidePxPerTile;
  const W = M.sideTiles * u;
  const h = Math.round(CONFIG.render.wallHeight * u);
  const half = Math.round(h * CONFIG.render.halfWallShare);
  const [c, g] = canvas(W, h + half);
  const strip = (seed, y0, H, bands) => {
    const R = rng(seed);
    const [sc, sg] = canvas(W, H);
    sg.fillStyle = css(rgb(M.faceMortar));
    sg.fillRect(0, 0, W, H);
    // Courses set by hand (a wall is only two high), each stretch splitting them differently.
    const T = H / u;
    const put = (x0, x1, t0, t1, l0, l1) => {
      const j = () => span(R, M.faceJoint[0], M.faceJoint[1]) / 2;
      const corners = [[x0 + l0 + j(), t0 + j()], [x1 + l1 - j(), t0 + j()], [x1 - l1 - j(), t1 - j()], [x0 - l0 + j(), t1 - j()]];
      const pts = hewn(corners.map(([x, y]) => [x * u, y * u]), R, u, M.rough * 0.45);
      const col = toned(rgb(M.wallFront), R);
      const s = Math.floor(R() * 1e6) + 1;
      wrapped(W, H, boxOf(pts), (ox) => slab(sg, pts.map(([x, y]) => [x + ox, y]), col, rng(s), u, { relief: 0.5 }), false);
    };
    let x = 0;
    let lean = 0;
    let bed = 0.5;
    while (x < M.sideTiles - 1e-6) {
      let w = span(R, 0.5, 1.5);
      if (M.sideTiles - x - w < 0.5) w = M.sideTiles - x;
      const end = x + w >= M.sideTiles - 1e-6;
      const l1 = end ? 0 : (R() - 0.5) * 0.05;
      if (bands === 1 || (w < 0.75 && R() < 0.6)) {
        // One stone the whole height (or a run of them, on a half-wall).
        const n = Math.max(1, Math.round(w / span(R, 0.4, 0.85)));
        let a = x;
        let la = lean;
        for (let i = 0; i < n; i++) {
          const b = i === n - 1 ? x + w : x + (w * (i + 1 + (R() - 0.5) * 0.4)) / n;
          const lb = i === n - 1 ? l1 : (R() - 0.5) * 0.04;
          put(a, b, 0, T, la, lb);
          a = b;
          la = lb;
        }
      } else {
        bed = Math.max(0.36, Math.min(0.64, bed + (R() < 0.5 ? -1 : 1) * span(R, 0.06, 0.18)));
        for (const [t0, t1, top] of [[0, T * bed, true], [T * bed, T, false]]) {
          const n = w > 0.7 ? 1 + Math.floor(R() * 2.2) : 1;
          let a = x;
          let la = top ? lean : 0;
          for (let i = 0; i < n; i++) {
            const b = i === n - 1 ? x + w : x + (w * (i + 1 + (R() - 0.5) * 0.5 + (top ? 0.12 : -0.12))) / n;
            const lb = i === n - 1 ? 0 : (R() - 0.5) * 0.04;
            put(a, b, t0, t1, i ? la : 0, lb);
            a = b;
            la = lb;
          }
        }
      }
      lean = l1;
      x += w;
    }
    // The foot of the wall sits in shadow.
    const foot = sg.createLinearGradient(0, H - 0.34 * u, 0, H);
    foot.addColorStop(0, 'rgba(12,16,26,0)');
    foot.addColorStop(0.7, 'rgba(10,13,21,0.42)');
    foot.addColorStop(1, 'rgba(8,10,16,0.72)');
    sg.fillStyle = foot;
    sg.fillRect(0, 0, W, H);
    // Moss along the foot, in flat runs, climbing raggedly.
    for (let i = 0; i < M.faceMoss; i++) {
      const at = R() * W;
      const n = Math.round(span(R, 0.35, 1.3) / 0.04);
      const s = Math.floor(R() * 1e6) + 1;
      const up = span(R, 0.025, 0.065) * u;
      const run = Array.from({ length: n }, (_, k) => [at + k * 0.04 * u, H, 0, -1]);
      wrapped(W, H, { x: at, y: 0, w: n * 0.04 * u, h: H }, (ox) => creep(sg, run.map(([px, py, nx, ny]) => [px + ox, py, nx, ny]), rng(s), u, up, 1, false), false);
    }
    g.drawImage(sc, 0, y0);
  };
  strip(311, half, h, 2);
  strip(331, 0, half, 1);
  return c;
}

export const cached = (make) => {
  let t = null;
  return () => (t ??= make());
};
export const flat = (c, tiles) => {
  const t = toTexture(c, { color: true });
  t.flipY = false; // the canvas's top is north, up the screen
  t.userData.tiles = tiles;
  return t;
};
const earthOnce = cached(earthCanvas);
export const floorTexture = cached(() => flat(floorCanvas(), M.floorTiles));
export const earthTexture = cached(() => flat(earthOnce(), M.earthTiles));
export const faceTexture = cached(() => {
  const t = toTexture(faceCanvas(), { color: true });
  t.userData.tiles = M.sideTiles;
  t.userData.walls = 1 + CONFIG.render.halfWallShare; // wall heights the texture holds: half-walls start at one
  return t;
});

// --- Coping: the wall caps, laid per level ------------------------------------

const COPE = 1; // tiles: how deep the coping runs back from a wall's edge

/** A closed wall outline (tiles) by distance along it; the wall is on its +normal side. */
export function outlineOf(pts) {
  const n = pts.length;
  const at = [0];
  for (let i = 0; i < n; i++) at.push(at[i] + Math.hypot(pts[(i + 1) % n].x - pts[i].x, pts[(i + 1) % n].z - pts[i].z));
  const S = at[n];
  const seg = (s) => {
    s = mod(s, S);
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (at[m] <= s) lo = m;
      else hi = m - 1;
    }
    return lo;
  };
  const point = (s) => {
    const i = seg(s);
    const f = (mod(s, S) - at[i]) / (at[i + 1] - at[i] || 1);
    const a = pts[i];
    const b = pts[(i + 1) % n];
    return [a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f];
  };
  const normal = (s) => {
    const a = point(s - 0.04);
    const b = point(s + 0.04);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  return { pts, at, S, n, point, normal };
}

/**
 * Where the coping's joints fall along an outline. A corner tighter than the
 * coping is deep gets one stone all round it (joints there would meet inside
 * the wall): a square quoin, the rounded end of a wall, or, when that's all
 * there is, a whole pillar (no joints at all). `Y` is the masonry's style:
 * textures.moonlit, or another theme's changes to it (as textures.palace.cope).
 */
function copeJoints(o, R, Y) {
  const { pts, at, S, n } = o;
  const bans = [];
  const nooks = []; // sharp room corners: no joint right at them
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n];
    const q = pts[i];
    const r = pts[(i + 1) % n];
    const ax = q.x - p.x, az = q.z - p.z, bx = r.x - q.x, bz = r.z - q.z;
    const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
    if (Math.abs(turn) < 0.02) continue;
    const radius = Math.min(Math.hypot(ax, az), Math.hypot(bx, bz)) / Math.abs(turn);
    const rad = Math.abs(turn) > 0.6 ? 0 : radius;
    if (turn > 0 && rad < COPE * 0.95) bans.push([at[i] - (COPE - rad), at[i] + (COPE - rad)]);
    if (turn < 0 && rad < 0.3) nooks.push(at[i]);
  }
  const lay = (from, to) => {
    // Joints between two fixed ones: stones of clearly different lengths.
    const L = to - from;
    const out = [];
    const k = Math.max(1, Math.round(L / span(R, Y.copeStones[0], Y.copeStones[1])));
    const ws = Array.from({ length: k }, () => span(R, 1 - Y.copeVary, 1 + Y.copeVary));
    const sum = ws.reduce((a, v) => a + v, 0);
    let s = from;
    for (let i = 0; i < k - 1; i++) out.push((s += (ws[i] / sum) * L));
    return out;
  };
  let joints = [];
  if (!bans.length) {
    const from = R() * S;
    joints = [from, ...lay(from, from + S)];
  } else {
    // Merge the bans round the loop.
    const flatBans = bans.flatMap(([a, b]) => [[a, b], [a + S, b + S]]).sort((p, q) => p[0] - q[0]);
    const merged = [];
    for (const b of flatBans) {
      const last = merged[merged.length - 1];
      if (last && b[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], b[1]);
      else merged.push([...b]);
    }
    for (let i = 0; i + 1 < merged.length; i++) {
      const a = merged[i][1];
      const b = merged[i + 1][0];
      if (a < 0 || a >= S) { if (!(a < 0 && a + S > merged[merged.length - 1][1])) continue; }
      if (b - a < 0.55) joints.push((a + b) / 2);
      else joints.push(a, ...lay(a, b), b);
    }
  }
  joints = joints.map((s) => mod(s, S)).sort((a, b) => a - b);
  joints = joints.filter((s, i) => (i === 0 || s - joints[i - 1] > 0.05) && !nooks.some((k) => Math.abs(mod(s - k + S / 2, S) - S / 2) < 0.4));
  return joints;
}

function inside(pts, x, y) {
  let on = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
  }
  return on;
}

/** Each cell's squared distance (in cells) to the nearest one where `is` holds. */
function distances(w, h, is) {
  const big = 1e9;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = is(i) ? 0 : big;
  const n = Math.max(w, h);
  const f = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  // The lower envelope of parabolas, a column then a row at a time.
  const line = (at, step, len) => {
    for (let q = 0; q < len; q++) f[q] = d[at + q * step];
    let k = 0;
    v[0] = 0;
    z[0] = -big;
    z[1] = big;
    for (let q = 1; q < len; q++) {
      let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (k > 0 && s <= z[k]) {
        k--;
        s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = big;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      d[at + q * step] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let c = 0; c < w; c++) line(c, w, h);
  for (let r = 0; r < h; r++) line(r * w, 1, w);
  return d;
}

/**
 * Where a precise mason would cut the caps (a style with `square`): joints
 * square to the wall's edge and right across it, in even lengths along each
 * straight and round each bend, mirrored where the wall is. Near a junction
 * nothing crosses squarely, so it stays one whole stone. `ends(x, z)` says
 * what a point is: 0 wall, else what the wall ends at. Returns
 * [x0, z0, x1, z1] lines.
 */
function squareJoints(polys, ends, Y) {
  const tries = [[], [], []]; // [x, z, normal x, normal z], the ones that matter most first
  for (const p of polys) {
    const o = outlineOf(p);
    const n = o.n;
    const bend = p.map((q, i) => {
      const a = p[(i + n - 1) % n];
      const b = p[(i + 1) % n];
      return Math.atan2((q.x - a.x) * (b.z - q.z) - (q.z - a.z) * (b.x - q.x), (q.x - a.x) * (b.x - q.x) + (q.z - a.z) * (b.z - q.z));
    });
    // The outline as runs: straights, and bends made of short chords.
    const start = Math.max(0, bend.findIndex((t) => Math.abs(t) > 0.02));
    const runs = [];
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n;
      const len = o.at[i + 1] - o.at[i];
      const [t0, t1] = [bend[i], bend[(i + 1) % n]];
      const arc = len < 0.45 && Math.abs(t0) > 0.02 && Math.abs(t1) > 0.02 && Math.max(Math.abs(t0), Math.abs(t1)) < 0.7 ? Math.sign(t0 + t1) : 0;
      const last = runs[runs.length - 1];
      if (last && last.arc === arc && (arc || Math.abs(t0) <= 0.02)) { last.len += len; last.turn += t1; }
      else runs.push({ arc, from: o.at[i], len, turn: arc ? t0 / 2 + t1 : 0 });
    }
    const at = (list, s) => {
      // (Nearly along the grid is along it: a joint a few degrees out looks like a slip.)
      let [nx, nz] = o.normal(s);
      if (Math.abs(nx) < 0.17) [nx, nz] = [0, Math.sign(nz)];
      else if (Math.abs(nz) < 0.17) [nx, nz] = [Math.sign(nx), 0];
      list.push([...o.point(s), nx, nz]);
    };
    for (const r of runs) {
      if (r.arc > 0) continue; // (the round end of a wall, or a pillar: whole)
      if (!r.arc) {
        if (r.len < 0.6) continue;
        const k = r.len < 1.7 ? 0 : Math.max(1, Math.round(r.len / Y.square));
        if (!k) at(tries[0], r.from + r.len / 2);
        // (A hair in from its ends, so the normal is the straight's own.)
        for (let i = 0; k && i <= k; i++) at(tries[i % k ? 1 : 0], r.from + 0.06 + ((r.len - 0.12) * i) / k);
      } else {
        const out = r.len + Math.abs(r.turn) * COPE; // along its outer edge
        const k = Math.max(1, Math.round((r.len + out) / 2 / Y.square));
        for (let i = 0; i <= k; i++) at(tries[i % k ? 1 : 2], r.from + (r.len * i) / k);
      }
    }
  }
  const cast = (x, z, nx, nz) => {
    for (let d = 0.1; d < 12; d += 0.02) if (ends(x + nx * d, z + nz * d)) return d;
    return Infinity;
  };
  // The nearest two lines come: at a crossing or, failing that, at an end of one.
  const off = (x, z, q) => {
    const [dx, dz] = [q[2] - q[0], q[3] - q[1]];
    const t = Math.max(0, Math.min(1, ((x - q[0]) * dx + (z - q[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - q[0] - dx * t, z - q[1] - dz * t);
  };
  const side = (q, x, z) => Math.sign((q[2] - q[0]) * (z - q[1]) - (q[3] - q[1]) * (x - q[0]));
  const apart = (a, b) => {
    if (side(a, b[0], b[1]) !== side(a, b[2], b[3]) && side(b, a[0], a[1]) !== side(b, a[2], a[3])) return 0;
    return Math.min(off(a[0], a[1], b), off(a[2], a[3], b), off(b[0], b[1], a), off(b[2], b[3], a));
  };
  const lines = [];
  for (const list of tries) {
    // Through the thinnest walls first, so a thick mass is cut the short way.
    const all = list.map((q) => [...q, cast(...q)]).sort((a, b) => Math.round((a[4] - b[4]) * 4));
    for (const [x, z, nx, nz, d] of all) {
      if (d < 0.4 || d === Infinity) continue;
      // Square on the far side too: leaning either way must not find a shorter way across.
      const lean = (a) => cast(x, z, nx * Math.cos(a) - nz * Math.sin(a), nx * Math.sin(a) + nz * Math.cos(a));
      if (Math.min(lean(0.26), lean(-0.26)) < d - 0.05) continue;
      const line = [x - nx * 0.04, z - nz * 0.04, x + nx * d, z + nz * d];
      const clear = lines.every((q) => apart(line, q) > Y.square * 0.45 && Math.hypot(line[0] + line[2] - q[0] - q[2], line[1] + line[3] - q[1] - q[3]) / 2 > Y.square * 0.6);
      if (clear) lines.push(line);
    }
  }
  return lines;
}

const K = 16; // cells per tile on the map the coping is fitted on
const MARGIN = 1; // tiles of it round the level

/**
 * The coping for a set of outlines. Stones are laid along the edges, then
 * fitted: together they cover every wall top in the level, meeting along
 * shared joints, so nothing shows between them. Returns
 * each stone's outline: [x, z, on] points, `on` where it's the wall's edge.
 */
export function layCoping(polys, width, height, R, isWall, Y = M) {
  const mw = (width + MARGIN * 2) * K;
  const mh = (height + MARGIN * 2) * K;
  const [, mg] = canvas(mw, mh);
  mg.fillStyle = '#fff';
  mg.beginPath();
  for (const p of polys) {
    p.forEach((q, i) => (i ? mg.lineTo((q.x + MARGIN) * K, (q.z + MARGIN) * K) : mg.moveTo((q.x + MARGIN) * K, (q.z + MARGIN) * K)));
    mg.closePath();
  }
  mg.fill('evenodd');
  const px = mg.getImageData(0, 0, mw, mh).data;
  const open = (x, z) => {
    const c = Math.floor((x + MARGIN) * K);
    const r = Math.floor((z + MARGIN) * K);
    return c >= 0 && r >= 0 && c < mw && r < mh && px[(r * mw + c) * 4 + 3] > 127;
  };
  /** How thick the wall is at s, if it's thin; else Infinity. */
  const thick = (o, s) => {
    const [x, z] = o.point(s);
    const [nx, nz] = o.normal(s);
    for (let d = 0.2; d < 1.75; d += 0.04) if (open(x + nx * d, z + nz * d)) return d;
    return Infinity;
  };
  const stones = [];
  // Where thin walls meet or turn, one stone takes the whole junction, a
  // little way into each arm, so the arms' slabs butt up to it squarely.
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      if (!isWall(c, r)) continue;
      const n = isWall(c, r - 1), e = isWall(c + 1, r), w = isWall(c - 1, r), d = isWall(c, r + 1);
      if (!((n || d) && (e || w))) continue;
      const block = (dc, dr) => isWall(c + dc, r) && isWall(c, r + dr) && isWall(c + dc, r + dr);
      if (block(1, 1) || block(1, -1) || block(-1, 1) || block(-1, -1)) continue; // (part of a thicker mass)
      const a = () => span(R, Y.copeArms[0], Y.copeArms[1]);
      const x0 = c - (w ? a() : 0.02), x1 = c + 1 + (e ? a() : 0.02), z0 = r - (n ? a() : 0.02), z1 = r + 1 + (d ? a() : 0.02);
      stones.push({ edge: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], back: [], rank: -1 });
    }
  }
  for (const p of polys) {
    const o = outlineOf(p);
    const joints = copeJoints(o, R, Y);
    if (joints.length < 2) {
      // (One stone, or a ring with a single joint: a whole pillar's cap.)
      stones.push({ edge: p.map((q) => [q.x, q.z]), back: [], rank: 0 });
      continue;
    }
    // The depth at each joint, shared by the stones either side of it.
    const deep = joints.map((s) => {
      const t = thick(o, s);
      return t === Infinity ? COPE * span(R, 0.86, 1.1) : t;
    });
    joints.forEach((s0, i) => {
      const s1 = joints[(i + 1) % joints.length] + (i === joints.length - 1 ? o.S : 0);
      const edge = [o.point(s0)];
      for (let k = 0; k < o.n * 2; k++) {
        const s = o.at[k % o.n] + (k >= o.n ? o.S : 0);
        if (s > s0 + 0.02 && s < s1 - 0.02) edge.push(o.point(s));
      }
      edge.push(o.point(s1));
      const n0 = o.normal(s0 + 0.05);
      const n1 = o.normal(s1 - 0.05);
      const a = edge[0];
      const b = edge[edge.length - 1];
      const dot = n0[0] * n1[0] + n0[1] * n1[1];
      const cross = n0[0] * n1[1] - n0[1] * n1[0];
      let back;
      let rank = 1;
      if (dot < -0.4 && cross > -0.5) back = []; // the end of a thin wall: straight across
      else {
        const d0 = deep[i];
        const d1 = deep[(i + 1) % joints.length];
        const p1 = [b[0] + n1[0] * d1, b[1] + n1[1] * d1];
        const p0 = [a[0] + n0[0] * d0, a[1] + n0[1] * d0];
        if (cross > 0.7) back = [[(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]]; // a quoin: square
        else if (cross < -0.7) back = [p1, [p1[0] + n0[0] * d0, p1[1] + n0[1] * d0], p0]; // round the outside of a room's sharp corner
        else back = [p1, p0];
        if (Math.min(d0, d1) >= 0.8 * COPE && cross < 0.7) rank = thick(o, (s0 + s1) / 2) < Infinity ? 0.5 : 2;
      }
      stones.push({ edge, back, rank });
    });
  }
  // The ones laid first win: junctions, whole pillars, wall ends and quoins
  // and slabs right across thin walls, then the rest where there's room.
  stones.sort((a, b) => a.rank - b.rank);
  const FREE = 0;
  const OPEN = -1;
  const OUT = -2; // outside the rooms' walls: earth
  const lab = new Int32Array(mw * mh);
  // The walls stand COPE deep round the rooms; past that, all the way out, is
  // earth. Clefts and pockets of it too narrow to read (under 2 × NOOK
  // across), and anything the rooms close in, are wall instead.
  const NOOK = 0.42;
  const fromFloor = distances(mw, mh, (i) => px[i * 4 + 3] > 127);
  const deep = (i) => fromFloor[i] > (COPE * K) ** 2;
  const fromWall = distances(mw, mh, (i) => !deep(i));
  const far = new Uint8Array(lab.length);
  const queue = [];
  const reach = (i) => {
    if (far[i] || fromWall[i] <= (NOOK * K) ** 2) return;
    far[i] = 1;
    queue.push(i);
  };
  for (let c = 0; c < mw; c++) { reach(c); reach(lab.length - 1 - c); }
  for (let r = 0; r < mh; r++) { reach(r * mw); reach(r * mw + mw - 1); }
  while (queue.length) {
    const i = queue.pop();
    const c = i % mw;
    if (c > 0) reach(i - 1);
    if (c < mw - 1) reach(i + 1);
    if (i >= mw) reach(i - mw);
    if (i < lab.length - mw) reach(i + mw);
  }
  const fromFar = distances(mw, mh, (i) => far[i]);
  for (let i = 0; i < lab.length; i++) {
    if (px[i * 4 + 3] > 127) lab[i] = OPEN;
    else if (deep(i) && fromFar[i] <= (NOOK * K) ** 2) lab[i] = OUT;
  }
  let count = 0;
  let joints = null;
  if (Y.square) {
    const cell = (x, z) => lab[Math.floor((z + MARGIN) * K) * mw + Math.floor((x + MARGIN) * K)] ?? OUT;
    joints = squareJoints(polys, (x, z) => cell(x, z) < 0, Y);
    // The wall tops, cut along the joints; each piece is a stone.
    const CUT = -3;
    for (const [x0, z0, x1, z1] of joints) {
      const l = Math.hypot(x1 - x0, z1 - z0);
      for (let d = -0.1; d < l + 0.12; d += 0.01) {
        const x = x0 + ((x1 - x0) * d) / l;
        const z = z0 + ((z1 - z0) * d) / l;
        for (const [a, b] of [[0, 0], [0.5 / K, 0], [0, 0.5 / K]]) {
          const i = Math.floor((z + b + MARGIN) * K) * mw + Math.floor((x + a + MARGIN) * K);
          if (lab[i] === FREE) lab[i] = CUT;
        }
      }
    }
    for (let i = 0; i < lab.length; i++) {
      if (lab[i] !== FREE) continue;
      lab[i] = ++count;
      const queue = [i];
      while (queue.length) {
        const q = queue.pop();
        for (const j of [q - 1, q + 1, q - mw, q + mw]) if (lab[j] === FREE) { lab[j] = count; queue.push(j); }
      }
    }
    for (let i = 0; i < lab.length; i++) if (lab[i] === CUT) lab[i] = FREE;
  }
  const claim = (pts, need) => {
    const b = boxOf(pts);
    const cells = [];
    let all = 0;
    for (let r = Math.max(0, Math.floor((b.y + MARGIN) * K)); r <= Math.min(mh - 1, (b.y + b.h + MARGIN) * K); r++) {
      for (let c = Math.max(0, Math.floor((b.x + MARGIN) * K)); c <= Math.min(mw - 1, (b.x + b.w + MARGIN) * K); c++) {
        const i = r * mw + c;
        if (lab[i] < 0 || !inside(pts, (c + 0.5) / K - MARGIN, (r + 0.5) / K - MARGIN)) continue;
        all++;
        if (lab[i] === FREE) cells.push(i);
      }
    }
    if (!cells.length || cells.length < all * need) return;
    count++;
    for (const i of cells) lab[i] = count;
  };
  if (!Y.square) for (const s of stones) claim([...s.edge, ...s.back], 0.45);

  // Steps (in cells) from the nearest cell that isn't `of`, up to `most`.
  const depth = (of, most) => {
    const d = new Uint8Array(lab.length);
    let ring = [];
    for (let i = 0; i < lab.length; i++) {
      if (lab[i] !== of) continue;
      const c = i % mw;
      d[i] = most;
      if ((c > 0 && lab[i - 1] !== of) || (c < mw - 1 && lab[i + 1] !== of) || (i >= mw && lab[i - mw] !== of) || (i < lab.length - mw && lab[i + mw] !== of)) {
        d[i] = 1;
        ring.push(i);
      }
    }
    for (let k = 2; k < most; k++) {
      const next = [];
      for (const i of ring) {
        const c = i % mw;
        for (const j of [c > 0 ? i - 1 : -1, c < mw - 1 ? i + 1 : -1, i - mw, i + mw]) if (j >= 0 && j < lab.length && lab[j] === of && d[j] > k) { d[j] = k; next.push(j); }
      }
      ring = next;
    }
    return d;
  };
  const spread = (from, ok, set) => {
    // Flood outward ring by ring, so neighbours meet halfway.
    let ring = from;
    while (ring.length) {
      const next = [];
      for (const i of ring) {
        const c = i % mw;
        for (const j of [c > 0 ? i - 1 : -1, c < mw - 1 ? i + 1 : -1, i - mw, i + mw]) if (j >= 0 && j < lab.length && ok(j)) { set(j, i); next.push(j); }
      }
      ring = next;
    }
  };
  // The middles of thick walls inside the level: slabs of the same stone.
  const mid = depth(FREE, 5);
  for (let r = 0, y = -MARGIN; y < height + MARGIN; r++) {
    const h = span(R, 0.8, 1.15);
    for (let x = -MARGIN - R() * 1.5; x < width + MARGIN; ) {
      const w = span(R, 1.0, 1.9);
      const cells = [];
      for (let q = Math.max(0, Math.ceil((y + MARGIN) * K)); q < Math.min(mh, (y + h + MARGIN) * K); q++) {
        for (let c = Math.max(0, Math.ceil((x + MARGIN) * K)); c < Math.min(mw, (x + w + MARGIN) * K); c++) if (lab[q * mw + c] === FREE && mid[q * mw + c] > 3) cells.push(q * mw + c);
      }
      if (cells.length > 0.3 * K * K) {
        count++;
        for (const i of cells) lab[i] = count;
      }
      x += w;
    }
    y += h;
  }
  // Each stone in one piece and worth having; scraps go back to be shared out.
  const seen = new Uint8Array(lab.length);
  const pieces = new Map();
  for (let i = 0; i < lab.length; i++) {
    if (lab[i] <= 0 || seen[i]) continue;
    const own = lab[i];
    const cells = [i];
    seen[i] = 1;
    spread([i], (j) => lab[j] === own && !seen[j], (j) => { seen[j] = 1; cells.push(j); });
    const was = pieces.get(own);
    if (!was || was.length < cells.length) {
      if (was) for (const j of was) lab[j] = FREE;
      pieces.set(own, cells);
    } else for (const j of cells) lab[j] = FREE;
  }
  for (const cells of pieces.values()) if (cells.length < Y.leastCope * K * K && cells.some((i) => lab[i + 1] === FREE || lab[i - 1] === FREE || lab[i + mw] === FREE || lab[i - mw] === FREE || lab[i + 1] > 0 && lab[i + 1] !== lab[i])) for (const j of cells) lab[j] = FREE;
  // Share out every gap that's left between the stones beside it. (An island
  // too small to have kept a stone of its own gets one.)
  const grow = () => {
    const from = [];
    for (let i = 0; i < lab.length; i++) if (lab[i] > 0) from.push(i);
    spread(from, (j) => lab[j] === FREE, (j, i) => { lab[j] = lab[i]; });
  };
  grow();
  for (let i = 0; i < lab.length; i++) {
    if (lab[i] !== FREE) continue;
    lab[i] = ++count;
    spread([i], (j) => lab[j] === FREE, (j) => { lab[j] = lab[i]; });
  }
  // Take the spikes and crooks out of the joints: a cell sides with most of those round it.
  for (let pass = 0; pass < (Y.square ? 0 : 7); pass++) {
    const turn = [];
    for (let r = 3; r < mh - 3; r++) {
      for (let c = 3; c < mw - 3; c++) {
        const i = r * mw + c;
        const own = lab[i];
        if (own <= 0) continue;
        const differs = (j) => lab[j] > 0 && lab[j] !== own;
        if (!differs(i + 1) && !differs(i - 1) && !differs(i + mw) && !differs(i - mw)) continue;
        let mine = 0;
        let best = 0;
        let to = own;
        const tally = new Map();
        for (let y = -3; y <= 3; y++) {
          for (let x = -3; x <= 3; x++) {
            const l = lab[i + y * mw + x];
            if (l === own) mine++;
            else if (l > 0) {
              const t = (tally.get(l) ?? 0) + 1;
              tally.set(l, t);
              if (t > best) { best = t; to = l; }
            }
          }
        }
        if (best > mine) turn.push([i, to]);
      }
    }
    for (const [i, to] of turn) lab[i] = to;
  }
  if (!Y.over) return traceStones(lab, mw, mh, polys);
  // The style trims the walls' outer edge itself (smoothly): it gets where
  // they end, as a mask, and stones running `over` (cells) past it.
  const out = Uint8Array.from(lab, (l) => (l === OUT ? 1 : 0));
  let ring = [];
  for (let i = 0; i < lab.length; i++) if (lab[i] > 0) ring.push(i);
  for (let k = 0; k < Y.over; k++) {
    const next = [];
    for (const i of ring) for (const j of [i % mw ? i - 1 : -1, (i + 1) % mw ? i + 1 : -1, i - mw, i + mw]) if (lab[j] === OUT) { lab[j] = lab[i]; next.push(j); }
    ring = next;
  }
  return Object.assign(traceStones(lab, mw, mh, polys), { out: { cells: out, w: mw, h: mh, perTile: K, margin: MARGIN }, joints });
}

/** Each stone's outline off the fitted map, put back exactly on the wall's edge where it follows it. */
function traceStones(lab, mw, mh, polys) {
  // The walls' edges by tile, to find the nearest quickly.
  const near = new Map();
  for (const p of polys) {
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      for (let r = Math.floor(Math.min(a.z, b.z) - 0.2); r <= Math.floor(Math.max(a.z, b.z) + 0.2); r++) {
        for (let c = Math.floor(Math.min(a.x, b.x) - 0.2); c <= Math.floor(Math.max(a.x, b.x) + 0.2); c++) {
          const k = r * 10000 + c;
          if (!near.has(k)) near.set(k, []);
          near.get(k).push([a.x, a.z, b.x, b.z]);
        }
      }
    });
  }
  const snap = (x, z) => {
    let best = 1.6 / K;
    let at = null;
    for (const [ax, az, bx, bz] of near.get(Math.floor(z) * 10000 + Math.floor(x)) ?? []) {
      const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
      const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)) : 0;
      const qx = ax + (bx - ax) * t;
      const qz = az + (bz - az) * t;
      const d = Math.hypot(x - qx, z - qz);
      if (d < best) { best = d; at = [qx, qz]; }
    }
    return at;
  };
  // Cell edges round each stone, walked clockwise on the canvas.
  const next = new Map(); // label -> (corner -> the corners it leads to)
  const go = (l, from, to) => {
    if (!next.has(l)) next.set(l, new Map());
    const m = next.get(l);
    if (m.has(from)) m.get(from).push(to);
    else m.set(from, [to]);
  };
  const w1 = mw + 1;
  for (let r = 0; r < mh; r++) {
    for (let c = 0; c < mw; c++) {
      const l = lab[r * mw + c];
      if (l <= 0) continue;
      const at = r * w1 + c;
      if (r === 0 || lab[(r - 1) * mw + c] !== l) go(l, at, at + 1);
      if (c === mw - 1 || lab[r * mw + c + 1] !== l) go(l, at + 1, at + 1 + w1);
      if (r === mh - 1 || lab[(r + 1) * mw + c] !== l) go(l, at + 1 + w1, at + w1);
      if (c === 0 || lab[r * mw + c - 1] !== l) go(l, at + w1, at);
    }
  }
  const out = [];
  const rest = [];
  const rings = [];
  for (const m of next.values()) {
    let ring = [];
    const others = [];
    for (const start of m.keys()) {
      const path = [];
      let k = start;
      while (m.get(k)?.length) {
        path.push(k);
        k = m.get(k).pop();
      }
      if (path.length > ring.length) {
        others.push(ring);
        ring = path;
      } else others.push(path);
    }
    rings.push(ring);
    // A neighbour can cut a stone in two: every piece of it is a stone, or
    // there'd be a hole in the wall. (Rings the other way round are holes in it.)
    for (const o of others) if (o.length >= 8 && area2(o.map((k) => [k % w1, Math.floor(k / w1)])) >= 12) rest.push(o);
  }
  for (const ring of [...rings, ...rest]) {
    if (ring.length < 8) continue;
    out.push(
      ring.map((k) => {
        const x = (k % w1) / K - MARGIN;
        const z = Math.floor(k / w1) / K - MARGIN;
        const r = Math.floor(k / w1);
        const c = k % w1;
        // On the wall's edge only where open floor is right there.
        const floor = [[r - 1, c - 1], [r - 1, c], [r, c - 1], [r, c]].some(([a, b]) => a >= 0 && b >= 0 && a < mh && b < mw && lab[a * mw + b] === -1);
        const at = floor ? snap(x, z) : null;
        return at ? [at[0], at[1], true] : [x, z, false];
      }),
    );
  }
  return out;
}

/** The fewest points that keep a path within `eps` of itself (Douglas-Peucker). */
export function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const d = l < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
    if (d > far) { far = d; at = i; }
  }
  if (far <= eps) return [a, b];
  return [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)];
}

/**
 * Paint fitted coping stones, `u` px per tile, tile (0, 0) at (off, off) px.
 * A style can bring its own way of finishing a stone (`Y.stone`).
 */
export function paintCoping(g, stones, R, u, off, base, faced = true, Y = M) {
  const bed = rgb(Y.capJoint);
  // A joint's points put exactly on the line it was cut along (px), if it has one.
  const cuts = (stones.joints ?? []).map((q) => q.map((v) => v * u + off));
  const onCut = ([x, y]) => {
    let best = 0.16 * u;
    let to = [x, y];
    for (const [ax, ay, bx, by] of cuts) {
      const l = Math.hypot(bx - ax, by - ay);
      const t = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l;
      if (t < -0.15 * u || t > l + 0.5 * u) continue;
      const q = [ax + ((bx - ax) * t) / l, ay + ((by - ay) * t) / l];
      const d = Math.hypot(q[0] - x, q[1] - y);
      if (d < best) { best = d; to = q; }
    }
    return to;
  };
  const shapes = stones.map((ring) => {
    const Q = rng(Math.floor(R() * 1e6) + 1);
    const n = ring.length;
    const pts = ring.map(([x, y, on]) => [x * u + off, y * u + off, on]);
    const start = pts.findIndex((p, i) => p[2] && !pts[(i + n - 1) % n][2]); // where the wall's edge begins
    const runs = []; // stretches of wall edge and of joint, in turn
    if (start < 0) runs.push({ on: pts[0][2], pts });
    else {
      for (let i = 0; i < n; i++) {
        const p = pts[(start + i) % n];
        const last = runs[runs.length - 1];
        if (last && last.on === p[2]) last.pts.push(p);
        else runs.push({ on: p[2], pts: [p] });
      }
    }
    const shape = [];
    const edges = [];
    const gap = () => span(Q, Y.capJointWidth[0], Y.capJointWidth[1]) * 0.5 * u;
    runs.forEach((run, i) => {
      const whole = runs.length === 1;
      if (run.on) {
        // The true outline, stopping short of each joint (a nick in the arris).
        const a = run.pts[0];
        const b = run.pts[run.pts.length - 1];
        const ga = gap() + span(Q, 0, Y.nick) * u;
        const gb = gap() + span(Q, 0, Y.nick) * u;
        const keep = whole ? run.pts : run.pts.filter((p) => Math.hypot(p[0] - a[0], p[1] - a[1]) >= ga && Math.hypot(p[0] - b[0], p[1] - b[1]) >= gb);
        const tidy = whole ? keep : simplify(keep, 0.004 * u);
        shape.push(...tidy);
        if (tidy.length > 1) edges.push(tidy);
        return;
      }
      // A joint: straightened, drawn back by its share of the gap, then rough.
      const before = whole ? null : runs[(i + runs.length - 1) % runs.length].pts.at(-1);
      const after = whole ? null : runs[(i + 1) % runs.length].pts[0];
      const path = simplify(whole ? [...run.pts, run.pts[0]] : [before, ...run.pts, after], 0.1 * u).map(onCut);
      const inset = path.map((p, k) => {
        const q0 = path[Math.max(0, k - 1)];
        const q1 = path[Math.min(path.length - 1, k + 1)];
        const l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1;
        const d = gap();
        // (Walked clockwise: the stone is on the right.)
        return [p[0] - ((q1[1] - q0[1]) / l) * d, p[1] + ((q1[0] - q0[0]) / l) * d];
      });
      const nip = (k, to) => {
        // Step the joint's ends in off the wall's edge, past the nick.
        const l = Math.hypot(inset[to][0] - inset[k][0], inset[to][1] - inset[k][1]) || 1;
        const d = Math.min(l * 0.3, span(Q, 0.02, 0.02 + 1.75 * Y.nick) * u);
        return [inset[k][0] + ((inset[to][0] - inset[k][0]) / l) * d, inset[k][1] + ((inset[to][1] - inset[k][1]) / l) * d];
      };
      if (!whole) {
        const first = nip(0, 1);
        const last = nip(inset.length - 1, inset.length - 2);
        inset[0] = first;
        inset[inset.length - 1] = last;
      } else inset.pop();
      inset.forEach((p, k) => {
        shape.push(p);
        const q = inset[k + 1] ?? (whole ? inset[0] : null);
        if (q) shape.push(...roughEdge(p, q, Q, u, Y.rough * 0.8));
      });
    });
    return { pts, shape, edges, Q, tone: 1 + (Q() - 0.5) * Y.tone * 2 };
  });
  // The wall's outer face, where its back looks down the screen: each stone
  // drawn down, over the earth it stands in, with a dark line at its foot and
  // a soft shadow round it. (Hidden by the stones everywhere else.)
  const drop = Y.outerFace * u;
  const sweep = (color, by, grow) => {
    g.fillStyle = g.strokeStyle = color;
    g.lineWidth = grow;
    g.lineJoin = 'round';
    for (const { shape } of shapes) {
      if (shape.length < 3) continue;
      poly(g, shape, 0, by);
      g.fill();
      if (grow) g.stroke();
    }
  };
  if (faced) {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.75)';
    g.shadowBlur = 0.32 * u;
    sweep(css(lum(bed, 0.35)), drop * 0.5, 0.05 * u);
    g.restore();
    for (let y = 0; y < drop; y += 2) sweep(css(lum(bed, 0.35)), y, 0.07 * u);
    sweep(css(lum(bed, 0.35)), drop, 0.07 * u);
    for (const { shape, tone } of shapes) {
      if (shape.length < 3) continue;
      for (let y = drop; y > 0; y -= 2) {
        poly(g, shape, 0, y);
        g.fillStyle = css(lum(rgb(Y.wallFront), tone * (0.62 + 0.38 * (1 - y / drop))));
        g.fill();
      }
    }
  }
  // The dark bed, under all of them, a hair past the walls' edges.
  g.fillStyle = g.strokeStyle = css(bed);
  g.lineWidth = 0.03 * u;
  g.lineJoin = 'round';
  for (const { pts } of shapes) {
    poly(g, pts);
    g.fill();
    g.stroke();
  }
  for (const { shape, edges, Q } of shapes) {
    if (shape.length < 3) continue;
    const col = toned(base, Q, Y.tone * 0.8);
    // Past the outline by a hair, so filtering never pulls in what's behind it.
    g.strokeStyle = css(lum(col, 0.85));
    g.lineWidth = 0.02 * u;
    for (const e of edges) {
      g.beginPath();
      e.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
    }
    if (Y.stone) {
      Y.stone(g, shape, col, Q, u);
      continue;
    }
    slab(g, shape, col, Q, u, { relief: 1.8, bright: Y.capBright, cracks: Y.capCracks });
    // Flakes gone from the arris: small angular bites showing the face below.
    for (const edge of edges) {
      for (const [x, y, ex, ey] of walk(edge, 0.05 * u, false)) {
        if (Q() > Y.capChips) continue;
        const w = span(Q, 0.05, 0.13) * u;
        const d = span(Q, 0.03, 0.08) * u;
        const nn = [-ex, -ey]; // into the stone
        const t = [-ey, ex];
        const o = -0.03 * u;
        const A = [x - t[0] * w + nn[0] * o, y - t[1] * w + nn[1] * o];
        const B = [x + t[0] * w * span(Q, 0.5, 1) + nn[0] * o, y + t[1] * w + nn[1] * o];
        const C = [x + nn[0] * d + t[0] * w * (Q() - 0.5), y + nn[1] * d + t[1] * w * (Q() - 0.5)];
        poly(g, [A, C, B]);
        g.fillStyle = css(lum(col, 0.58), 0.9);
        g.fill();
        poly(g, [C, B, [C[0] + nn[0] * d * 0.45, C[1] + nn[1] * d * 0.45]]);
        g.fillStyle = css(lum(col, 1.25), 0.7);
        g.fill();
      }
    }
  }
}

/**
 * A level's own maps: `cap`, every wall top in it (with a tile's margin), and
 * `moss`, what grows on the floor along the walls (clear elsewhere).
 * `walls` and `solids` are outline polygons ({x, z}, wall on the left of
 * travel as loopPolygons gives them): full walls, and walls with half-walls.
 */
export function levelCanvases(level, walls, solids = null) {
  const { width, height } = level;
  const pad = 1;
  const W = width + pad * 2;
  const H = height + pad * 2;
  const u = Math.floor(Math.min(M.capPxPerTile, Math.sqrt(M.capMaxPx / (W * H))));
  const off = pad * u;
  const [cap, g] = canvas(W * u, H * u);
  // The earth, where its tiling texture would put it.
  const rc = earthOnce();
  const k = (M.earthTiles * u) / rc.width;
  g.save();
  g.translate(off, off);
  g.scale(k, k);
  g.fillStyle = g.createPattern(rc, 'repeat');
  g.fillRect(-off / k, -off / k, (W * u) / k, (H * u) / k);
  g.restore();
  const R = rng(width * 131 + height * 17 + walls.length);
  const base = rgb(M.wallTop);
  const isWall = (half) => (c, r) => {
    const t = c < 0 || r < 0 || c >= width || r >= height ? 'wall' : tileAt(level, c, r);
    return t === 'wall' || (half && t === 'half');
  };
  if (solids) paintCoping(g, layCoping(solids, width, height, R, isWall(true)), R, u, off, base);
  paintCoping(g, layCoping(walls, width, height, R, isWall(false)), R, u, off, base, !solids); // (their outer faces are drawn once, under both)

  // Moss along the walls: on the floor at their feet, spilling here and there
  // over the edge of the cap above.
  const mu = Math.max(24, Math.floor(u * 0.75));
  const [moss, mg] = canvas(W * mu, H * mu);
  for (const p of solids ?? walls) {
    const o = outlineOf(p);
    let s = R() * M.wallMossEvery;
    while (s < o.S) {
      const len = Math.min(o.S * 0.4, span(R, 0.4, 2.4));
      const line = (scale) => {
        const out = [];
        for (let d = 0; d <= len; d += 0.05) {
          const [x, z] = o.point(s + d);
          const [nx, nz] = o.normal(s + d);
          out.push([(x + pad) * scale, (z + pad) * scale, -nx, -nz]); // (out over the floor)
        }
        return out;
      };
      const grow = R() < M.fineMoss ? sprig : creep;
      grow(mg, line(mu), R, mu, span(R, 0.12, 0.3) * mu, 0.06 * mu);
      if (R() < M.capMossShare) grow(g, line(u), R, u, 0.03 * u, span(R, 0.08, 0.2) * u);
      s += len + span(R, 0.4, 1.6) * M.wallMossEvery;
    }
  }
  return { cap, moss, pad, pxPerTile: u };
}

/** The same as textures, with where they lie: uv = (xz - rect.xy) * rect.zw. */
export function levelMaps(level, walls, solids) {
  const { cap, moss, pad } = levelCanvases(level, walls, solids);
  const tex = (c) => {
    const t = toTexture(c, { repeat: false, color: true });
    t.flipY = false;
    return t;
  };
  return { cap: tex(cap), moss: tex(moss), rect: [-pad, -pad, 1 / (level.width + pad * 2), 1 / (level.height + pad * 2)] };
}
