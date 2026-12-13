// Bloom (design doc: Visuals, Effects): glowing things bleed soft light
// past their edges, like light in a camera lens: the lava, sparks and
// embers, impact flashes, a blast's shockwave ring, the arrow tiles'
// chevrons. Selective: only things marked to glow (`markGlow`, which puts
// them on the glow layer too) feed it, so nothing else blooms however
// bright it is (your ivory ball, labels, the Meadow's grass). Each frame
// the glowing things alone are drawn over black and blurred at reduced
// resolution (UnrealBloomPass), then the scene is drawn as usual and the
// glow added on top. B switches it off and on, to compare.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SavePass } from 'three/examples/jsm/postprocessing/SavePass.js';
import { CONFIG } from '../config.js';

export const GLOW_LAYER = 1;

/** Mark `object` (and everything in it) as glowing: it feeds the bloom, and still draws as usual. */
export function markGlow(object) {
  object.traverse((o) => o.layers.enable(GLOW_LAYER));
  return object;
}

export function createBloom(renderer, scene) {
  const B = CONFIG.render.bloom;
  const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: true, samples: 4 });
  // The glow: only the glowing things, over black, blurred.
  const glowComposer = new EffectComposer(renderer, target());
  glowComposer.renderToScreen = false;
  const glowRender = new RenderPass(scene, null);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(4, 4), B.strength, B.radius, 0);
  // (A copy of the glowing things before the blur: the bloom pass hands back
  // them plus their glow, and they're in the scene already, so only the
  // difference, the glow itself, is added on top.)
  const saved = new SavePass(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  glowComposer.addPass(glowRender);
  glowComposer.addPass(saved);
  glowComposer.addPass(bloomPass);
  // The picture: the scene as usual, with the glow added on top.
  const composer = new EffectComposer(renderer, target());
  const sceneRender = new RenderPass(scene, null);
  const mix = new ShaderPass(
    new THREE.ShaderMaterial({
      uniforms: { baseTexture: { value: null }, glowTexture: { value: null }, sourceTexture: { value: saved.renderTarget.texture } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D baseTexture; uniform sampler2D glowTexture; uniform sampler2D sourceTexture; varying vec2 vUv; void main() { vec3 glow = max(texture2D(glowTexture, vUv).rgb - texture2D(sourceTexture, vUv).rgb, 0.0); gl_FragColor = texture2D(baseTexture, vUv) + vec4(glow, 0.0); }',
    }),
    'baseTexture',
  );
  composer.addPass(sceneRender);
  composer.addPass(mix);
  composer.addPass(new OutputPass());
  const clear = new THREE.Color();
  // Things that block the glow (the level's walls): drawn black in the glow
  // pass, so lava or sparks behind a wall don't glow through it.
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  let occluders = [];
  let on = B.on;
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'b' || e.key === 'B') && !e.repeat && !document.body.classList.contains('editing') && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) on = !on;
  });
  return {
    get on() {
      return on;
    },
    /** The meshes in `group` (the level's walls and floor) block the glow behind them. */
    setOccluders(group) {
      occluders = [];
      group?.traverse((o) => {
        if (!o.isMesh || o.layers.isEnabled(GLOW_LAYER) || o.userData.noOcclude) return;
        o.layers.enable(GLOW_LAYER);
        occluders.push({ mesh: o, material: o.material });
      });
    },
    /** The glow's strength, as a share of render.bloom.strength (each theme sets its own). */
    setStrength(share) {
      bloomPass.strength = B.strength * share;
    },
    /** Match the renderer's size and pixel ratio (call after either changes). */
    setSize(w, h) {
      const pr = renderer.getPixelRatio();
      for (const c of [glowComposer, composer]) {
        c.setPixelRatio(pr);
        c.setSize(w, h);
      }
      // (The bloom's own buffers at a fraction of the screen: it's a soft blur, and that keeps it cheap.)
      bloomPass.setSize(Math.max(1, Math.round(w * pr * B.resolution)), Math.max(1, Math.round(h * pr * B.resolution)));
      saved.renderTarget.setSize(Math.round(w * pr), Math.round(h * pr));
    },
    /** Draw the scene through `camera`, with the glow (or plainly, while it's off). */
    render(camera) {
      if (!on) {
        renderer.render(scene, camera);
        return;
      }
      // The glowing things alone, over black.
      const mask = camera.layers.mask;
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      camera.layers.set(GLOW_LAYER);
      renderer.setClearColor(0x000000, 1);
      for (const o of occluders) o.mesh.material = black;
      glowRender.camera = camera;
      glowComposer.render();
      for (const o of occluders) o.mesh.material = o.material;
      // (The blurred glow ends in its read buffer.)
      mix.material.uniforms.glowTexture.value = glowComposer.readBuffer.texture;
      camera.layers.mask = mask;
      renderer.setClearColor(clear, alpha);
      sceneRender.camera = camera;
      composer.render();
    },
  };
}
