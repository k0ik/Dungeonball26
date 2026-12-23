// The dungeon's look, "Classic Cool Moonlit" (design doc: Themes): hand-hewn
// slate flagstones laid in staggered rows with dark recessed mortar, pale
// masonry wall caps, coursed stone faces, and a little moss in the joints
// and at the wall bases. Unlike the older grey "multiplier" textures, these
// carry their own colour (textures.moonlit, sRGB), so the theme tints them
// near white. All seamless, drawn once from a fixed seed, mapped in world
// space (userData.tiles: how many tiles each covers).

import { CONFIG } from '../config.js';
import { rng, canvas, toTexture } from './textures.js';

const M = CONFIG.textures.moonlit;

const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const css = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
const scale = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * k)));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const range = (rand, [a, b]) => a + (b - a) * rand();

/**
 * A stone's outline: a rectangle with its corners knocked off by different
 * amounts (now and then a deeper chip) and edges that wobble a little, as
 * if dressed by hand. Points in px.
 */
function outline(x, y, w, h, rand, chip) {
  const pts = [];
  const corners = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  const cut = () => chip * (0.5 + rand() * 0.9) * (rand() < 0.18 ? 1.9 : 1);
  for (let i = 0; i < 4; i++) {
    const [cx, cy] = corners[i];
    const [nx, ny] = corners[(i + 1) % 4];
    const [px, py] = corners[(i + 3) % 4];
    const lp = Math.hypot(px - cx, py - cy);
    const ln = Math.hypot(nx - cx, ny - cy);
    const a = Math.min(cut(), lp * 0.3);
    const b = Math.min(cut(), ln * 0.3);
    pts.push([cx + ((px - cx) / lp) * a, cy + ((py - cy) / lp) * a]);
    pts.push([cx + ((nx - cx) / ln) * b, cy + ((ny - cy) / ln) * b]);
    // The edge to the next corner bows in and out a touch.
    const k = Math.max(1, Math.round(ln / (chip * 5)));
    const perp = [-(ny - cy) / ln, (nx - cx) / ln];
    for (let t = 1; t < k; t++) {
      const f = t / k;
      const o = (rand() - 0.5) * chip * 0.45;
      pts.push([cx + (nx - cx) * f + perp[0] * o, cy + (ny - cy) * f + perp[1] * o]);
    }
  }
  return pts;
}

/** Trace a closed outline smoothly (rounding its cut corners), shifted by (dx, dy). */
function trace(g, pts, dx = 0, dy = 0) {
  const n = pts.length;
  const mid = (i) => {
    const a = pts[((i % n) + n) % n];
    const b = pts[(i + 1) % n];
    return [(a[0] + b[0]) / 2 + dx, (a[1] + b[1]) / 2 + dy];
  };
  g.beginPath();
  let m = mid(n - 1);
  g.moveTo(m[0], m[1]);
  for (let i = 0; i < n; i++) {
    m = mid(i);
    g.quadraticCurveTo(pts[i][0] + dx, pts[i][1] + dy, m[0], m[1]);
  }
  g.closePath();
}

/**
 * Paint one stone at (ox, oy) offset: a soft recess shadow in the mortar
 * below it, then its face: a darker bevel along the lower edge, a narrow
 * ragged highlight along the upper edge, and a few broad, faint mottles.
 */
function paintStone(g, s, ox, oy, P) {
  const b = P.bevel;
  g.fillStyle = css(P.recess, 0.55);
  trace(g, s.pts, ox + b * 0.25, oy + b * 0.7);
  g.fill();
  g.save();
  trace(g, s.pts, ox, oy);
  g.clip();
  g.fillStyle = css(scale(s.col, P.lowK));
  g.fillRect(s.x + ox - b, s.y + oy - b, s.w + b * 2, s.h + b * 2);
  g.save();
  trace(g, s.pts, ox, oy - b); // everything but the lower bevel...
  g.clip();
  g.fillStyle = css(scale(s.col, P.highK));
  g.fillRect(s.x + ox - b, s.y + oy - b, s.w + b * 2, s.h + b * 2);
  g.fillStyle = css(s.col);
  trace(g, s.jag, ox, oy + b * P.highShare); // ...and the upper one, ragged
  g.fill();
  g.restore();
  for (const m of s.mottles) {
    const gr = g.createRadialGradient(m.x + ox, m.y + oy, 0, m.x + ox, m.y + oy, m.r);
    gr.addColorStop(0, css(m.c, m.a));
    gr.addColorStop(1, css(m.c, 0));
    g.fillStyle = gr;
    g.fillRect(m.x + ox - m.r, m.y + oy - m.r, m.r * 2, m.r * 2);
  }
  for (const c of s.cracks) {
    g.strokeStyle = css(scale(s.col, 0.62), 0.55);
    g.lineWidth = P.crackPx;
    g.beginPath();
    c.forEach(([x, y], i) => (i ? g.lineTo(x + ox, y + oy) : g.moveTo(x + ox, y + oy)));
    g.stroke();
  }
  g.restore();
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

/**
 * Lay stones in staggered rows (running bond): rows of varying height
 * filling the canvas exactly, each row's joints shifted well clear of the
 * row above's. A few stones split into two smaller ones. Returns rects in px.
 */
function layRows(rand, W, H, ppt, rowTiles, stoneTiles, small = 0, rows = null) {
  const avg = (rowTiles[0] + rowTiles[1]) / 2;
  const n = rows ?? Math.max(1, Math.round(H / ppt / avg));
  const hs = Array.from({ length: n }, () => range(rand, rowTiles));
  const sum = hs.reduce((a, v) => a + v, 0);
  const rects = [];
  let y = 0;
  let prevJoints = [];
  for (let r = 0; r < n; r++) {
    const h = (hs[r] / sum) * H;
    // Stone lengths round the row (it wraps), the last one taking up the slack.
    const ws = [];
    let left = W;
    while (left > 0) {
      let w = range(rand, stoneTiles) * ppt;
      if (left - w < stoneTiles[0] * ppt * 0.6) w = left;
      ws.push(w);
      left -= w;
    }
    // Pick the start that keeps this row's joints furthest from the last row's.
    let best = 0;
    let bestGap = -1;
    for (let t = 0; t < 10; t++) {
      const off = rand() * W;
      let x = off;
      let gap = Infinity;
      for (const w of ws) {
        for (const j of prevJoints) {
          const d = Math.abs(((x - j + W * 1.5) % W) - W / 2);
          gap = Math.min(gap, W / 2 - d);
        }
        x += w;
      }
      if (gap > bestGap) {
        bestGap = gap;
        best = off;
      }
    }
    const joints = [];
    let x = best;
    for (const w of ws) {
      joints.push(x % W);
      if (rand() < small) {
        // Two smaller stones: side by side, or one above the other.
        if (rand() < 0.6 && w > stoneTiles[0] * ppt * 1.3) {
          const f = 0.4 + rand() * 0.2;
          rects.push({ x, y, w: w * f, h }, { x: x + w * f, y, w: w * (1 - f), h });
        } else {
          const f = 0.45 + rand() * 0.1;
          rects.push({ x, y, w, h: h * f }, { x, y: y + h * f, w, h: h * (1 - f) });
        }
      } else rects.push({ x, y, w, h });
      x += w;
    }
    prevJoints = joints;
    y += h;
  }
  // Keep every rect's left edge on the canvas (it wraps).
  for (const q of rects) q.x %= W;
  return rects;
}

/** Give each rect its stone: inset by the mortar, its outline, its own tone, mottles, cracks. */
function shapeStones(rand, rects, P) {
  return rects.map((q) => {
    const m = P.mortar / 2;
    const x = q.x + m;
    const y = q.y + m;
    const w = q.w - P.mortar;
    const h = q.h - P.mortar;
    const pts = outline(x, y, w, h, rand, P.chip);
    // The upper bevel's lower edge: the same outline, jostled up and down.
    const jag = pts.map(([px, py]) => [px, py + (rand() - 0.5) * P.bevel * 0.9]);
    // Broad, restrained variation: brighter or darker, a little bluer or greyer.
    const k = 1 + (rand() - 0.5) * 2 * P.tone;
    const hue = (rand() - 0.5) * P.hue;
    const col = scale([P.base[0] * (1 - hue), P.base[1], P.base[2] * (1 + hue)], k);
    const mottles = [];
    const nm = 2 + Math.floor(rand() * 3);
    for (let i = 0; i < nm; i++) {
      const r = Math.max(w, h) * (0.25 + rand() * 0.35);
      mottles.push({ x: x + rand() * w, y: y + rand() * h, r, c: rand() < 0.5 ? [0, 0, 0] : [255, 255, 255], a: P.mottle * (0.5 + rand() * 0.5) });
    }
    const cracks = [];
    if (rand() < P.cracks) {
      // A hairline from one edge partway in, wandering.
      let cx = x + w * (0.2 + rand() * 0.6);
      let cy = rand() < 0.5 ? y + 1 : y + h - 1;
      const dir = cy < y + h / 2 ? 1 : -1;
      const c = [[cx, cy]];
      const steps = 3 + Math.floor(rand() * 3);
      for (let i = 0; i < steps; i++) {
        cx += (rand() - 0.5) * w * 0.18;
        cy += dir * h * (0.1 + rand() * 0.12);
        c.push([cx, cy]);
      }
      cracks.push(c);
    }
    return { x, y, w, h, pts, jag, col, mottles, cracks };
  });
}

/**
 * A moss patch: a cluster of overlapping round blobs (a soft, scalloped
 * edge) in the shadow tone, lighter tufts on top. `stretch` draws it out
 * along a horizontal joint.
 */
function mossPatch(g, x, y, r, rand, stretch = 1, light = true) {
  const shadow = rgb(M.mossShadow);
  const moss = rgb(M.moss);
  const tuft = rgb(M.mossLight);
  const n = 5 + Math.floor(rand() * 7);
  const blobs = [];
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * r * 0.5;
    blobs.push([x + Math.cos(a) * d * stretch, y + Math.sin(a) * d * 0.7, r * (0.38 + rand() * 0.3)]);
  }
  g.fillStyle = css(shadow);
  for (const [bx, by, br] of blobs) {
    g.beginPath();
    g.arc(bx, by, br, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = css(moss);
  for (const [bx, by, br] of blobs) {
    if (rand() < 0.3) continue;
    g.beginPath();
    g.arc(bx - br * 0.15, by - br * 0.2, br * 0.62, 0, Math.PI * 2);
    g.fill();
  }
  if (!light) return;
  g.fillStyle = css(tuft);
  for (const [bx, by, br] of blobs) {
    if (rand() < 0.85) continue;
    g.beginPath();
    g.arc(bx - br * 0.3, by - br * 0.35, br * 0.28, 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * Paving: mortar, moss down in some joints, the stones, then a little moss
 * creeping back over their edges.
 */
function paving(seed, W, H, rects, P, mossCount, ppt) {
  const [c, g] = canvas(W, H);
  const rand = rng(seed);
  g.fillStyle = css(P.mortarCol);
  g.fillRect(0, 0, W, H);
  const stones = shapeStones(rand, rects, P);
  // Moss sits at joints: where stones' corners meet, spreading along the gaps.
  const spots = [];
  for (let i = 0; i < mossCount; i++) {
    const s = stones[Math.floor(rand() * stones.length)];
    const x = rand() < 0.5 ? s.x - P.mortar / 2 : s.x + s.w + P.mortar / 2;
    const y = rand() < 0.5 ? s.y - P.mortar / 2 : s.y + s.h + P.mortar / 2;
    spots.push({ x, y, r: ppt * (0.18 + rand() * 0.2), stretch: 1.2 + rand() * 1.6, seed: Math.floor(rand() * 1e6) });
  }
  const draw = (sp, k, light) => {
    const box = { x: sp.x - sp.r * sp.stretch * 1.4, y: sp.y - sp.r * 1.4, w: sp.r * sp.stretch * 2.8, h: sp.r * 2.8 };
    wrapped(W, H, box, (ox, oy) => mossPatch(g, sp.x + ox, sp.y + oy, sp.r * k, rng(sp.seed), sp.stretch, light));
  };
  for (const sp of spots) draw(sp, 1, false);
  for (const s of stones) wrapped(W, H, { x: s.x - P.bevel, y: s.y - P.bevel, w: s.w + P.bevel * 2, h: s.h + P.bevel * 2 }, (ox, oy) => paintStone(g, s, ox, oy, P));
  for (const sp of spots) if (rand() < 0.7) draw(sp, 0.55, true);
  return c;
}

const stoneStyle = (ppt, base, mortarCol, mortarTiles, extra = {}) => ({
  base: rgb(base),
  mortarCol: rgb(mortarCol),
  recess: scale(rgb(mortarCol), 0.6),
  mortar: mortarTiles * ppt,
  chip: ppt * 0.085,
  bevel: M.bevel * ppt,
  highShare: 0.45, // the highlight is this share of the bevel's depth
  highK: 1.28,
  lowK: 0.7,
  tone: M.tone,
  hue: 0.1,
  mottle: 0.05,
  cracks: 0,
  crackPx: 1.2,
  ...extra,
});

/** The floor: slate flagstones. */
let floorTex = null;
export function flagstoneTexture() {
  if (floorTex) return floorTex;
  const W = M.floorPx;
  const ppt = W / M.floorTiles;
  const rects = layRows(rng(101), W, W, ppt, M.rowTiles, M.stoneTiles, M.smallStones);
  const c = paving(103, W, W, rects, stoneStyle(ppt, M.floor, M.mortar, M.floorMortar), M.floorMoss, ppt);
  floorTex = toTexture(c, { color: true });
  floorTex.userData.tiles = M.floorTiles;
  return floorTex;
}

/** Wall and half-wall tops: the same masonry, pale, in bigger blocks, a few hairline cracks. */
let capTex = null;
export function capTexture() {
  if (capTex) return capTex;
  const W = M.capPx;
  const ppt = W / M.capTiles;
  const rects = layRows(rng(211), W, W, ppt, M.capRowTiles, M.capStoneTiles, 0.08);
  const P = stoneStyle(ppt, M.wallTop, M.capJoint, M.capMortar, { highK: 1.13, lowK: 0.8, cracks: 0.22, chip: ppt * 0.08, bevel: M.bevel * ppt * 1.2 });
  const c = paving(213, W, W, rects, P, M.capMoss, ppt);
  capTex = toTexture(c, { color: true });
  capTex.userData.tiles = M.capTiles;
  return capTex;
}

/**
 * Wall faces: two staggered courses of blocks a wall high, darker toward
 * the foot, moss gathered along the base and now and then up a joint.
 */
let faceTex = null;
export function faceTexture() {
  if (faceTex) return faceTex;
  const ppt = M.sidePxPerTile;
  const W = M.sideTiles * ppt;
  const H = Math.round(CONFIG.render.wallHeight * ppt);
  const rand = rng(307);
  const [c, g] = canvas(W, H);
  const P = stoneStyle(ppt, M.wallFront, M.faceMortar, M.sideMortar, { chip: ppt * 0.03, bevel: M.bevel * ppt * 0.6, highK: 1.22, lowK: 0.7, hue: 0.04 });
  g.fillStyle = css(P.mortarCol);
  g.fillRect(0, 0, W, H);
  const rects = layRows(rand, W, H, ppt, [1, 1], M.sideStoneTiles, 0, 2);
  const stones = shapeStones(rand, rects, P);
  for (const s of stones) wrapped(W, H, { x: s.x - P.bevel, y: s.y, w: s.w + P.bevel * 2, h: s.h }, (ox, oy) => paintStone(g, s, ox, oy, P), false);
  // The foot of the wall sits in shadow.
  const foot = g.createLinearGradient(0, H * 0.55, 0, H);
  foot.addColorStop(0, 'rgba(10,14,22,0)');
  foot.addColorStop(1, 'rgba(10,14,22,0.35)');
  g.fillStyle = foot;
  g.fillRect(0, 0, W, H);
  // Moss along the base, in irregular runs.
  let x = rand() * ppt;
  while (x < W) {
    const r = ppt * (0.05 + rand() * 0.07);
    const sp = { x, y: H - r * 0.2, r, seed: Math.floor(rand() * 1e6), stretch: 1.4 + rand() };
    wrapped(W, H, { x: x - r * 4, y: 0, w: r * 8, h: H }, (ox) => mossPatch(g, sp.x + ox, sp.y, sp.r, rng(sp.seed), sp.stretch), false);
    x += ppt * (0.3 + rand() * 1.1);
  }
  faceTex = toTexture(c, { color: true });
  faceTex.userData.tiles = M.sideTiles;
  return faceTex;
}

/**
 * Where moss gathers on the floor by the walls: a tiling map of soft
 * clustered blotches (4 tiles each way). The floor shader cuts it deeper
 * the nearer a wall is, so the patches have scalloped edges.
 */
let mossTex = null;
export function mossMaskTexture() {
  if (mossTex) return mossTex;
  const W = 256;
  const ppt = W / 4;
  const [c, g] = canvas(W, W);
  const rand = rng(401);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, W);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) {
    const cx = rand() * W;
    const cy = rand() * W;
    const spread = ppt * (0.25 + rand() * 0.5);
    const n = 6 + Math.floor(rand() * 8);
    for (let j = 0; j < n; j++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * spread;
      const x = cx + Math.cos(a) * d * 1.3;
      const y = cy + Math.sin(a) * d;
      const r = ppt * (0.1 + rand() * 0.14);
      wrapped(W, W, { x: x - r, y: y - r, w: r * 2, h: r * 2 }, (ox, oy) => {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, 'rgba(150,150,150,1)');
        gr.addColorStop(0.6, 'rgba(110,110,110,1)');
        gr.addColorStop(1, 'rgba(0,0,0,1)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        g.fill();
      });
    }
  }
  mossTex = toTexture(c);
  return mossTex;
}
