import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fadeMaterial } from '../src/render/materials.js';

test('a face is still see-through after its ball fades and comes back; a body is solid again', () => {
  const face = new THREE.MeshBasicMaterial({ transparent: true });
  const body = new THREE.MeshBasicMaterial();
  for (let round = 0; round < 2; round++) {
    for (const m of [face, body]) {
      assert.equal(fadeMaterial(m, 0.4, true), true);
      assert.equal(fadeMaterial(m, 0.6, true), false); // (already faded: no recompile)
      assert.deepEqual([m.transparent, m.depthWrite, m.opacity], [true, false, 0.6]);
      assert.equal(fadeMaterial(m, 1, false), true);
      assert.deepEqual([m.depthWrite, m.opacity], [true, 1]);
    }
    assert.equal(face.transparent, true);
    assert.equal(body.transparent, false);
  }
});
