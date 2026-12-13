// The lava's surface pattern (design doc: Lava pit), after your reference:
// irregular, rounded islands of dark crust floating in saturated molten
// lava. Pure, with no browser dependency, so it can also be rendered to an
// image outside the game (a preview) and unit tested.
//
// How: a periodic Voronoi diagram of jittered seeds, computed in a domain
// warped by periodic noise (so cell borders curve and wander), with each
// cell's distance-to-edge softened at the corners (a soft minimum) and then
// eroded by its own amount plus noise, so the cells shrink into separate,
// rounded islands. A global erosion offset is searched for so that a set
// share of the surface (moltenShare) is liquid. Crust is shaded with low-poly
// facets (a finer Voronoi, each facet tilted its own way) and a soft bevel
// toward its rim; lava runs from deep orange-red at the crust's edge to
// yellow in the middle of wide channels.
//
// Everything is periodic in both directions, so the image tiles seamlessly
// and the game can lay it by world position across any number of tiles.

const DEFAULTS = {
  size: 512, // px
  cells: 3, // crust cells per side (3 × 3 = 9 per tile of the texture)
  warp: 0.05, // domain warp strength (share of the texture)
  warpFreq: 3, // its noise frequency (whole periods per texture)
  round: 0.018, // corner rounding (soft minimum), share of the texture
  erodeMin: 0, // each cell's own erosion, share of the texture
  erodeMax: 0.07,
  edgeNoise: 0.014, // noise wobbling the crust's outline
  moltenShare: 0.3, // share of the surface that's liquid
  facets: 7, // facet cells per side
  bevel: 0.034, // the crust's bevelled side, share of the texture
  seed: 7,
};

function rng(seed) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Periodic value noise (period `period` lattice cells over the unit square), smooth, -1..1. */
function makeNoise(period, seed) {
  const rand = rng(seed);
  const grid = Array.from({ length: period * period }, () => rand() * 2 - 1);
  const at = (i, j) => grid[(((j % period) + period) % period) * period + (((i % period) + period) % period)];
  const fade = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x * period;
    const fy = y * period;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fade(fx - i);
    const v = fade(fy - j);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    return a + (b - a) * v;
  };
}
/** Fractal periodic noise: octaves at period, 2·period, 4·period. */
function makeFbm(period, seed) {
  const o = [makeNoise(period, seed), makeNoise(period * 2, seed + 11), makeNoise(period * 4, seed + 23)];
  return (x, y) => o[0](x, y) * 0.57 + o[1](x, y) * 0.29 + o[2](x, y) * 0.14;
}

/** Jittered seeds on an n × n grid over the unit square, with per-seed values. */
function jittered(n, rand, jitter = 0.8) {
  const seeds = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      seeds.push({ x: (i + 0.5 + (rand() - 0.5) * jitter) / n, y: (j + 0.5 + (rand() - 0.5) * jitter) / n, a: rand(), b: rand(), c: rand() });
    }
  }
  return seeds;
}

/** The seeds near (x, y) on a periodic n-grid, as images (positions shifted by whole periods to sit near it). */
function nearby(seeds, n, x, y, reach = 2) {
  const ci = Math.floor(x * n);
  const cj = Math.floor(y * n);
  const out = [];
  for (let dj = -reach; dj <= reach; dj++) {
    for (let di = -reach; di <= reach; di++) {
      const i = ci + di;
      const j = cj + dj;
      const wi = ((i % n) + n) % n;
      const wj = ((j % n) + n) % n;
      const s = seeds[wj * n + wi];
      out.push({ s, x: s.x + (i - wi) / n, y: s.y + (j - wj) / n });
    }
  }
  return out;
}

/**
 * The pattern as RGBA bytes (size × size × 4), plus `molten`, the share of
 * pixels that came out liquid.
 */
export function lavaPixels(options = {}) {
  const O = { ...DEFAULTS, ...options };
  const N = O.size;
  const rand = rng(O.seed);
  const cells = jittered(O.cells, rand, 1);
  for (const c of cells) c.erode = O.erodeMin + c.a * (O.erodeMax - O.erodeMin);
  const facets = jittered(O.facets, rand, 0.9);
  // Each facet tilts its own way (a low-poly face): a small random normal.
  for (const f of facets) {
    const ang = f.a * Math.PI * 2;
    const tilt = 0.12 + f.b * 0.28;
    f.nx = Math.cos(ang) * tilt;
    f.ny = Math.sin(ang) * tilt;
  }
  const warpX = makeFbm(O.warpFreq, O.seed + 101);
  const warpY = makeFbm(O.warpFreq, O.seed + 202);
  const wobble = makeFbm(O.warpFreq * 3, O.seed + 303);
  const streak = makeFbm(O.warpFreq * 4, O.seed + 404);

  // Pass 1: each pixel's crust field (positive inside crust before the global
  // offset), its cell, the edge direction and its facet.
  const field = new Float32Array(N * N);
  const cellOf = new Array(N * N);
  const dirX = new Float32Array(N * N);
  const dirY = new Float32Array(N * N);
  const facetOf = new Array(N * N);
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const u = (px + 0.5) / N;
      const v = (py + 0.5) / N;
      // The warped point (the warp is periodic, so this stays seamless).
      const x = u + O.warp * warpX(u, v);
      const y = v + O.warp * warpY(u, v);
      const near = nearby(cells, O.cells, ((x % 1) + 1) % 1, ((y % 1) + 1) % 1);
      // Shift the candidates by the whole periods the warp moved us.
      const sx = x - (((x % 1) + 1) % 1);
      const sy = y - (((y % 1) + 1) % 1);
      let best = null;
      let bd = Infinity;
      for (const c of near) {
        const d = Math.hypot(x - (c.x + sx), y - (c.y + sy));
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      // Distance to the cell's edge: a soft minimum of the bisectors.
      const qx = x - (best.x + sx);
      const qy = y - (best.y + sy);
      let soft = 0;
      let hard = Infinity;
      let ex = 0;
      let ey = 0;
      for (const c of near) {
        if (c === best) continue;
        const ax = c.x - best.x;
        const ay = c.y - best.y;
        const al = Math.hypot(ax, ay);
        const e = al / 2 - (qx * ax + qy * ay) / al;
        soft += Math.exp(-e / O.round);
        if (e < hard) {
          hard = e;
          ex = ax / al;
          ey = ay / al;
        }
      }
      const edge = Math.min(hard, -O.round * Math.log(soft));
      const k = py * N + px;
      field[k] = edge - best.s.erode - O.edgeNoise * wobble(u, v);
      cellOf[k] = best.s;
      dirX[k] = ex;
      dirY[k] = ey;
      // Its facet (unwarped, so facets are straight-edged, low-poly).
      const fn = nearby(facets, O.facets, u, v, 1);
      let fb = null;
      let fd = Infinity;
      for (const f of fn) {
        const d = Math.hypot(u - f.x, v - f.y);
        if (d < fd) {
          fd = d;
          fb = f.s;
        }
      }
      facetOf[k] = fb;
    }
  }
  // The global erosion that leaves moltenShare of the surface liquid.
  const sorted = Float32Array.from(field).sort();
  const offset = sorted[Math.floor(O.moltenShare * (N * N - 1))];

  // Pass 2: colour.
  const out = new Uint8ClampedArray(N * N * 4);
  let molten = 0;
  const L = { x: -0.62, y: -0.62, z: 0.48 }; // light from the upper left, above
  for (let k = 0; k < N * N; k++) {
    const px = k % N;
    const py = (k / N) | 0;
    const u = (px + 0.5) / N;
    const v = (py + 0.5) / N;
    const m = field[k] - offset; // >0 crust, <0 lava (share of the texture)
    let r;
    let g;
    let b;
    if (m < 0) {
      molten++;
      // Lava: deep orange-red at the crust's edge, orange, then yellow in
      // the middle of wide channels; faint streaks of flow.
      const depth = Math.min(1, -m / 0.1);
      const s = 0.5 + 0.5 * streak(u, v);
      const t = Math.min(1, depth * (0.75 + 0.5 * s));
      // red-orange (#d8380a) -> orange (#ff7a12) -> yellow (#ffc93a) -> pale yellow (#ffe680)
      const stops = [
        [0, 216, 56, 10],
        [0.3, 255, 122, 18],
        [0.7, 255, 201, 58],
        [1, 255, 230, 128],
      ];
      let a = stops[0];
      let c = stops[stops.length - 1];
      for (let i = 0; i < stops.length - 1; i++) {
        if (t >= stops[i][0] && t <= stops[i + 1][0]) {
          a = stops[i];
          c = stops[i + 1];
          break;
        }
      }
      const f = (t - a[0]) / (c[0] - a[0] || 1);
      r = a[1] + (c[1] - a[1]) * f;
      g = a[2] + (c[2] - a[2]) * f;
      b = a[3] + (c[3] - a[3]) * f;
    } else {
      // Crust: dark reddish brown, a tone per island; low-poly facets lit
      // from the upper left; a soft bevel down to the rim (the slope faces
      // out toward the lava, lit or shaded by which way it faces); and a
      // faint warm glow on the rim from the lava below.
      const cell = cellOf[k];
      const tone = 0.85 + cell.b * 0.3;
      const fct = facetOf[k];
      const bev = Math.max(0, 1 - m / O.bevel); // 1 at the rim, 0 inland
      // The bevel's slope faces out, away from the island (toward the edge it's near).
      // The outward direction: down the crust field's slope (periodic neighbours).
      const xl = py * N + ((px + N - 1) % N);
      const xr = py * N + ((px + 1) % N);
      const yu = ((py + N - 1) % N) * N + px;
      const yd = ((py + 1) % N) * N + px;
      let ox = field[xl] - field[xr];
      let oy = field[yu] - field[yd];
      const ol = Math.hypot(ox, oy) || 1;
      ox /= ol;
      oy /= ol;
      // A slab: a flat top, faintly faceted; round its edge a bevelled side,
      // bright where it faces the light (upper left), dark and thick where
      // it faces away (lower right).
      const facetLit = (fct.nx * L.x + fct.ny * L.y) / 0.4; // -1..1 roughly
      const top = 1 + 0.16 * facetLit;
      const facing = (ox * L.x + oy * L.y) / Math.hypot(L.x, L.y); // -1 away .. 1 toward the light
      const side = facing > 0 ? 1 + 0.5 * facing : 1 + 0.62 * facing;
      const sb = bev * bev * (3 - 2 * bev); // smooth: 0 on top, 1 at the rim
      const shade = top * (1 - sb) + side * 0.82 * sb;
      r = 96 * tone * shade;
      g = 38 * tone * shade;
      b = 30 * tone * shade;
      const rim = Math.max(0, 1 - m / 0.006);
      r += (230 - r) * 0.55 * rim * rim;
      g += (80 - g) * 0.55 * rim * rim;
      b += (20 - b) * 0.4 * rim * rim;
    }
    const i = k * 4;
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = 255;
  }
  return { data: out, size: N, molten: molten / (N * N) };
}
