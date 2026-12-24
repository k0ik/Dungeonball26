// The shadows things cast on the floor (balls, enemies, barrels, chests,
// pickups), worked out rather than painted: for each spot on the floor, how
// much of a soft sun overhead the shape hides, and how much of the
// open sky. So they're soft, darkest where a thing touches the floor, and
// spread and fade away from it. One small texture per shape, shared.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const S = CONFIG.render.floorShadow;
const materials = new Map(); // shape -> { material, half }

// Directions to test, as the floor distance covered per tile of height: a
// disc of sun (evenly spread, a sunflower's pattern), and the sky, more of
// it from straight above, as light falls on a floor.
const GOLD = Math.PI * (3 - Math.sqrt(5));
const sun = Array.from({ length: S.sunRays }, (_, i) => {
  const r = S.sunSize * Math.sqrt((i + 0.5) / S.sunRays);
  return [-S.fall[0] + Math.cos(i * GOLD) * r, -S.fall[1] + Math.sin(i * GOLD) * r];
});
const sky = Array.from({ length: S.skyRays }, (_, i) => {
  const s = Math.sqrt((i + 0.5) / S.skyRays); // the sine of its angle from straight up
  const t = s / Math.sqrt(1 - s * s);
  return [Math.cos(i * GOLD) * t, Math.sin(i * GOLD) * t];
});

/** How near the origin a segment from (x, z) along (dx, dz) passes, squared. */
function nearest(x, z, dx, dz) {
  const l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, -(x * dx + z * dz) / l)) : 0;
  return (x + dx * t) ** 2 + (z + dz * t) ** 2;
}

/** Whether a ray from floor spot (x, z), leaning (a, b) per tile of height, hits the shape. */
const HITS = {
  // A ball of radius r resting on the floor.
  ball: ({ r }, x, z, a, b) => {
    const n = a * a + b * b + 1;
    const t = Math.max(0, (r - x * a - z * b) / n);
    return (x + a * t) ** 2 + (z + b * t) ** 2 + (t - r) ** 2 < r * r;
  },
  // An upright drum, radius r, h tall.
  drum: ({ r, h }, x, z, a, b) => nearest(x, z, a * h, b * h) < r * r,
  // A box, half-sizes hx and hz, h tall.
  box: ({ hx, hz, h }, x, z, a, b) => {
    let t0 = 0;
    let t1 = h;
    for (const [p, d, e] of [[x, a, hx], [z, b, hz]]) {
      if (Math.abs(d) < 1e-9) {
        if (Math.abs(p) > e) return false;
        continue;
      }
      const u = (-e - p) / d;
      const v = (e - p) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    return t0 < t1;
  },
  // Something small floating at height y, seen from above as an oval.
  oval: ({ hx, hz, y }, x, z, a, b) => ((x + a * y) / hx) ** 2 + ((z + b * y) / hz) ** 2 < 1,
};

function cast(kind, shape) {
  const key = kind + Object.values(shape).map((v) => v.toFixed(2)).join();
  if (materials.has(key)) return materials.get(key);
  const wide = Math.max(shape.r ?? 0, shape.hx ?? 0, shape.hz ?? 0);
  const tall = kind === 'ball' ? shape.r * 2 : shape.h ?? shape.y;
  const floats = kind === 'oval'; // it turns, so its fall is added as it's placed (see itemsView)
  const half = wide + tall * (floats ? 0.5 : Math.hypot(...S.fall) + S.sunSize) + 0.15;
  const px = Math.ceil(half * 2 * 48);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const g = canvas.getContext('2d');
  const img = g.createImageData(px, px);
  const hit = HITS[kind];
  const hidden = (rays, x, z) => {
    let n = 0;
    for (const [a, b] of rays) if (hit(shape, x, z, a, b)) n++;
    return n / rays.length;
  };
  const [fa, fb] = floats ? S.fall : [0, 0];
  const rays = floats ? sun.map(([a, b]) => [(a + fa) * S.itemSoft, (b + fb) * S.itemSoft]) : sun;
  for (let r = 0; r < px; r++) {
    for (let c = 0; c < px; c++) {
      const x = ((c + 0.5) / px * 2 - 1) * half;
      const z = ((r + 0.5) / px * 2 - 1) * half;
      const dark = S.sun * hidden(rays, x, z) + S.sky * hidden(sky, x, z);
      // (Faded out before the texture's edge, which the sky's part reaches.)
      const rim = Math.min(1, (1 - Math.max(Math.abs(x), Math.abs(z)) / half) * 5);
      img.data[(r * px + c) * 4 + 3] = 255 * Math.min(0.85, dark * (floats ? S.itemDark : 1)) * rim;
    }
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.userData.keep = true; // shared: never disposed (dispose.js)
  const material = new THREE.MeshBasicMaterial({ map, color: S.color, transparent: true, depthWrite: false });
  material.userData.keep = true;
  const made = { material, half };
  materials.set(key, made);
  return made;
}

/** A shape's shadow, to lie on the floor under it: see HITS for the kinds. */
export function floorShadow(kind, shape) {
  const { material, half } = cast(kind, shape);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-Math.PI / 2), material);
  mesh.position.y = 0.005;
  mesh.renderOrder = -1; // under every other mark on the floor
  return mesh;
}
