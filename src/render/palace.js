// The Palace's look (design doc: Themes): rich, exact and a little sinister.
// Painted in the dungeon's manner (moonlit.js), but of made things:
//   - the floor: long walnut boards, each its own tone, with a fine grain;
//   - wall faces: aubergine wallpaper with grouped wine-magenta stripes,
//     over a dark walnut baseboard, under the edge of the cap;
//   - wall caps: limestone cut clean and even, laid along each level's real
//     wall outlines by the dungeon's own coping (moonlit.layCoping);
//   - past the walls: warm darkness.
// The textures carry their colour (textures.palace, sRGB); all drawn from
// fixed seeds, in world space, rows running with z.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { tileAt } from '../level.js';
import { rng, canvas, toTexture } from './textures.js';
import { rgb, css, lum, span, mod, poly, slab, walk, wrapped, shard, cached, flat, layCoping, paintCoping } from './moonlit.js';

const P = CONFIG.textures.palace;
const PERIOD = P.sideTiles / P.stripeGroups; // tiles from one group of stripes to the next

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Grain on a stretch of wood `w` × `h` px at (x, y), running along it (the caller clips). */
function grain(g, x, y, w, h, col, R, u, strength = 1) {
  // Broad changes of tone first, long and thin.
  for (let i = 0; i < 2 + (w / u) * 2.2; i++) {
    const l = span(R, 0.3, 1.1) * u;
    poly(g, shard(R, x + R() * w, y + R() * h, l, h * span(R, 0.1, 0.32), (R() - 0.5) * 0.03, 6));
    g.fillStyle = css(lum(col, R() < 0.5 ? span(R, 1.05, 1.2) : span(R, 0.8, 0.94)), 0.45 * strength);
    g.fill();
  }
  // Then fine lines, drifting together.
  const a = span(R, 0.03, 0.09) * h;
  const k = span(R, 0.6, 1.4) / u;
  const ph = R() * 6.28;
  const n = Math.max(3, Math.round(h / (0.05 * u)));
  for (let i = 0; i < n; i++) {
    const y0 = y + ((i + span(R, 0.15, 0.85)) / n) * h;
    let from = x + (R() - 0.3) * w * 0.5;
    while (from < x + w) {
      const to = Math.min(x + w, from + span(R, 0.5, 2.2) * u);
      g.beginPath();
      for (let s = from; s <= to; s += 0.12 * u) g.lineTo(s, y0 + Math.sin(s * k + ph + i * 0.25) * a);
      g.strokeStyle = css(lum(col, R() < 0.75 ? 0.62 : 1.35), span(R, 0.16, 0.34) * strength);
      g.lineWidth = span(R, 0.006, 0.014) * u;
      g.stroke();
      from = to + span(R, 0.1, 0.7) * u;
    }
  }
}

/** A knot, with the grain bending round it. */
function knot(g, x, y, r, col) {
  for (const [k, c, a] of [[2.6, 0.78, 0.25], [1.9, 1.16, 0.28], [1.4, 0.66, 0.5], [0.95, 0.92, 0.7], [0.55, 0.42, 0.85]]) {
    g.beginPath();
    g.ellipse(x, y, r * k * 1.7, r * k * 0.62, 0.05, 0, 6.29);
    g.fillStyle = css(lum(col, c), a);
    g.fill();
  }
}

/** The floor: long narrow walnut boards, running across the table, their ends staggered. */
export function woodCanvas() {
  const px = P.floorPx;
  const u = px / P.floorTiles;
  const h = px / P.planks;
  const [c, g] = canvas(px, px);
  const R = rng(617);
  const [base, light, dark] = [rgb(P.wood), rgb(P.woodLight), rgb(P.woodDark)];
  let above = [];
  const boards = [];
  for (let r = 0; r < P.planks; r++) {
    const ws = [];
    let left = P.floorTiles;
    while (left > 1e-6) {
      let w = span(R, P.plankLength[0], P.plankLength[1]);
      if (left - w < P.plankLength[0]) w = left > P.plankLength[1] ? left / 2 : left;
      ws.push(w);
      left -= w;
    }
    // Start the row where its ends fall clear of the last two rows'.
    let best = [];
    let most = -1;
    for (let t = 0; t < 20; t++) {
      let x = R() * P.floorTiles;
      const ends = ws.map((w) => (x += w));
      const least = Math.min(...ends.flatMap((e) => above.map((o) => Math.abs(mod(e - o + P.floorTiles / 2, P.floorTiles) - P.floorTiles / 2))), 99);
      if (least > most) { most = least; best = ends; }
    }
    above = [...above.slice(-6), ...best].slice(-8);
    best.forEach((e, i) => boards.push({ x: (e - ws[i]) * u, y: r * h, w: ws[i] * u, seed: Math.floor(R() * 1e6) + 1, knot: false }));
  }
  for (let i = 0; i < P.knots; i++) boards[Math.floor(R() * boards.length)].knot = true;
  for (const b of boards) {
    wrapped(px, px, { x: mod(b.x, px), y: b.y, w: b.w, h: h - 0.01 }, (ox) => {
      const Q = rng(b.seed);
      const x = mod(b.x, px) + ox;
      const t = (Q() + Q()) / 2; // (mostly middling, a few far lighter or darker)
      const col = lum(t < 0.5 ? mix(base, dark, (0.5 - t) * 0.9) : mix(base, light, (t - 0.5) * 1.1), 1 + (Q() - 0.5) * P.plankTone);
      g.save();
      g.beginPath();
      g.rect(x, b.y, b.w, h);
      g.clip();
      g.fillStyle = css(col);
      g.fillRect(x, b.y, b.w, h);
      grain(g, x, b.y, b.w, h, col, Q, u);
      if (b.knot) knot(g, x + b.w * span(Q, 0.2, 0.8), b.y + h * span(Q, 0.35, 0.65), 0.045 * u, col);
      // Eased edges: a little light along the far one and the left end, shade along the near one.
      g.fillStyle = css(lum(col, 1.5), 0.4);
      g.fillRect(x, b.y + 0.012 * u, b.w, 0.014 * u);
      g.fillRect(x + 0.01 * u, b.y, 0.012 * u, h);
      g.fillStyle = css(lum(col, 0.5), 0.5);
      g.fillRect(x, b.y + h - 0.034 * u, b.w, 0.024 * u);
      g.fillStyle = css(rgb(P.seam), 0.9);
      g.fillRect(x, b.y + h - 0.013 * u, b.w, 0.014 * u);
      g.fillRect(x, b.y, b.w, 0.009 * u);
      g.fillRect(x + b.w - 0.018 * u, b.y, 0.02 * u, h);
      g.restore();
    }, false);
  }
  return c;
}

/** The dark past the walls. */
function beyondCanvas() {
  const [c, g] = canvas(8, 8);
  g.fillStyle = css(rgb(P.beyond));
  g.fillRect(0, 0, 8, 8);
  return c;
}

/** Wallpaper `tiles` long and `h` px high, `u` px per tile: the ground, a faint weave, and the stripes. */
function paper(tiles, h, u, seed) {
  const W = Math.round(tiles * u);
  const [c, g] = canvas(W, h);
  const R = rng(seed);
  const base = rgb(P.paper);
  g.fillStyle = css(base);
  g.fillRect(0, 0, W, h);
  for (let x = 0; x < W; x += 2) {
    g.fillStyle = css(lum(base, R() < 0.5 ? 1.2 : 0.8), R() * 0.16);
    g.fillRect(x, 0, 2, h);
  }
  const stripe = rgb(P.paperStripe);
  for (let i = 0; i < tiles / PERIOD - 1e-6; i++) {
    for (let k = 0; k < P.stripes; k++) {
      const x = ((i + 0.5) * PERIOD + (k - (P.stripes - 1) / 2) * P.stripePitch - P.stripeWidth / 2) * u;
      const w = P.stripeWidth * u;
      g.fillStyle = css(lum(base, 0.6), 0.7);
      g.fillRect(x + w, 0, Math.max(1, 0.006 * u), h);
      g.fillStyle = css(lum(stripe, k % 3 ? 1 : 0.92));
      g.fillRect(x, 0, w, h);
    }
  }
  return c;
}

/** The wall faces: a full wall's strip below, a half-wall's above (as the dungeon's: see moonlit.faceCanvas). */
export function paperCanvas() {
  const u = P.sidePxPerTile;
  const W = P.sideTiles * u;
  const h = Math.round(CONFIG.render.wallHeight * u);
  const half = Math.round(h * CONFIG.render.halfWallShare);
  const [c, g] = canvas(W, h + half);
  const strip = (y0, H, seed, k) => {
    const [s, sg] = canvas(W, H);
    sg.drawImage(paper(P.sideTiles, H, u, seed), 0, 0);
    const lip = P.lip * h * k;
    const top = H - P.baseboard * h * k; // where the baseboard starts
    const band = (a, b, color, alpha = 1) => {
      sg.fillStyle = css(color, alpha);
      sg.fillRect(0, a, W, b - a);
    };
    // The cap's shadow on the paper, and the paper dimming a little downward.
    const shade = sg.createLinearGradient(0, lip, 0, top);
    shade.addColorStop(0, 'rgba(14,2,14,0.72)');
    shade.addColorStop(0.2, 'rgba(14,2,14,0.12)');
    shade.addColorStop(0.5, 'rgba(14,2,14,0)');
    shade.addColorStop(1, 'rgba(14,2,14,0.34)');
    sg.fillStyle = shade;
    sg.fillRect(0, lip, W, top - lip);
    // The cap's edge.
    const stone = rgb(P.stone);
    band(0, lip, lum(stone, 0.8));
    band(0, lip * 0.22, lum(stone, 1.02));
    band(lip * 0.78, lip, lum(stone, 0.58));
    // The baseboard: a rounded bead, a groove, then the board, standing on a thin plinth.
    const wood = rgb(P.board);
    const B = H - top;
    const Q = rng(seed + 7);
    band(top - 0.016 * u, top, [14, 3, 12], 0.6);
    band(top, H, wood);
    sg.save();
    sg.beginPath();
    sg.rect(0, top, W, B);
    sg.clip();
    for (let x = 0; x < W; x += 2 * u) grain(sg, x, top + B * 0.3, 2 * u, B * 0.5, wood, Q, u, 0.7);
    sg.restore();
    band(top, top + B * 0.2, lum(wood, 1.3));
    band(top + B * 0.03, top + B * 0.1, lum(wood, 2));
    band(top + B * 0.2, top + B * 0.28, lum(wood, 0.45));
    band(top + B * 0.28, top + B * 0.32, lum(wood, 1.45), 0.8);
    band(top + B * 0.78, top + B * 0.83, lum(wood, 0.5));
    band(top + B * 0.83, top + B * 0.88, lum(wood, 1.4), 0.8);
    band(top + B * 0.88, H, lum(wood, 0.8));
    g.drawImage(s, 0, y0);
  };
  strip(half, h, 641, 1);
  strip(0, half, 653, 0.6);
  return c;
}

export const woodTexture = cached(() => flat(woodCanvas(), P.floorTiles));
export const beyondTexture = cached(() => flat(beyondCanvas(), 1));
export const paperTexture = cached(() => {
  const t = toTexture(paperCanvas(), { color: true });
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.userData.tiles = P.sideTiles;
  t.userData.walls = 1 + CONFIG.render.halfWallShare;
  return t;
});

/**
 * Gold for the props' fittings: deep amber below, rising to a bright band and
 * easing off again, wrapped once over each face (v up it), so every fitting
 * has its own shine. A hoop's also has flat angled planes round it, like
 * hand-beaten metal; a flat fitting's, one broad slanting sheen.
 */
const gilt = (beaten) => {
  const [c, g] = canvas(256, 128);
  const R = rng(677);
  const { gold, goldLight, goldDark } = P.props;
  const ramp = g.createLinearGradient(0, 128, 0, 0);
  for (const [at, col] of [[0, goldDark], [0.3, gold], [0.52, gold], [0.66, goldLight], [0.78, goldLight], [0.9, gold], [1, gold]]) ramp.addColorStop(at, css(rgb(col)));
  g.fillStyle = ramp;
  g.fillRect(0, 0, 256, 128);
  let x = beaten ? 0 : 256;
  let lit = false;
  if (!beaten) {
    for (const [a, b, alpha] of [[70, 120, 0.3], [132, 146, 0.22]]) {
      poly(g, [[a + 40, 0], [b + 40, 0], [b, 128], [a, 128]]);
      g.fillStyle = css(rgb(goldLight), alpha);
      g.fill();
    }
  }
  while (x < 256) {
    const w = Math.min(256 - x, span(R, 14, 34));
    const k = x + w >= 255 ? 0 : (R() - 0.5) * 10;
    poly(g, [[x, 0], [x + w, 0], [x + w + k, 128], [x, 128]]);
    g.fillStyle = css(rgb(lit ? goldLight : goldDark), span(R, 0.1, 0.24));
    g.fill();
    lit = !lit;
    x += w;
  }
  const t = toTexture(c, { color: true });
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
};
export const hoopGold = cached(() => gilt(true));
export const plateGold = cached(() => gilt(false));

/** One dressed stone: broad faint planes, and an even, softly eased edge all round. */
function dressed(g, pts, col, R, u) {
  slab(g, pts, col, R, u, { relief: 0, facet: 0.028 });
  g.save();
  poly(g, pts);
  g.clip();
  // The bevel, a step at a time so it's soft: lit where it faces the light.
  const ring = walk(pts, 0.06 * u);
  const n = ring.length;
  for (const [w, a] of [[0.075, 0.2], [0.048, 0.35], [0.024, 0.5]]) {
    for (let i = 0; i < n; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % n];
      const d = p[2] * -0.5 + p[3] * -0.87;
      poly(g, [[p[0] + p[2] * 2, p[1] + p[3] * 2], [q[0] + p[2] * 2, q[1] + p[3] * 2], [q[0] - q[2] * w * u, q[1] - q[3] * w * u], [p[0] - p[2] * w * u, p[1] - p[3] * w * u]]);
      g.fillStyle = css(lum(col, d > 0 ? 1 + 0.2 * d : 1 + 0.42 * d), a);
      g.fill();
    }
  }
  g.restore();
}

/**
 * Trim the caps' outer edge to a clean curve, and draw what's past it: the
 * walls' outer face where their backs look down the screen (papered and
 * boarded like the inside), then the dark. `out` marks the cells outside
 * (moonlit.layCoping).
 */
function trim(cap, g, out, u, pad) {
  const [W, H] = [cap.width, cap.height];
  // The marked cells, enlarged and blurred: the walls' edge is where they're half dark.
  const [m, mg] = canvas(out.w, out.h);
  const img = mg.createImageData(out.w, out.h);
  out.cells.forEach((v, i) => (img.data[i * 4 + 3] = v ? 0 : 255));
  mg.putImageData(img, 0, 0);
  const spread = (tiles) => {
    const [c, cg] = canvas(W, H);
    cg.filter = `blur(${tiles * u}px)`;
    const k = u / out.perTile;
    cg.drawImage(m, (pad - out.margin) * u, (pad - out.margin) * u, out.w * k, out.h * k);
    return cg.getImageData(0, 0, W, H).data;
  };
  const edge = spread(0.17);
  const near = spread(0.3);
  const face = Math.round(P.outerFace * u);
  const papered = paper(P.sideTiles, 1, u, 641);
  const row = papered.getContext('2d').getImageData(0, 0, papered.width, 1).data;
  const [stone, wood, beyond] = [rgb(P.stone), rgb(P.board), rgb(P.beyond)];
  const px = g.getImageData(0, 0, W, H);
  const d = px.data;
  for (let x = 0; x < W; x++) {
    const q = mod(x, papered.width) * 4;
    let down = 1e4; // px below the last wall
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      const wall = Math.max(0, Math.min(1, (edge[i + 3] / 255 - 0.5) * 0.17 * u * 2.5 + 0.5));
      if (wall >= 1) { down = 0; continue; }
      down = wall > 0 ? 1 - wall : down + 1;
      const f = down / face; // 0 at the cap, 1 at the foot
      const b = (f - 1 + P.baseboard) / P.baseboard; // down the baseboard
      let c;
      let k;
      if (f > 1) {
        c = beyond;
        k = 1 - 0.75 * Math.min(1, (near[i + 3] / 255) * 1.4 + Math.max(0, 1 - (down - face) / (0.3 * u)) * 0.6);
      } else if (f < P.lip) {
        c = stone;
        k = f < P.lip * 0.7 ? 0.74 : 0.5;
      } else if (b < 0) {
        c = [row[q], row[q + 1], row[q + 2]];
        k = f < P.lip * 2 ? 0.45 : 0.86 - 0.3 * f;
      } else {
        c = wood;
        k = b < 0.22 ? 1.5 : b < 0.32 ? 0.45 : b > 0.85 ? 0.55 : 0.85;
      }
      for (let n = 0; n < 3; n++) d[i + n] = d[i + n] * wall + c[n] * k * (1 - wall);
    }
  }
  g.putImageData(px, 0, 0);
}

const COPE = { ...CONFIG.textures.moonlit, ...P.cope, capJoint: P.stoneJoint, stone: dressed };

/** A level's own wall tops (`walls` and `solids` as in moonlit.levelCanvases). Nothing grows here. */
export function levelCanvases(level, walls, solids = null) {
  const { width, height } = level;
  const pad = 1;
  const w = width + pad * 2;
  const h = height + pad * 2;
  const u = Math.floor(Math.min(P.capPxPerTile, Math.sqrt(P.capMaxPx / (w * h))));
  const [cap, g] = canvas(w * u, h * u);
  g.fillStyle = css(rgb(P.beyond));
  g.fillRect(0, 0, w * u, h * u);
  const R = rng(width * 131 + height * 17 + walls.length);
  const isWall = (half) => (c, r) => {
    const t = c < 0 || r < 0 || c >= width || r >= height ? 'wall' : tileAt(level, c, r);
    return t === 'wall' || (half && t === 'half');
  };
  const base = rgb(P.stone);
  if (solids) paintCoping(g, layCoping(solids, width, height, R, isWall(true), COPE), R, u, pad * u, base, false, COPE);
  const stones = layCoping(walls, width, height, R, isWall(false), COPE);
  paintCoping(g, stones, R, u, pad * u, base, false, COPE);
  trim(cap, g, stones.out, u, pad);
  return { cap, moss: null, pad, pxPerTile: u };
}

/** The same as a texture, with where it lies (textures.setLevelMaps). */
export function levelMaps(level, walls, solids) {
  const { cap, pad } = levelCanvases(level, walls, solids);
  const t = toTexture(cap, { repeat: false, color: true });
  t.flipY = false;
  return { cap: t, moss: null, rect: [-pad, -pad, 1 / (level.width + pad * 2), 1 / (level.height + pad * 2)] };
}
