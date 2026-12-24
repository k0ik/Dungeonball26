// The Caverns' look, "Spider's Lair" (design doc: Themes): a natural cavern,
// painted in the dungeon's manner (moonlit.js) but with nothing built in it:
//   - the floor: the Meadow's packed earth (woodland.clayCanvas), dusky plum;
//   - rock tops: one mass, broken into big irregular blocks by natural
//     fractures, each block a few broad planes round a flattened crown;
//   - rock sides: plain facets, darkening to the foot. The shader folds the
//     tops' pattern over the edge onto them, so cracks run on down
//     (textures.js, uFold);
//   - cobwebs, sparse, across the rock tops, mostly at bends and junctions.
//     Only decoration: they never reach over the floor;
//   - past the walls: dark rocky earth.
// The textures carry their colour (textures.cavern, sRGB); all drawn from
// fixed seeds, in world space, rows running with z.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { rng, canvas, toTexture } from './textures.js';
import { rgb, css, lum, span, poly, boxOf, shard, wrapped, cached, flat, earthCanvas } from './moonlit.js';
import { clayCanvas } from './woodland.js';

const V = CONFIG.textures.cavern;
const LIGHT = [-0.5, -0.87]; // toward the light, on the canvas

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const earthFloorCanvas = () => clayCanvas(V, 967);
export const beyondCanvas = () => earthCanvas(V);

// --- Fractured rock -----------------------------------------------------------

/**
 * Break a stretch of rock into natural blocks: cells round scattered seeds
 * ([x, y], px), their shared edges knocked crooked. Returns [{ x, y, ring,
 * corners }] and the unique edges between them, each a crooked line.
 */
function fracture(seeds, reach, R, u) {
  const edges = new Map();
  const salt = Math.floor(R() * 1e5);
  const cells = seeds.map(([x, y], i) => {
    let ring = [[x - reach, y - reach, -1], [x + reach, y - reach, -1], [x + reach, y + reach, -1], [x - reach, y + reach, -1]]; // (each point with who's across the edge that leaves it)
    seeds.forEach(([ax, ay], j) => {
      if (j === i || Math.abs(ax - x) > reach * 2 || Math.abs(ay - y) > reach * 2) return;
      const [mx, my, nx, ny] = [(x + ax) / 2, (y + ay) / 2, ax - x, ay - y];
      const at = (p) => (p[0] - mx) * nx + (p[1] - my) * ny;
      const out = [];
      for (let k = 0; k < ring.length; k++) {
        const [p, q] = [ring[k], ring[(k + 1) % ring.length]];
        const [a, b] = [at(p), at(q)];
        const cut = () => [p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)];
        if (a <= 0) out.push(p);
        if (a <= 0 && b > 0) out.push([...cut(), j]);
        if (a > 0 && b <= 0) out.push([...cut(), p[2]]);
      }
      ring = out;
    });
    const corners = ring.map(([a, b]) => [a, b]);
    const crooked = [];
    ring.forEach(([ax, ay, j], k) => {
      const [bx, by] = ring[(k + 1) % ring.length];
      crooked.push([ax, ay]);
      const len = Math.hypot(bx - ax, by - ay);
      if (j < 0 || len < 0.12 * u) return;
      // The same bends whichever of the two cells asks.
      const [lo, hi] = i < j ? [i, j] : [j, i];
      const Q = rng(lo * 977 + hi * 131 + salt);
      Q();
      const n = 1 + Math.floor(len / (0.28 * u));
      const mid = Array.from({ length: n }, (_, m) => [(m + span(Q, 0.65, 1.35)) / (n + 1), (Q() - 0.5) * 0.17 * u]);
      const [fx, fy, tx, ty] = i < j ? [ax, ay, bx, by] : [bx, by, ax, ay];
      const line = mid.filter(([f]) => f > 0.05 && f < 0.95).map(([f, o]) => [fx + (tx - fx) * f - ((ty - fy) / len) * o, fy + (ty - fy) * f + ((tx - fx) / len) * o]);
      if (i < j) edges.set(`${i},${j}`, { line: [[ax, ay], ...line, [bx, by]], len });
      crooked.push(...(i < j ? line : line.slice().reverse()));
    });
    return { x, y, ring: crooked, corners };
  });
  return { cells, edges: [...edges.values()] };
}

/** One natural block: planes falling away from an off-centre crown, lit by which way they lean. */
function block(g, cell, base, R, u, relief) {
  const { ring, corners } = cell;
  if (ring.length < 3) return;
  const tone = 1 + (R() - 0.5) * 0.17;
  const hue = (R() - 0.5) * 0.05;
  const col = lum([base[0] * (1 + hue), base[1], base[2] * (1 - hue)], tone);
  const cx = corners.reduce((a, p) => a + p[0], 0) / corners.length + (R() - 0.5) * 0.28 * u;
  const cy = corners.reduce((a, p) => a + p[1], 0) / corners.length + (R() - 0.5) * 0.28 * u;
  g.save();
  poly(g, ring);
  g.clip();
  const b = boxOf(ring);
  g.fillStyle = css(col);
  g.fillRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2);
  // The crown, and a plane from each of its sides to the block's.
  const crown = corners.map(([x, y]) => {
    // (Kept small, so a pillar too, smaller than a block, shows planes round it.)
    const k = span(R, 0.22, 0.72) * Math.min(1, (0.72 * u) / (Math.hypot(x - cx, y - cy) || 1));
    return [cx + (x - cx) * k + (R() - 0.5) * 0.1 * u, cy + (y - cy) * k + (R() - 0.5) * 0.1 * u];
  });
  const n = corners.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [p, q, r, s] = [corners[i], corners[j], crown[j], crown[i]];
    const dx = (p[0] + q[0]) / 2 - cx;
    const dy = (p[1] + q[1]) / 2 - cy;
    const l = Math.hypot(dx, dy) || 1;
    const lean = (dx / l) * LIGHT[0] + (dy / l) * LIGHT[1];
    const far = (a, c) => [a[0] + (a[0] - c[0]) * 0.4, a[1] + (a[1] - c[1]) * 0.4]; // (past the crooked edge)
    poly(g, [s, far(p, s), far(q, r), r]);
    g.fillStyle = css(lum(col, 1 + relief * (lean * 1.05 + (R() - 0.5) * 0.7)));
    g.fill();
  }
  poly(g, crown);
  g.fillStyle = css(mix(col, rgb(V.rockLight), base === ROCK ? span(R, 0.15, 0.6) : 0.12));
  g.fill();
  // Smaller cleaved planes lying across them.
  for (let i = 0; i < 5; i++) {
    const s = span(R, 0.12, 0.34) * u;
    poly(g, shard(R, b.x + R() * b.w, b.y + R() * b.h, s, s * span(R, 0.3, 0.7), R() * 3, 4 + Math.floor(R() * 2)));
    g.fillStyle = css(lum(col, R() < 0.5 ? 1 + relief * span(R, 0.3, 0.9) : 1 - relief * span(R, 0.3, 0.9)), span(R, 0.25, 0.55));
    g.fill();
  }
  // Light caught along a ridge or two.
  for (let i = 0; i < n; i++) {
    const [p, q] = [crown[i], crown[(i + 1) % n]];
    if (R() > 0.4 || (p[0] + q[0]) / 2 - cx + ((p[1] + q[1]) / 2 - cy) * 1.7 > 0) continue;
    const w = span(R, 0.01, 0.026) * u;
    poly(g, [p, q, [(p[0] + q[0]) / 2 + w * 0.5, (p[1] + q[1]) / 2 + w]]);
    g.fillStyle = css(lum(col, 1.3), 0.7);
    g.fill();
  }
  g.restore();
}

/** A crack along a crooked line: tapering, thicker here and there, its lower lip catching light. */
function crack(g, line, w, R, base, alpha = 0.92) {
  const n = line.length;
  const wide = line.map((_, i) => w * span(R, 0.45, 1.25) * (i === 0 || i === n - 1 ? 0.75 : 1));
  const along = (k) => line.map(([x, y], i) => {
    const [ax, ay] = line[Math.max(0, i - 1)];
    const [bx, by] = line[Math.min(n - 1, i + 1)];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    return [x - ((by - ay) / l) * wide[i] * k, y + ((bx - ax) / l) * wide[i] * k];
  });
  const [a, b] = [along(0.5), along(-0.5)];
  poly(g, [...a.map(([x, y]) => [x + w * 0.5, y + w * 0.8]), ...b.reverse().map(([x, y]) => [x + w * 0.5, y + w * 0.8])]);
  g.fillStyle = css(lum(base, 1.28), 0.55);
  g.fill();
  poly(g, [...a, ...b]);
  g.fillStyle = css(rgb(V.rockShadow), alpha);
  g.fill();
}

const ROCK = rgb(V.rock);

/** The rock sides: plain facets (their cracks come from the tops), darkening to the foot. A full wall's strip below, a half-wall's above. */
export function rockFaceCanvas() {
  const u = V.sidePxPerTile;
  const W = V.sideTiles * u;
  const h = Math.round(CONFIG.render.wallHeight * u);
  const half = Math.round(h * CONFIG.render.halfWallShare);
  const [c, g] = canvas(W, h + half);
  const base = rgb(V.rockFace);
  const strip = (seed, y0, H) => {
    const [s, sg] = canvas(W, H);
    const R = rng(seed);
    sg.fillStyle = css(base);
    sg.fillRect(0, 0, W, H);
    for (let i = 0; i < V.sideTiles * 10; i++) {
      const r = span(R, 0.12, 0.42) * u;
      const p = shard(R, R() * W, R() * H, r, r * span(R, 0.5, 1), R() * 3, 4 + Math.floor(R() * 2));
      const col = css(lum(base, R() < 0.5 ? span(R, 1.04, 1.2) : span(R, 0.78, 0.95)), span(R, 0.4, 0.8));
      wrapped(W, H, boxOf(p), (ox) => {
        poly(sg, p, ox, 0);
        sg.fillStyle = col;
        sg.fill();
      }, false);
    }
    const foot = sg.createLinearGradient(0, 0, 0, H);
    const dark = rgb(V.rockShadow);
    foot.addColorStop(0, css(lum(base, 1.6), 0.3));
    foot.addColorStop(0.12, css(base, 0));
    foot.addColorStop(0.5, css(dark, 0.3));
    foot.addColorStop(1, css(dark, 0.9));
    sg.fillStyle = foot;
    sg.fillRect(0, 0, W, H);
    g.drawImage(s, 0, y0);
  };
  strip(1013, half, h);
  strip(1031, 0, half);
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
  draw(rgb(V.rockShadow), 0.5, 0.03 * u, 0.025 * u); // its shadow on the rock
  draw(rgb(V.web), 0.95, 0.026 * u, 0);
}

// --- A level's own rock -----------------------------------------------------------

const K = 16; // cells per tile on the map the rock is planned on
const DEEP = 1; // tiles of rock round the rooms, before the earth

/**
 * A level's own maps: `cap`, its rock tops with their cracks and cobwebs, and
 * the rock's rough outer edge down to the earth. (`solids`, walls together
 * with half-walls, or null: as moonlit.levelCanvases.)
 */
export function levelCanvases({ width, height }, walls, solids = null) {
  const pad = 1;
  const w = width + pad * 2;
  const h = height + pad * 2;
  const u = Math.floor(Math.min(V.capPxPerTile, Math.sqrt(V.capMaxPx / (w * h))));
  const [W, H] = [w * u, h * u];
  const R = rng(width * 137 + height * 19 + walls.length);
  for (let i = 0; i < 4; i++) R();
  const trace = (g, k, polys) => {
    g.beginPath();
    for (const p of polys) {
      p.forEach((q, i) => (i ? g.lineTo((q.x + pad) * k, (q.z + pad) * k) : g.moveTo((q.x + pad) * k, (q.z + pad) * k)));
      g.closePath();
    }
  };
  // How far each spot is into the rock: 0 on the floor, up to DEEP; past that, earth.
  // The rock's outline is the floor's grown by DEEP, roughened by scattered shards.
  const [mw, mh] = [w * K, h * K];
  const [rough, rg] = canvas(mw, mh);
  rg.fillStyle = rg.strokeStyle = '#fff';
  rg.lineJoin = 'round';
  rg.lineWidth = DEEP * 2 * K - 3;
  trace(rg, K, solids ?? walls);
  rg.fill('evenodd');
  rg.stroke();
  for (const p of solids ?? walls) {
    for (let i = 0; i < p.length; i++) {
      const [a, b] = [p[i], p[(i + 1) % p.length]];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = R() * 0.5; s < l; s += span(R, 0.5, 1.1)) {
        // (Out on the rock's far edge; one on the floor's side only covers floor.)
        const f = s / l;
        const side = [-(b.z - a.z) / l, (b.x - a.x) / l];
        const d = DEEP * span(R, 0.8, 0.88);
        poly(rg, shard(R, (a.x + (b.x - a.x) * f + side[0] * d + pad) * K, (a.z + (b.z - a.z) * f + side[1] * d + pad) * K, span(R, 0.35, 0.7) * K, span(R, 0.12, 0.17) * K, Math.atan2(b.z - a.z, b.x - a.x), 5));
        rg.fill();
      }
    }
  }
  const solid = rg.getImageData(0, 0, mw, mh).data;
  const [floor, fg] = canvas(mw, mh);
  fg.fillStyle = '#fff';
  trace(fg, K, walls);
  fg.fill('evenodd');
  const open = fg.getImageData(0, 0, mw, mh).data;
  // Specks of earth shut in by the rock are rock.
  const out = new Uint8Array(mw * mh);
  const queue = [0];
  out[0] = 1;
  while (queue.length) {
    const i = queue.pop();
    const c = i % mw;
    for (const j of [c ? i - 1 : -1, c < mw - 1 ? i + 1 : -1, i - mw, i + mw]) if (j >= 0 && j < out.length && !out[j] && solid[j * 4 + 3] < 128) { out[j] = 1; queue.push(j); }
  }
  const isRock = (x, y) => {
    const i = Math.floor(y * K) * mw + Math.floor(x * K);
    return !out[i] && open[i * 4 + 3] < 128;
  };

  // The blocks: seeds scattered over the rock, never close together.
  const seeds = [];
  const all = [];
  for (let y = 0; y < h; y += 0.22) for (let x = 0; x < w; x += 0.22) all.push([x + R() * 0.22, y + R() * 0.22]);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  let rockCells = 0;
  for (const [x, y] of all) {
    if (!isRock(x, y)) continue;
    rockCells++;
    const gap = V.blocks * span(R, 0.72, 1.3);
    if (seeds.every(([a, b]) => Math.hypot(a / u - x, b / u - y) > gap)) seeds.push([x * u, y * u]);
  }
  const [cap, g] = canvas(W, H);
  g.fillStyle = css(rgb(V.rock));
  g.fillRect(0, 0, W, H);
  const { cells, edges } = fracture(seeds, 1.9 * u, R, u);
  for (const cell of cells) block(g, cell, ROCK, R, u, V.relief);
  for (const { line, len } of edges) {
    if (len < 0.1 * u) continue;
    const hair = R() < V.hairline;
    crack(g, line, (hair ? span(R, 0.008, 0.015) : span(R, 0.022, 0.05)) * u, R, ROCK, hair ? 0.6 : 0.92);
    // Now and then it forks off into a block and dies away.
    if (R() < 0.3) {
      const [x, y] = line[Math.floor(line.length / 2)];
      let a = R() * 6.28;
      const fork = [[x, y]];
      for (let k = 0; k < 3; k++) {
        const [px, py] = fork[k];
        fork.push([px + Math.cos(a) * span(R, 0.1, 0.22) * u, py + Math.sin(a) * span(R, 0.1, 0.22) * u]);
        a += (R() - 0.5) * 1.3;
      }
      crack(g, fork, 0.014 * u, R, ROCK, 0.65);
    }
  }
  // The edges over the floor: worn light in broken runs where they face the
  // light, dark where they don't.
  for (const p of solids ? [...solids, ...walls] : walls) {
    let run = 0;
    let on = false;
    let deep = 0;
    for (let i = 0; i < p.length; i++) {
      const [a, b] = [p[i], p[(i + 1) % p.length]];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      const [nx, nz] = [-(b.z - a.z) / l, (b.x - a.x) / l]; // into the rock
      for (let s = 0; s < l; s += 0.08) {
        if (run-- <= 0) {
          on = R() < 0.72;
          run = 2 + Math.floor(R() * 9);
          deep = span(R, 0.025, 0.085);
        }
        const e = Math.min(l, s + 0.085);
        const pt = (t, d) => [(a.x + ((b.x - a.x) * t) / l + nx * d + pad) * u, (a.z + ((b.z - a.z) * t) / l + nz * d + pad) * u];
        const lit = -nx * LIGHT[0] - nz * LIGHT[1];
        if (on) {
          poly(g, [pt(s, -0.03), pt(e, -0.03), pt(e, deep * span(R, 0.7, 1.15)), pt(s, deep)]);
          g.fillStyle = lit > -0.1 ? css(rgb(V.rockLight), 0.55) : css(lum(ROCK, 0.72), 0.5);
          g.fill();
        }
      }
    }
  }

  // Cobwebs: at the thickest rock first (bends and junctions), then anywhere.
  const depthAt = (x, y) => {
    let d = 0;
    while (d < 1.6) {
      d += 0.1;
      for (let k = 0; k < 8; k++) if (!isRock(x + Math.cos(k * 0.785) * d, y + Math.sin(k * 0.785) * d)) return d;
    }
    return d;
  };
  const spots = all.filter(([x, y]) => isRock(x, y)).slice(0, 700).map(([x, y]) => ({ x, y, deep: depthAt(x, y) })).map((s) => ({ ...s, d: s.deep + R() * 0.45 })).sort((a, b) => b.d - a.d);
  const webs = [];
  const want = Math.max(3, Math.round((rockCells * 0.22 * 0.22) / V.webEvery));
  for (const s of spots) {
    if (webs.length >= want) break;
    if (webs.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < V.webApart * span(R, 0.8, 1.5))) continue;
    // Hung from the rock's edge nearest it, fanning in across the top.
    let best = null;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 6.283;
      let d = 0;
      while (d < 1.5 && isRock(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d)) d += 0.05;
      const score = d + R() * 0.25;
      if (!best || score < best.score) best = { a, d, score };
    }
    const from = [s.x + Math.cos(best.a) * best.d, s.y + Math.sin(best.a) * best.d];
    webs.push({ x: s.x, y: s.y });
    web(g, from[0] * u, from[1] * u, best.a + Math.PI + (R() - 0.5) * 0.7, Math.min(span(R, ...V.webSize), s.deep * 2.1) * u, R, u);
  }

  // Past the rock: its outer face, folded down off its edge and darkening,
  // then the earth.
  const [m, mg] = canvas(mw, mh);
  const img = mg.createImageData(mw, mh);
  out.forEach((v, i) => (img.data[i * 4 + 3] = v ? 0 : 255));
  mg.putImageData(img, 0, 0);
  const spread = (tiles) => {
    const [c, cg] = canvas(W, H);
    cg.filter = `blur(${tiles * u}px)`;
    cg.drawImage(m, 0, 0, W, H);
    return cg.getImageData(0, 0, W, H).data;
  };
  const edge = spread(0.05);
  const near = spread(0.32);
  const [under, ug] = canvas(W, H);
  const earth = beyondOnce();
  const pattern = ug.createPattern(earth, 'repeat');
  pattern.setTransform(new DOMMatrix().translate(pad * u, pad * u).scale((V.earthTiles * u) / earth.width));
  ug.fillStyle = pattern;
  ug.fillRect(0, 0, W, H);
  const e = ug.getImageData(0, 0, W, H).data;
  const px = g.getImageData(0, 0, W, H);
  const d = px.data;
  const face = V.outerFace * u;
  const [side, dark] = [rgb(V.rockFace), rgb(V.rockShadow)];
  for (let x = 0; x < W; x++) {
    let last = -1e4; // the last row of rock above
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      const rock = Math.max(0, Math.min(1, (edge[i + 3] / 255 - 0.5) * 6 + 0.5));
      if (rock >= 1) { last = y; continue; }
      const f = (y - last) / face;
      let c;
      if (f < 1) {
        const j = (Math.max(0, Math.round(last - (y - last) * 0.8)) * W + x) * 4; // the top's pattern, folded over
        const k = f ** 1.2 * 0.85;
        c = [0, 1, 2].map((n) => ((side[n] * d[j + n]) / ROCK[n]) * (1 - k) + dark[n] * 0.6 * k);
      } else {
        const k = 1 - 0.78 * Math.min(1, (near[i + 3] / 255) * 1.5 + Math.max(0, 1 - (f - 1) * 1.1) * 0.5);
        c = [e[i] * k, e[i + 1] * k, e[i + 2] * k];
      }
      for (let n = 0; n < 3; n++) d[i + n] = d[i + n] * rock + c[n] * (1 - rock);
    }
  }
  g.putImageData(px, 0, 0);
  return { cap, moss: null, pad, pxPerTile: u };
}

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

/** The same as a texture, with where it lies (textures.setLevelMaps). */
export function levelMaps(level, walls, solids) {
  const { cap, pad } = levelCanvases(level, walls, solids);
  const t = toTexture(cap, { repeat: false, color: true });
  t.flipY = false;
  return { cap: t, moss: null, rect: [-pad, -pad, 1 / (level.width + pad * 2), 1 / (level.height + pad * 2)] };
}
