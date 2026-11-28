// Chase cam (design doc: Chase cam during your shot). A perspective camera
// that blends between two poses: the usual view (seen from far away with a
// narrow lens, so it looks just like the flat orthographic one) and a spot
// behind your ball, looking ahead of it. On release the blend runs up and
// the view swoops down behind the ball; once the shot is over it runs back
// down and the view swoops out to the usual one.
//
// It always stays "south" of the ball: on the usual camera's side (the bottom
// of the screen), never swinging more than chaseMaxAngle from straight south.
// A ball going up the table is chased from behind; one coming down the table
// is led, the camera backing away ahead of it, looking back at it; one going
// sideways is seen from as far round as the limit allows. The camera's angle
// eases toward that, with a capped turn rate, so a bounce swings it rather
// than snapping it.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const K = CONFIG.camera;

export function createChaseCam() {
  const camera = new THREE.PerspectiveCamera(K.chaseFov, 9 / 16, 0.05, 200);
  let aspect = 9 / 16;
  let blend = 0; // 0: the usual view, 1: the chase
  // Where the camera sits from the ball, as an angle from south (radians,
  // + toward the usual view's right), and south itself, on the ground.
  let angle = 0;
  const south = { x: 0, z: 1 };
  const right = { x: 1, z: 0 };
  const usualTarget = new THREE.Vector3();
  const look = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const dirChase = new THREE.Vector3();
  const chasePos = new THREE.Vector3();
  const chaseLook = new THREE.Vector3();
  const ballY = CONFIG.ball.diameter / 2;
  const ease = (t) => t * t * (3 - 2 * t);

  /** South and its right-hand side on the ground, from the usual view. */
  function setSouth(rig) {
    const l = Math.hypot(rig.toCamera.x, rig.toCamera.z) || 1;
    south.x = rig.toCamera.x / l;
    south.z = rig.toCamera.z / l;
    // Screen right on the ground, for a camera looking north.
    right.x = south.z;
    right.z = -south.x;
  }

  /** The angle the camera wants for this ball: behind it going up, ahead of it coming down, within the limit. */
  function wantedAngle(ball) {
    // The way the ball is going, then whichever of behind it or ahead of it is nearer south.
    let x = -ball.vx;
    let z = -ball.vz;
    if (x * south.x + z * south.z < 0) [x, z] = [-x, -z];
    const a = Math.atan2(x * right.x + z * right.z, x * south.x + z * south.z);
    const max = THREE.MathUtils.degToRad(K.chaseMaxAngle);
    return THREE.MathUtils.clamp(a, -max, max);
  }

  /** Swing toward the wanted angle, eased and capped. */
  function steer(ball, dt) {
    if (Math.hypot(ball.vx, ball.vz) < K.chaseMinSpeed) return;
    const turn = wantedAngle(ball) - angle;
    const maxTurn = THREE.MathUtils.degToRad(K.chaseTurnRate) * dt;
    angle += THREE.MathUtils.clamp(turn * (1 - Math.exp(-K.chaseTurnEase * dt)), -maxTurn, maxTurn);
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
    /** Set the camera's side for the shot as it's fired. */
    launch(ball, rig) {
      setSouth(rig);
      if (Math.hypot(ball.vx, ball.vz) > 0) angle = wantedAngle(ball);
    },
    /**
     * Run the blend toward the chase while `active`, else back toward the
     * usual view, and place the camera. `rig` is the usual camera rig.
     */
    update(active, ball, rig, dt) {
      blend = active ? Math.min(1, blend + dt / K.chaseSwoopSeconds) : Math.max(0, blend - dt / K.chaseReturnSeconds);
      if (blend <= 0) return;
      setSouth(rig);
      if (active) steer(ball, dt);
      const e = ease(blend);
      // The usual view: its look point, direction and half-height.
      const usual = rig.camera;
      usualTarget.copy(usual.position).addScaledVector(rig.toCamera, -K.distance);
      const halfUsual = usual.top;
      // The chase: south of the ball at its angle, looking past the ball, away from the camera.
      const cx = south.x * Math.cos(angle) + right.x * Math.sin(angle);
      const cz = south.z * Math.cos(angle) + right.z * Math.sin(angle);
      chasePos.set(ball.x + cx * K.chaseBack, ballY + K.chaseHeight, ball.z + cz * K.chaseBack);
      chaseLook.set(ball.x - cx * K.chaseAhead, ballY, ball.z - cz * K.chaseAhead);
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
