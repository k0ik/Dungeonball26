// Sight areas drawn on the floor (design doc: Sight areas): for each enemy, a
// fan of triangles out to its reach in each direction (sight.js sightReach),
// in translucent red, all in one mesh rebuilt only when they change.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const Y = 0.011; // on the floor, under the aim marks

export function createSightView() {
  const R = CONFIG.render;
  const material = new THREE.MeshBasicMaterial({ color: R.sightAreaColor, transparent: true, opacity: R.sightAreaOpacity, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1;

  return {
    object: mesh,
    hide() {
      mesh.visible = false;
    },
    /** Show these areas: [{ x, z, reach: [distance per direction] }]. */
    show(areas) {
      const pos = [];
      for (const { x, z, reach } of areas) {
        const n = reach.length;
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI * 2;
          const a1 = ((i + 1) / n) * Math.PI * 2;
          const d0 = reach[i];
          const d1 = reach[(i + 1) % n];
          pos.push(x, Y, z, x + Math.cos(a1) * d1, Y, z + Math.sin(a1) * d1, x + Math.cos(a0) * d0, Y, z + Math.sin(a0) * d0);
        }
      }
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BufferGeometry();
      mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      mesh.visible = pos.length > 0;
    },
  };
}
