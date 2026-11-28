// Chase cam (design doc: Chase cam during your shot). A perspective camera
// that blends between two poses: the usual view (seen from far away with a
// narrow lens, so it looks just like the flat orthographic one) and a spot
// behind your ball, looking ahead of it. On release the blend runs up and
// the view swoops down behind the ball; once the shot is over it runs back
// down and the view swoops out to the usual one. The heading follows the
// ball's direction of travel, eased and with a capped turn rate, so a bounce
// swings the camera round rather than snapping it.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const K = CONFIG.camera;

export function createChaseCam() {
  const camera = new THREE.PerspectiveCamera(K.chaseFov, 9 / 16, 0.05, 200);
  let aspect = 9 / 16;
  let blend = 0; // 0: the usual view, 1: the chase
  const heading = { x: 0, z: -1 };
  const usualTarget = new THREE.Vector3();
  const look = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const dirChase = new THREE.Vector3();
  const chasePos = new THREE.Vector3();
  const chaseLook = new THREE.Vector3();
  const ballY = CONFIG.ball.diameter / 2;
  const ease = (t) => t * t * (3 - 2 * t);

  /** Turn the heading toward the ball's direction of travel. */
  function steer(ball, dt) {
    const speed = Math.hypot(ball.vx, ball.vz);
    if (speed < K.chaseMinSpeed) return;
    const want = Math.atan2(ball.vz, ball.vx);
    const have = Math.atan2(heading.z, heading.x);
    let turn = want - have;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // shortest way round
    const maxTurn = THREE.MathUtils.degToRad(K.chaseTurnRate) * dt;
    const step = THREE.MathUtils.clamp(turn * (1 - Math.exp(-K.chaseTurnEase * dt)), -maxTurn, maxTurn);
    heading.x = Math.cos(have + step);
    heading.z = Math.sin(have + step);
  }

  return {
    camera,
    /** How far into the chase the view is (0 to 1); above 0 it renders through `camera`. */
    get blend() {
      return blend;
    },
    setAspect(a) {
      aspect = a;
    },
    /** Snap back to the usual view (a level load or a respawn). */
    reset() {
      blend = 0;
    },
    /** Point the heading along the shot as it's fired. */
    launch(ball) {
      const speed = Math.hypot(ball.vx, ball.vz);
      if (speed > 0) {
        heading.x = ball.vx / speed;
        heading.z = ball.vz / speed;
      }
    },
    /**
     * Run the blend toward the chase while `active`, else back toward the
     * usual view, and place the camera. `rig` is the usual camera rig.
     */
    update(active, ball, rig, dt) {
      blend = active ? Math.min(1, blend + dt / K.chaseSwoopSeconds) : Math.max(0, blend - dt / K.chaseReturnSeconds);
      if (blend <= 0) return;
      if (active) steer(ball, dt);
      const e = ease(blend);
      // The usual view: its look point, direction and half-height.
      const usual = rig.camera;
      usualTarget.copy(usual.position).addScaledVector(rig.toCamera, -K.distance);
      const halfUsual = usual.top;
      // The chase: behind the ball, looking ahead of it.
      chasePos.set(ball.x - heading.x * K.chaseBack, ballY + K.chaseHeight, ball.z - heading.z * K.chaseBack);
      chaseLook.set(ball.x + heading.x * K.chaseAhead, ballY, ball.z + heading.z * K.chaseAhead);
      const chaseDist = chasePos.distanceTo(chaseLook);
      dirChase.subVectors(chasePos, chaseLook).normalize();
      // Across the screen is the narrow way: the vertical angle follows from the shape.
      const across = THREE.MathUtils.degToRad(K.chaseFov);
      const halfChase = chaseDist * (Math.tan(across / 2) / Math.min(1, aspect));
      // Blend the look point, the direction, the distance (on a log scale, so
      // the swoop moves evenly) and the framed height; the lens follows.
      look.lerpVectors(usualTarget, chaseLook, e);
      dir.copy(rig.toCamera).lerp(dirChase, e).normalize();
      const d = Math.exp(THREE.MathUtils.lerp(Math.log(K.chaseFar), Math.log(chaseDist), e));
      const half = THREE.MathUtils.lerp(halfUsual, halfChase, e);
      camera.position.copy(look).addScaledVector(dir, d);
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      camera.aspect = aspect;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half / d));
      camera.far = d + 200;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
  };
}
