// Dashed, slowly turning ring on the floor around a ball, marking whose turn
// it is: green around the hero while you can shoot, red around the enemy
// that's about to move (and while it moves).

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const A = CONFIG.aim;
const Y = 0.02; // just above the floor

export function createTurnRing(color, spin = A.turnRingSpin) {
  const ring = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: A.turnRingOpacity, depthWrite: false });
  const slot = (Math.PI * 2) / A.turnRingDashes;
  for (let i = 0; i < A.turnRingDashes; i++) {
    const geo = new THREE.RingGeometry(
      A.cancelRadius - A.turnRingWidth / 2,
      A.cancelRadius + A.turnRingWidth / 2,
      8,
      1,
      i * slot,
      slot * A.turnRingDashFill,
    ).rotateX(-Math.PI / 2);
    ring.add(new THREE.Mesh(geo, material));
  }
  ring.position.y = Y;
  ring.visible = false;

  return {
    object: ring,
    /** Show it around `ball`, turning a little each frame (unless `still`), in `tint` (or its own colour). */
    show(ball, dt, { tint = null, still = false } = {}) {
      ring.visible = true;
      ring.position.x = ball.x;
      ring.position.z = ball.z;
      if (!still) ring.rotation.y -= spin * dt;
      material.color.setHex(tint ?? color);
    },
    hide() {
      ring.visible = false;
    },
  };
}
