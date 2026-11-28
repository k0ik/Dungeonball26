import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createChaseCam } from '../src/render/chaseCam.js';
import { CONFIG } from '../src/config.js';

// A stand-in for the usual camera rig: looking from the south (+z) and up.
const toCamera = new THREE.Vector3(0, Math.sin(0.65), Math.cos(0.65));
const camera = new THREE.OrthographicCamera(-4.5, 4.5, 8, -8, 0.1, 200);
const rig = { camera, toCamera };
camera.position.copy(toCamera).multiplyScalar(CONFIG.camera.distance).add(new THREE.Vector3(5, 0.3, 5));

/** Run a shot at velocity (vx, vz) until fully in the chase; returns the camera's ground offset from the ball. */
function settle(vx, vz) {
  const chase = createChaseCam();
  const ball = { x: 5, z: 5, vx, vz };
  chase.launch(ball, rig);
  for (let i = 0; i < 300; i++) chase.update(true, ball, rig, 1 / 60);
  const p = chase.camera.position;
  return { x: p.x - ball.x, z: p.z - ball.z, angle: (Math.atan2(p.x - ball.x, p.z - ball.z) * 180) / Math.PI };
}

test('the chase cam always stays south of the ball', () => {
  for (let a = 0; a < 360; a += 15) {
    const r = (a * Math.PI) / 180;
    const o = settle(Math.cos(r) * 5, Math.sin(r) * 5);
    assert.ok(o.z > 0, `heading ${a}°: camera north of the ball`);
    assert.ok(Math.abs(o.angle) <= CONFIG.camera.chaseMaxAngle + 0.5, `heading ${a}°: swung ${o.angle.toFixed(1)}° from south`);
  }
});

test('it chases a ball going up the table and leads one coming down', () => {
  const up = settle(0, -5); // north
  const down = settle(0, 5); // south
  assert.ok(Math.abs(up.angle) < 1 && Math.abs(down.angle) < 1, 'straight south of it both ways');
  // Sideways, it swings as far round as the limit allows, behind the ball.
  const east = settle(5, 0);
  assert.ok(Math.abs(Math.abs(east.angle) - CONFIG.camera.chaseMaxAngle) < 1, `east: ${east.angle.toFixed(1)}°`);
});
