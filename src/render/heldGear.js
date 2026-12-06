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

export function createHeldGear(scene) {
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
    return { holder, model, t: Math.random() * 6 };
  };
  const sword = make('sword');
  const shield = make('shield');
  const right = new THREE.Vector3();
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
      for (const [g, held, sideSign] of [
        [sword, want.sword, 1],
        [shield, want.shield, -1],
      ]) {
        g.holder.visible = !!(ball && held && !gone);
        if (!g.holder.visible) continue;
        g.t += dt;
        const s = (d ? d.scale : 1) * G.scale;
        const off = ball.radius * (d ? d.scale : 1) + G.gap;
        g.holder.position.set(
          ball.x + right.x * off * sideSign,
          (d ? d.dy : 0) + G.lift + Math.sin(g.t * G.bobHz * Math.PI * 2) * G.bob,
          ball.z + right.z * off * sideSign + (d ? d.dz : 0),
        );
        // Leaned back, away from the camera, so their faces turn up to it (the high camera saw an upright sword end-on).
        g.holder.rotation.set(-G.lean, yaw + (sideSign > 0 ? -G.turn : G.turn), sideSign > 0 ? -G.tilt : G.tilt);
        g.holder.scale.setScalar(s);
      }
    },
  };
}
