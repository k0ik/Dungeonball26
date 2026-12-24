// The shadow under things standing on the floor (balls, enemies, barrels,
// chests), matching the one along the walls (textures.moonlit.contact): a
// tight, nearly black line round the foot, then a wide soft pool that falls a
// little away from the light. One small texture per footprint, shared.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const S = CONFIG.render.contactShadow;
const materials = new Map(); // footprint -> material

const ease = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function material(hx, hz, round) {
  const key = [hx, hz, round].map((v) => v.toFixed(2)).join();
  if (materials.has(key)) return materials.get(key);
  const ppt = 96;
  const w = Math.ceil((hx + S.reach) * 2 * ppt);
  const h = Math.ceil((hz + S.reach) * 2 * ppt);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  const img = g.createImageData(w, h);
  // How far a point is outside the footprint (a box with rounded corners).
  const out = (x, z) => {
    const dx = Math.abs(x) - hx + round;
    const dz = Math.abs(z) - hz + round;
    return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - round;
  };
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const x = (c + 0.5 - w / 2) / ppt;
      const z = (r + 0.5 - h / 2) / ppt;
      const tight = S.tight * (1 - ease(0, S.tightWidth, out(x, z)));
      const soft = S.soft * (1 - ease(-0.05, S.softWidth, out(x - S.fall[0], z - S.fall[1])));
      img.data[(r * w + c) * 4 + 3] = 255 * (1 - (1 - tight) * (1 - soft));
    }
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.userData.keep = true; // shared: never disposed (dispose.js)
  const m = new THREE.MeshBasicMaterial({ map, color: CONFIG.colors.shadow, transparent: true, depthWrite: false });
  m.userData.keep = true;
  materials.set(key, m);
  return m;
}

/** The contact shadow for a footprint `hx` by `hz` tiles either side of its middle, corners rounded by `round`. */
export function contactShadow(hx, hz = hx, round = Math.min(hx, hz)) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry((hx + S.reach) * 2, (hz + S.reach) * 2), material(hx, hz, round));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.005;
  mesh.renderOrder = -1; // under every other mark on the floor
  return mesh;
}

/** A ball's, `r` as wide as it's drawn. */
export const ballShadow = (r, spread = S.spread) => contactShadow(r + spread);
