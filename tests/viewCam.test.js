import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createViewCam } from '../src/render/viewCam.js';
import { CONFIG } from '../src/config.js';

// A stand-in for the camera rig, set to the view's angle: looking up the table (north, -z).
const e = THREE.MathUtils.degToRad(CONFIG.camera.elevationDeg);
const toCamera = new THREE.Vector3(0, Math.sin(e), Math.cos(e));
const rig = { camera: new THREE.OrthographicCamera(), toCamera, viewWidth: 9 };
rig.camera.position.copy(toCamera).multiplyScalar(CONFIG.camera.distance).add(new THREE.Vector3(5, 0.3, 5));

const facing = (cam) => {
  const d = cam.getWorldDirection(new THREE.Vector3());
  return { x: d.x, z: d.z };
};

test('high, it looks straight up the table at the rig look point', () => {
  const view = createViewCam();
  view.update(false, { x: 5, z: 5, vx: 0, vz: 0 }, rig, 1 / 60);
  const f = facing(view.camera);
  assert.ok(Math.abs(f.x) < 1e-9 && f.z < 0, 'faces north');
  assert.ok(Math.abs(view.camera.position.x - 5) < 1e-9, 'right up the middle');
  assert.ok(view.camera.position.z > 5, 'south of the look point');
});

test('pushed in, it strafes with the ball and never turns', () => {
  for (const [vx, vz] of [[5, 0], [-5, 0], [0, 5], [0, -5], [3, 4], [-4, 3]]) {
    const view = createViewCam();
    const ball = { x: 3.2, z: 7.5, vx, vz };
    for (let i = 0; i < 120; i++) view.update(true, ball, rig, 1 / 60);
    assert.equal(view.blend, 1);
    const f = facing(view.camera);
    assert.ok(Math.abs(f.x) < 1e-9 && f.z < 0, `going (${vx}, ${vz}): still faces north`);
    assert.ok(Math.abs(view.camera.position.x - ball.x) < 1e-9, 'straight south of the ball');
    assert.ok(Math.abs(view.camera.position.z - (ball.z + CONFIG.camera.chaseBack)) < 1e-9);
  }
});
