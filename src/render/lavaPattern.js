// The lava's surface (design doc: Lava pit), your pick from the contact sheet
// of noise experiments (number 10): derivative-damped fBm, "eroded" noise.
// Each octave of Perlin noise is damped where the octaves before it are
// steep, which gives smooth, lobed, organic shapes: cooling crust in
// irregular regions with liquid lava between, no facets, no outlines.
//
// The field runs through a colour ramp: charcoal and dark reddish brown
// crust (mottled), deep red at its edge, then saturated orange, golden
// yellow only deep in the widest lava. The threshold is set from the
// field's own distribution so that `molten` of the surface is liquid.
//
// It's periodic (it tiles seamlessly) and covers `span` texture periods of
// the original experiment, so it repeats only every few lava pools. Pure,
// with no browser dependency, so it can be rendered outside the game too.

const DEFAULTS = {
  size: 1024, // px
  span: 4, // the experiment's tile, repeated this many times across (with fresh noise, not copies)
  freq: 5, // base noise periods per experiment tile (the feature scale)
  octaves: 6,
  damping: 1.5, // how strongly steep earlier octaves damp later ones
  molten: 0.3, // share of the surface that's liquid
  edge: 0.02, // the crust's edge softness (share of the field's spread)
  lavaDepth: 0.2, // how quickly liquid heats from the edge to its middle (same units)
  seed: 1234,
  detailSeed: 987,
};

function makePerlin(seed) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const gx = new Float64Array(256);
  const gy = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const a = rand() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const out = { v: 0, dx: 0, dy: 0 };
  /**
   * Periodic Perlin noise at (x, y) in lattice units, repeating every
   * `period`; sets out.v (about -1..1) and its gradient out.dx, out.dy.
   */
  return (x, y, period) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const h = (i, j) => perm[(perm[(((i % period) + period) % period) & 255] + (((j % period) + period) % period)) & 255];
    const a = h(xi, yi);
    const b = h(xi + 1, yi);
    const c = h(xi, yi + 1);
    const d = h(xi + 1, yi + 1);
    const va = gx[a] * fx + gy[a] * fy;
    const vb = gx[b] * (fx - 1) + gy[b] * fy;
    const vc = gx[c] * fx + gy[c] * (fy - 1);
    const vd = gx[d] * (fx - 1) + gy[d] * (fy - 1);
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const du = 30 * fx * fx * (fx * (fx - 2) + 1);
    const dv = 30 * fy * fy * (fy * (fy - 2) + 1);
    const k = va - vb - vc + vd;
    out.v = 1.4 * (va + u * (vb - va) + v * (vc - va) + u * v * k);
    out.dx = 1.4 * (gx[a] + u * (gx[b] - gx[a]) + v * (gx[c] - gx[a]) + u * v * (gx[a] - gx[b] - gx[c] + gx[d]) + du * (vb - va + v * k));
    out.dy = 1.4 * (gy[a] + u * (gy[b] - gy[a]) + v * (gy[c] - gy[a]) + u * v * (gy[a] - gy[b] - gy[c] + gy[d]) + dv * (vc - va + u * k));
    return out;
  };
}

/** Plain fBm (value only) of a Perlin `noise`, at (u, v) in 0..1, base `freq` periods. */
function fbm(noise, u, v, freq, octaves) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let f = freq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(u * f, v * f, f).v;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

// The colour ramp: heat 0 (cold crust) .. 1 (hottest lava).
const RAMP = [
  [0.0, [26, 20, 19]], // charcoal
  [0.22, [62, 28, 22]], // dark reddish brown
  [0.4, [96, 30, 20]],
  [0.52, [140, 24, 12]], // deep red
  [0.7, [255, 106, 0]], // saturated orange
  [0.88, [255, 170, 30]],
  [1.0, [255, 205, 70]], // golden yellow
];
const clamp = (x) => Math.min(1, Math.max(0, x));

/** The lava as RGBA bytes (size × size × 4), tiling seamlessly; `molten` is the liquid share it came out at. */
export function lavaPixels(options = {}) {
  const O = { ...DEFAULTS, ...options };
  const N = O.size;
  const noise = makePerlin(O.seed);
  const detail = makePerlin(O.detailSeed);
  const base = O.freq * O.span; // periods across the whole texture
  // The field: derivative-damped fBm (high = crust).
  const F = new Float32Array(N * N);
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const u = (px + 0.5) / N;
      const v = (py + 0.5) / N;
      let sum = 0;
      let amp = 1;
      let f = base;
      let dx = 0;
      let dy = 0;
      for (let i = 0; i < O.octaves; i++) {
        const n = noise(u * f, v * f, f);
        dx += n.dx * amp;
        dy += n.dy * amp;
        sum += (amp * n.v) / (1 + (dx * dx + dy * dy) * O.damping);
        amp *= 0.5;
        f *= 2;
      }
      F[py * N + px] = sum;
    }
  }
  const sorted = Float32Array.from(F).sort();
  const q = (t) => sorted[Math.floor(t * (sorted.length - 1))];
  const thr = q(O.molten);
  const spread = q(0.9) - q(0.1) || 1;
  const edge = O.edge * spread;
  const lavaDepth = O.lavaDepth * spread;

  const out = new Uint8ClampedArray(N * N * 4);
  let molten = 0;
  for (let k = 0; k < N * N; k++) {
    const u = ((k % N) + 0.5) / N;
    const v = (Math.floor(k / N) + 0.5) / N;
    const d = F[k] - thr; // >0 crust
    const hf = fbm(detail, u, v, 24 * O.span, 3) * 0.5 + 0.5; // fine surface texture
    let h;
    if (d > edge) {
      // Crust: patches of charcoal and brown, warming toward its edge.
      const mott = fbm(detail, u + 0.31, v + 0.17, 10 * O.span, 3) * 0.5 + 0.5;
      const warm = clamp(1 - (d - edge) / (spread * 0.25));
      h = clamp(0.02 + 0.2 * mott + 0.1 * hf + 0.16 * warm * warm);
    } else if (d > -edge) {
      // Its edge: deep red.
      h = 0.42 + 0.22 * ((edge - d) / (2 * edge)) + 0.08 * (hf - 0.5);
    } else {
      // Liquid: saturated orange, golden yellow only deep in wide lava.
      molten++;
      const deep = clamp((-d - edge) / (lavaDepth * 2));
      h = clamp(0.6 + 0.4 * Math.pow(deep, 1.4) * (0.7 + 0.6 * hf));
    }
    let r = RAMP[RAMP.length - 1][1];
    let c = r;
    let t = 0;
    for (let i = 0; i < RAMP.length - 1; i++) {
      if (h <= RAMP[i + 1][0]) {
        r = RAMP[i][1];
        c = RAMP[i + 1][1];
        t = (h - RAMP[i][0]) / (RAMP[i + 1][0] - RAMP[i][0]);
        break;
      }
    }
    const i4 = k * 4;
    out[i4] = r[0] + (c[0] - r[0]) * t;
    out[i4 + 1] = r[1] + (c[1] - r[1]) * t;
    out[i4 + 2] = r[2] + (c[2] - r[2]) * t;
    out[i4 + 3] = 255;
  }
  return { data: out, size: N, molten: molten / (N * N) };
}
