// The dungeon's look, "Classic Cool Moonlit" (design doc: Themes): weathered,
// hand-cut slate. Everything is built from one painter, `slab`: an angular,
// chipped stone with overlapping tonal facets, broken highlights along the
// edges that face the light (up and to the left) and shadow along the rest.
//   - the floor: rough-coursed paving, one tiling texture;
//   - wall faces: coursed masonry, one tiling texture, a separate strip for
//     half-walls so their courses are whole too;
//   - wall caps: laid per level (capMap), coping stones following the real
//     wall outlines, so a pillar is one stone and a wall is a row of them;
//   - the ground behind the coping and past the level: dark rubble, tiling;
//   - moss: ragged growth along the joints, wall feet and cap edges.
// The textures carry their colour (textures.moonlit, sRGB). All drawn from
// fixed seeds, in world space. Canvas rows run with z: the canvas's top is
// north, up the screen.

import { CONFIG } from '../config.js';
import { rng, canvas, toTexture } from './textures.js';

const M = CONFIG.textures.moonlit;
const LIGHT = [-0.5, -0.87]; // toward the light, on the canvas (up, a little left)

const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const css = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
const lum = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * k)));
const span = (R, a, b) => a + (b - a) * R();
const mod = (v, m) => ((v % m) + m) % m;

/** Trace a closed polygon with straight edges. */
function poly(g, pts, dx = 0, dy = 0) {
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

function boxOf(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Points along a path every `step` px, each with its outward normal. */
function walk(pts, step, closed = true) {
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
function slab(g, pts, col, R, u, { relief = 1, facet = M.facet, bright = 1, cracks = 0 } = {}) {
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
function wrapped(W, H, box, fn, wrapY = true) {
  for (const ox of [-W, 0, W]) {
    for (const oy of wrapY ? [-H, 0, H] : [0]) {
      if (box.x + ox > W || box.x + box.w + ox < 0 || box.y + oy > H || box.y + box.h + oy < 0) continue;
      fn(ox, oy);
    }
  }
}

/** Each stone its own tone, a little bluer or greyer. */
function toned(base, R, tone = M.tone) {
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
  const stones = layCourses(R, tiles, tiles, laid).map((corners) => {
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

/** The floor: slate paving. */
export const floorCanvas = () =>
  paving(131, M.floorPx, M.floorTiles, M.floor, M.mortar, { bands: M.floorBands, wide: M.floorStones, joint: M.floorJoint, wander: 0.06, split: 0.4 }, { moss: M.floorMoss, cracks: 0.07, facet: M.floorFacet });

/** The rubble behind the coping and past the level, painted dark. */
export const rubbleCanvas = () =>
  paving(257, M.rubblePx, M.rubbleTiles, M.rubble, M.rubbleJoint, { bands: [0.45, 1.15], wide: [0.6, 1.5], joint: [0.02, 0.07], wander: 0.07 }, { relief: 0.8, moss: 1 });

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
    foot.addColorStop(1, 'rgba(12,16,26,0.5)');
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

const cached = (make) => {
  let t = null;
  return () => (t ??= make());
};
const flat = (c, tiles) => {
  const t = toTexture(c, { color: true });
  t.flipY = false; // the canvas's top is north, up the screen
  t.userData.tiles = tiles;
  return t;
};
let rubble = null;
const rubbleOnce = () => (rubble ??= rubbleCanvas());
export const floorTexture = cached(() => flat(floorCanvas(), M.floorTiles));
export const rubbleTexture = cached(() => flat(rubbleOnce(), M.rubbleTiles));
export const faceTexture = cached(() => {
  const t = toTexture(faceCanvas(), { color: true });
  t.userData.tiles = M.sideTiles;
  t.userData.walls = 1 + CONFIG.render.halfWallShare; // wall heights the texture holds: half-walls start at one
  return t;
});

// --- Coping: the wall caps, laid per level ------------------------------------

const COPE = 1; // tiles: how deep the coping runs back from a wall's edge

/** A closed wall outline (tiles) by distance along it; the wall is on its +normal side. */
function outlineOf(pts) {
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
 * there is, a whole pillar (no joints at all).
 */
function copeJoints(o, R) {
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
    const k = Math.max(1, Math.round(L / span(R, M.copeStones[0], M.copeStones[1])));
    const ws = Array.from({ length: k }, () => span(R, 0.65, 1.35));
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

/** The coping stones for a set of outlines, first the ones that matter most. */
function layCoping(polys, width, height, R) {
  // A coarse map of open floor and of what's already covered by stone.
  const K = 12;
  const pad = 2;
  const mw = (width + pad * 2) * K;
  const mh = (height + pad * 2) * K;
  const [, mg] = canvas(mw, mh);
  mg.fillStyle = '#fff';
  mg.beginPath();
  for (const p of polys) {
    p.forEach((q, i) => (i ? mg.lineTo((q.x + pad) * K, (q.z + pad) * K) : mg.moveTo((q.x + pad) * K, (q.z + pad) * K)));
    mg.closePath();
  }
  mg.fill('evenodd');
  const px = mg.getImageData(0, 0, mw, mh).data;
  const open = (x, z) => {
    const c = Math.floor((x + pad) * K);
    const r = Math.floor((z + pad) * K);
    return c >= 0 && r >= 0 && c < mw && r < mh && px[(r * mw + c) * 4 + 3] > 127;
  };
  const taken = new Uint8Array(mw * mh);
  /** How thick the wall is at s, if it's thin; else Infinity. */
  const thick = (o, s) => {
    const [x, z] = o.point(s);
    const [nx, nz] = o.normal(s);
    for (let d = 0.2; d < 1.75; d += 0.04) if (open(x + nx * d, z + nz * d)) return d;
    return Infinity;
  };
  const stones = [];
  for (const p of polys) {
    const o = outlineOf(p);
    const joints = copeJoints(o, R);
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
  // The ones laid first win: whole pillars, wall ends and quoins and slabs
  // right across thin walls, then the rest where there's still room.
  stones.sort((a, b) => a.rank - b.rank);
  return stones.filter((s) => {
    const pts = [...s.edge, ...s.back];
    const b = boxOf(pts);
    const cells = [];
    let hit = 0;
    for (let r = Math.floor((b.y + pad) * K); r <= (b.y + b.h + pad) * K; r++) {
      for (let c = Math.floor((b.x + pad) * K); c <= (b.x + b.w + pad) * K; c++) {
        if (r < 0 || c < 0 || r >= mh || c >= mw) continue;
        if (!inside(pts, (c + 0.5) / K - pad, (r + 0.5) / K - pad)) continue;
        cells.push(r * mw + c);
        hit += taken[r * mw + c];
      }
    }
    if (!cells.length || hit / cells.length > 0.6) return false;
    for (const k of cells) taken[k] = 1;
    return true;
  });
}

/** Paint laid coping stones, `u` px per tile, tile (0, 0) at (o, o) px. */
function paintCoping(g, stones, R, u, off, base) {
  const px = ([x, y]) => [x * u + off, y * u + off];
  const bed = rgb(M.capJoint);
  // Later stones go under earlier ones.
  for (const s of [...stones].reverse()) {
    const edge = s.edge.map(px);
    const back = s.back.map(px);
    const all = [...edge, ...back];
    const seed = Math.floor(R() * 1e6) + 1;
    const Q = rng(seed);
    // The dark bed it lies in, a little past its edges.
    poly(g, all);
    g.fillStyle = css(bed);
    g.fill();
    g.strokeStyle = css(bed);
    g.lineWidth = 0.03 * u;
    g.lineJoin = 'round';
    g.stroke();
    let pts;
    const whole = !s.back.length && s.edge.length > 3 && s.rank === 0;
    if (whole) pts = edge;
    else {
      // Along the wall's edge it's the true outline; the joints draw back and
      // are rough, with a nick out of the arris where they meet the edge.
      const g0 = span(Q, M.capJointWidth[0], M.capJointWidth[1]) * 0.5 * u;
      const cx = all.reduce((a, p) => a + p[0], 0) / all.length;
      const cy = all.reduce((a, p) => a + p[1], 0) / all.length;
      const toward = (p, q, d) => {
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        return [p[0] + ((q[0] - p[0]) / l) * d, p[1] + ((q[1] - p[1]) / l) * d];
      };
      const first = toward(edge[0], edge[1], g0 + span(Q, 0, 0.05) * u);
      const last = toward(edge[edge.length - 1], edge[edge.length - 2], g0 + span(Q, 0, 0.05) * u);
      const mids = edge.slice(1, -1).filter((p) => Math.hypot(p[0] - edge[0][0], p[1] - edge[0][1]) > g0 * 3 && Math.hypot(p[0] - edge[edge.length - 1][0], p[1] - edge[edge.length - 1][1]) > g0 * 3);
      // Points just inside the joints' outer ends, past the nicks.
      const nb = back.length ? back[0] : edge[0];
      const na = back.length ? back[back.length - 1] : edge[edge.length - 1];
      const e1 = toward(toward(edge[edge.length - 1], nb, span(Q, 0.03, 0.1) * u), [cx, cy], g0);
      const e0 = toward(toward(edge[0], na, span(Q, 0.03, 0.1) * u), [cx, cy], g0);
      const inner = back.map((p) => toward(p, [cx, cy], g0 * 1.4 + span(Q, 0, 0.05) * u));
      const chain = [e1, ...inner, e0];
      pts = [first, ...mids, last];
      const sign = Math.sign(area2(all)) || 1;
      chain.forEach((p, i) => {
        pts.push(p);
        if (i < chain.length - 1) pts.push(...(sign > 0 ? roughEdge(p, chain[i + 1], Q, u, M.rough) : roughEdge(chain[i + 1], p, Q, u, M.rough).reverse()));
      });
    }
    const col = toned(base, Q, M.tone * 0.8);
    // Past the outline by a hair, so filtering never pulls in what's behind it.
    g.strokeStyle = css(lum(col, 0.85));
    g.lineWidth = 0.02 * u;
    poly(g, pts);
    g.stroke();
    slab(g, pts, col, Q, u, { relief: 1.8, bright: M.capBright, cracks: M.capCracks });
    // Flakes gone from the arris: small angular bites showing the face below.
    const e = walk(edge, 0.05 * u, false);
    for (let i = 0; i < e.length; i++) {
      if (Q() > M.capChips) continue;
      const [x, y] = e[i];
      const w = span(Q, 0.05, 0.13) * u;
      const d = span(Q, 0.03, 0.08) * u;
      const t = [-e[i][3], e[i][2]];
      // (Into the wall: away from the outline's outer side.)
      const into = [cxOf(all)[0] - x, cxOf(all)[1] - y];
      const m = Math.sign(into[0] * e[i][2] + into[1] * e[i][3]) || 1;
      const nn = [e[i][2] * m, e[i][3] * m];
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
const cxOf = (pts) => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];

/**
 * A level's own maps: `cap`, every wall top in it (with a tile's margin), and
 * `moss`, what grows on the floor along the walls (clear elsewhere).
 * `walls` and `solids` are outline polygons ({x, z}, wall on the left of
 * travel as loopPolygons gives them): full walls, and walls with half-walls.
 */
export function levelCanvases({ width, height }, walls, solids = null) {
  const pad = 1;
  const W = width + pad * 2;
  const H = height + pad * 2;
  const u = Math.floor(Math.min(M.capPxPerTile, Math.sqrt(M.capMaxPx / (W * H))));
  const off = pad * u;
  const [cap, g] = canvas(W * u, H * u);
  // The rubble, where its tiling texture would put it.
  const rc = rubbleOnce();
  const k = (M.rubbleTiles * u) / rc.width;
  g.save();
  g.translate(off, off);
  g.scale(k, k);
  g.fillStyle = g.createPattern(rc, 'repeat');
  g.fillRect(-off / k, -off / k, (W * u) / k, (H * u) / k);
  g.restore();
  const R = rng(width * 131 + height * 17 + walls.length);
  const base = rgb(M.wallTop);
  if (solids) paintCoping(g, layCoping(solids, width, height, R), R, u, off, base);
  paintCoping(g, layCoping(walls, width, height, R), R, u, off, base);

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
