// The camera you see through (design doc: Camera). A perspective camera that
// always faces straight up the table (north), never turning side to side.
// Aiming and on the enemy turn it's a high chase cam, raised to see a lot of
// table, framed where the usual camera rig frames (its look point and width:
// following, zooming, panning, shaking). On a shot it pushes in, down and
// close behind your ball, and strafes with it; once the shot is over it
// pulls back out. The rig is set to the same angle (yaw 0, its elevation the
// high view's pitch), so everything placed for the rig lines up.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const K = CONFIG.camera;

export function createViewCam() {
  const camera = new THREE.PerspectiveCamera(K.viewFov, 9 / 16, 0.05, 300);
  let aspect = 9 / 16;
  let blend = 0; // 0: the high view, 1: pushed in on your ball
  let leadShare = 1; // how much of the lead applies (0 while framing the enemy turn)
  const highPos = new THREE.Vector3();
  const highLook = new THREE.Vector3();
  const chasePos = new THREE.Vector3();
  const chaseLook = new THREE.Vector3();
  const look = new THREE.Vector3();
  const ballY = CONFIG.ball.diameter / 2;
  const ease = (t) => t * t * (3 - 2 * t);
  // Across the screen is the narrow way: the vertical angle follows from the shape.
  const vertical = (across) => 2 * Math.atan(Math.tan(across / 2) / Math.min(1, aspect));

  return {
    camera,
    /** How far the view has pushed in on your ball (0 to 1). */
    get blend() {
      return blend;
    },
    /** Tiles from the look point to the screen's top edge, there: the scale effects are sized by. */
    get halfHeight() {
      return camera.position.distanceTo(look) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    },
    setAspect(a) {
      aspect = a;
    },
    /** Straight back to the high view (a level load or a respawn). */
    reset() {
      blend = 0;
    },
    /**
     * Push in while `chasing`, else pull back out, and place the camera.
     * `rig` is the usual camera rig (where to look, how wide).
     */
    update(chasing, ball, rig, dt, leadOn = true) {
      // The lead (below) is off while a group is framed (the enemy turn). It
      // fades out and back in step with the camera's trip there and back
      // (rig.tripProgress): eased on its own, it swung the look point the
      // wrong way first, a detour at the start of each trip.
      const p = rig.tripProgress;
      if (p != null) leadShare = leadOn ? Math.max(leadShare, p) : Math.min(leadShare, 1 - p);
      else leadShare += ((leadOn ? 1 : 0) - leadShare) * Math.min(1, dt * 4);
      blend = chasing ? Math.min(1, blend + dt / K.chaseSwoopSeconds) : Math.max(0, blend - dt / K.chaseReturnSeconds);
      const e = ease(blend);
      // The high view: on the rig's look point, far enough back along its
      // direction that the rig's width fills the screen across, shake
      // included. Never closer than viewMinDistance: a close-up (your skull)
      // narrows the lens instead, so nearby barrels and balls don't loom
      // between the camera and what it's framing.
      const d = Math.max(K.viewMinDistance, rig.viewWidth / 2 / Math.tan(THREE.MathUtils.degToRad(K.viewFov) / 2));
      const across = 2 * Math.atan(rig.viewWidth / 2 / d);
      const s = Math.hypot(rig.toCamera.x, rig.toCamera.z) || 1;
      const sx = rig.toCamera.x / s; // south, on the ground
      const sz = rig.toCamera.z / s;
      highLook.copy(rig.camera.position).addScaledVector(rig.toCamera, -K.distance);
      // A little up the table, so the ball sits low; in proportion to the
      // zoom, so a close-up (your skull, a close call) stays centred on it.
      // In proportion to the zoom, so a close-up stays centred, but never more
      // than at the resting zoom (a wide view's lead swung the view about).
      const lead = K.viewLead * Math.min(1, rig.viewWidth / K.baseViewWidth) * leadShare;
      highLook.x -= sx * lead;
      highLook.z -= sz * lead;
      highPos.copy(highLook).addScaledVector(rig.toCamera, d);
      // Pushed in: straight south of the ball, looking up the table past it.
      chasePos.set(ball.x + sx * K.chaseBack, ballY + K.chaseHeight, ball.z + sz * K.chaseBack);
      chaseLook.set(ball.x - sx * K.chaseAhead, ballY, ball.z - sz * K.chaseAhead);
      camera.position.lerpVectors(highPos, chasePos, e);
      look.lerpVectors(highLook, chaseLook, e);
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      camera.aspect = aspect;
      camera.fov = THREE.MathUtils.radToDeg(THREE.MathUtils.lerp(vertical(across), vertical(THREE.MathUtils.degToRad(K.chaseFov)), e));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
  };
}
