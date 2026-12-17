// Your held gear (design doc: Gear beside your ball): the sword and shield
// you carry, as the same 3D models as the pickups (itemsView's itemMesh),
// floating at your ball's sides (the sword on the screen's right, the
// shield on its left), turned to face the camera, bobbing gently. They're
// in the scene, so they're lit with everything else, show in the kill
// cam's close-up, and keep a see-through copy that shows through walls
// (the x-ray, as the floor pickups do). Down the stairs they go with your
// ball: sinking, shrinking and gone as it darkens.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { itemMesh } from './itemsView.js';

export function createHeldGear(scene, { scale: sizeScale = 1 } = {}) {
  const G = CONFIG.render.heldGear;
  const make = (kind) => {
    const model = itemMesh({ kind });
    // No floor shadow: it floats.
    if (model.userData.shadow) model.remove(model.userData.shadow);
    const holder = new THREE.Group();
    holder.add(model);
    holder.rotation.order = 'YXZ'; // turned to the camera, then leaned back, then tilted out
    holder.visible = false;
    scene.add(holder);
    return { holder, model, t: Math.random() * 6, lagX: 0, lagZ: 0, lastX: null, lastZ: null, roll: 0, sway: 0 };
  };
  const sword = make('sword');
  const shield = make('shield');
  const right = new THREE.Vector3();
  const toward = new THREE.Vector3(); // on the ground, toward the camera
  let ball = null;
  let want = { sword: false, shield: false, descent: null };

  return {
    /** What you're carrying now: `sword`, `shield` (truthy if held), and `descent` (your ball's walk down the stairs, or null). */
    set(b, { sword: s, shield: sh, descent = null }) {
      ball = b;
      want = { sword: !!s, shield: !!sh, descent };
    },
    /** Each frame: place them at your ball's sides, as `camera` sees it. */
    update(dt, camera) {
      const d = want.descent;
      const gone = d && (!d.visible || d.dark > 0.55);
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      right.y = 0;
      right.normalize();
      const yaw = Math.atan2(-right.z, right.x); // turned square to the camera
      toward.set(-right.z, 0, right.x); // (the camera looks up the table: its right turned a quarter)
      if (toward.dot(camera.position.clone().setY(0).sub(new THREE.Vector3(ball?.x ?? 0, 0, ball?.z ?? 0))) < 0) toward.negate();
      // Held as if in hands: the shield braced across the front of your
      // ball, low on its left, overlapping it a little; the sword close in
      // at its right, angled out like a grip.
      const pose = [
        [sword, want.sword, G.sword],
        [shield, want.shield, G.shield],
      ];
      for (const [g, held, P] of pose) {
        g.holder.visible = !!(ball && held && !gone);
        if (!g.holder.visible) {
          g.lastX = null;
          continue;
        }
        g.t += dt;
        // Rolling: they trail behind the way you're going (on a soft spring)
        // and rock in time with the distance rolled; at rest, a gentle bob.
        const speed = Math.hypot(ball.vx, ball.vz);
        const k = Math.min(1, speed / G.swaySpeed);
        const tx = THREE.MathUtils.clamp(-ball.vx * G.lagPerSpeed, -G.lagMax, G.lagMax);
        const tz = THREE.MathUtils.clamp(-ball.vz * G.lagPerSpeed, -G.lagMax, G.lagMax);
        const f = 1 - Math.exp(-G.lagRate * dt);
        g.lagX += (tx - g.lagX) * f;
        g.lagZ += (tz - g.lagZ) * f;
        if (g.lastX != null) {
          const moved = Math.hypot(ball.x - g.lastX, ball.z - g.lastZ);
          if (moved < 2) g.roll += moved / ball.radius;
        }
        g.lastX = ball.x;
        g.lastZ = ball.z;
        g.sway += ((Math.sin(g.roll * 0.5 + P.phase) * G.sway * k) - g.sway) * f;
        const ds = d ? d.scale : 1;
        const r = ball.radius * ds;
        g.holder.position.set(
          ball.x + (right.x * P.side + toward.x * P.front) * r + g.lagX,
          (d ? d.dy : 0) + P.lift + Math.sin(g.t * G.bobHz * Math.PI * 2) * G.bob * (1 - k),
          ball.z + (right.z * P.side + toward.z * P.front) * r + g.lagZ + (d ? d.dz : 0),
        );
        // Turned to the camera and leaned back so their faces turn up to it,
        // each set at its own angle in the hand, rocking as it rolls.
        g.holder.rotation.set(-P.lean, yaw + P.turn, P.tilt + g.sway);
        g.holder.scale.setScalar(ds * G.scale * P.scale * sizeScale); // (sizeScale: the merchant's scene draws your ball bigger)
      }
    },
  };
}
