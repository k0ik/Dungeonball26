// Squash and stretch (design doc: Effects): a ball squashes along the line of
// an impact and springs back, overshooting into a stretch and settling. A
// damped spring per ball; a Rubber's is loose, so it wobbles (render.squash).
//
// The deformation is along a horizontal world direction while the ball inside
// rolls freely: a pivot turned to the impact's line and scaled there, with an
// inner group turned back, so the ball's own rotation is untouched.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

/** A squash rig round a ball of radius `r` (`kind` picks its spring from render.squash). */
export function createSquash(r, kind = 'default') {
  const S = CONFIG.render.squash;
  const P = { ...S.default, ...(S[kind] ?? {}) };
  const pivot = new THREE.Group();
  pivot.position.y = r; // about the ball's middle
  const inner = new THREE.Group();
  inner.position.y = -r;
  pivot.add(inner);
  let s = 0; // >0 squashed along the line, <0 stretched
  let v = 0;
  let angle = 0;
  const omega = Math.sqrt(P.stiffness);
  function apply() {
    pivot.rotation.y = angle;
    inner.rotation.y = -angle;
    const across = 1 + s * 0.5; // (roughly keeping its volume)
    pivot.scale.set(1 - s, across, across);
  }
  return {
    object: pivot,
    inner,
    /** An impact along the line (nx, nz) at `speed` tiles/s. */
    hit(nx, nz, speed) {
      if (!S.on || !(speed > S.minSpeed)) return;
      const amount = Math.min(P.max, P.perSpeed * speed);
      // A new knock bigger than the wobble left takes over its line.
      if (amount > Math.abs(s) + Math.abs(v) / omega) {
        angle = Math.atan2(-nz, nx);
        s = Math.max(0, s);
        v = amount * omega;
      }
    },
    update(dt) {
      if (dt <= 0 || (s === 0 && v === 0)) return;
      const n = Math.ceil(dt / (1 / 240));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        v += (-P.stiffness * s - P.damping * v) * h;
        s += v * h;
      }
      s = THREE.MathUtils.clamp(s, -P.max, P.max);
      if (Math.abs(s) < 1e-4 && Math.abs(v) < 1e-3) s = v = 0;
      apply();
    },
    /** Current squash (debugging). */
    get amount() {
      return s;
    },
  };
}
