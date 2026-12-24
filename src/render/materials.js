import * as THREE from 'three';
import { CONFIG } from '../config.js';

let gradientMap = null;

/** Three-band ramp for the flat toon look. */
function toonGradient() {
  if (gradientMap) return gradientMap;
  const bands = new Uint8Array([110, 190, 255]);
  gradientMap = new THREE.DataTexture(bands, bands.length, 1, THREE.RedFormat);
  gradientMap.minFilter = THREE.NearestFilter;
  gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  return gradientMap;
}

let matteMap = null;
/**
 * A softer ramp for matte cloth (a goblin's felt hat): its lit band only a
 * step brighter, so its folds facing the light don't flash pale.
 */
export function matteGradient() {
  if (matteMap) return matteMap;
  // Low contrast, and blended between its steps (not hard bands, which read as glossy highlights on its folds).
  const bands = new Uint8Array([128, 150, 160]);
  matteMap = new THREE.DataTexture(bands, bands.length, 1, THREE.RedFormat);
  matteMap.minFilter = THREE.LinearFilter;
  matteMap.magFilter = THREE.LinearFilter;
  matteMap.needsUpdate = true;
  return matteMap;
}

export function toonMaterial(color, extra = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...extra });
}

export const outlineLineMaterial = new THREE.LineBasicMaterial({ color: CONFIG.colors.outline });
outlineLineMaterial.userData.keep = true; // shared: never disposed (dispose.js)

// Occlusion mask for the pickup x-ray (itemsView): walls and doors set
// stencil 1 where they're drawn, balls reset it to 0 over themselves, and the
// x-ray only draws where it's 1. So a pickup shows through a wall, but never
// through an enemy standing on it (or a ball in front of the wall).
function stencilWrite(material, ref) {
  Object.assign(material, {
    stencilWrite: true,
    stencilRef: ref,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilZPass: THREE.ReplaceStencilOp,
  });
  return material;
}
export const markOccluder = (material) => stencilWrite(material, 1);
export const clearOccluder = (material) => stencilWrite(material, 0);
/** Draw only over wall pixels (see markOccluder). */
export const onOccluder = (material) =>
  Object.assign(material, {
    stencilWrite: true, // enables the stencil test
    stencilRef: 1,
    stencilFunc: THREE.EqualStencilFunc,
    stencilZPass: THREE.KeepStencilOp,
  });

// See-through walls: a wall or door fragment fades when the patch of ground
// it hides (along the camera's view) is near the hero or the aim path, so
// your ball and aimer are never lost behind a wall. The fade zone is a few
// capsules (segments with a radius) on the ground, set each frame.
const MAX_FADE = 4;
const fadeUniforms = {
  uFadeSeg: { value: Array.from({ length: MAX_FADE }, () => new THREE.Vector4()) },
  uFadeRad: { value: new Array(MAX_FADE).fill(0) },
  uFadeCount: { value: 0 },
  uFadeViewDir: { value: new THREE.Vector3(0, -1, 0) },
  uFadeOpacity: { value: 1 }, // eased toward seeThroughOpacity while aiming, back to 1 after
};

/** Make a wall or door material fade where it hides the hero or the aim path. */
export function seeThrough(material) {
  material.transparent = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, fadeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFadeWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFadeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vFadeWorld;
uniform vec4 uFadeSeg[${MAX_FADE}];
uniform float uFadeRad[${MAX_FADE}];
uniform int uFadeCount;
uniform vec3 uFadeViewDir;
uniform float uFadeOpacity;
float seeThroughFade() {
  // The ground point this fragment hides.
  vec2 q = vFadeWorld.xz - uFadeViewDir.xz * (vFadeWorld.y / uFadeViewDir.y);
  float fade = 0.0;
  for (int i = 0; i < ${MAX_FADE}; i++) {
    if (i >= uFadeCount) break;
    vec2 a = uFadeSeg[i].xy;
    vec2 ab = uFadeSeg[i].zw - a;
    float t = clamp(dot(q - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    float d = length(q - a - ab * t);
    fade = max(fade, 1.0 - smoothstep(uFadeRad[i] * 0.6, uFadeRad[i], d));
  }
  return fade;
}`,
      )
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= mix(1.0, uFadeOpacity, seeThroughFade());');
  };
  return material;
}

/**
 * Set the see-through zone for this frame: around the hero and along the aim
 * path's points, only while you're aiming a shot (`pathPoints` given); the
 * fade eases in and out over `seeThroughSeconds`. `viewDir` is the camera's
 * forward direction.
 */
export function setSeeThrough(hero, pathPoints, viewDir, dt) {
  const R = CONFIG.render;
  const segs = fadeUniforms.uFadeSeg.value;
  const rads = fadeUniforms.uFadeRad.value;
  const target = pathPoints ? R.seeThroughOpacity : 1;
  const op = fadeUniforms.uFadeOpacity;
  const step = ((1 - R.seeThroughOpacity) * dt) / R.seeThroughSeconds;
  op.value = target < op.value ? Math.max(target, op.value - step) : Math.min(target, op.value + step);
  if (!pathPoints) return; // keep the last zone while it fades back out
  segs[0].set(hero.x, hero.z, hero.x, hero.z);
  rads[0] = R.seeThroughBallRadius;
  let n = 1;
  for (let i = 1; i < pathPoints.length && n < MAX_FADE; i++, n++) {
    const a = pathPoints[i - 1];
    const b = pathPoints[i];
    segs[n].set(a.x, a.z, b.x, b.z);
    rads[n] = R.seeThroughPathRadius;
  }
  fadeUniforms.uFadeCount.value = n;
  fadeUniforms.uFadeViewDir.value.copy(viewDir);
}

/** Inverted-hull outline: a slightly larger back-faced black copy. */
export const outlineHullMaterial = new THREE.MeshBasicMaterial({
  color: CONFIG.colors.outline,
  side: THREE.BackSide,
});
outlineHullMaterial.userData.keep = true; // shared: never disposed (dispose.js)
// ...and pushed out by a fixed width on screen (render.strokePx) on top of its
// scale, so the stroke never thins away as the camera pulls out.
const strokeStep = { value: new THREE.Vector2() }; // that width, in clip space
outlineHullMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uStroke = strokeStep;
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uStroke;').replace(
    '#include <project_vertex>',
    `#include <project_vertex>
  vec4 strokeN = vec4(normal, 0.0);
  #ifdef USE_INSTANCING
    strokeN = instanceMatrix * strokeN;
  #endif
  strokeN = projectionMatrix * modelViewMatrix * strokeN;
  // Which way the normal points on screen, in pixels' proportions.
  vec2 strokeD = (strokeN.xy * gl_Position.w - gl_Position.xy * strokeN.w) / uStroke;
  float strokeL = length(strokeD);
  if (strokeL > 1e-6) gl_Position.xy += strokeD / strokeL * uStroke * gl_Position.w;`,
  );
};
/** Tell the stroke the view's size, in CSS pixels. */
export function setStrokeView(w, h) {
  strokeStep.value.set((CONFIG.render.strokePx * 2) / w, (CONFIG.render.strokePx * 2) / h);
}
setStrokeView(400, 700);

const strokeGeos = new WeakMap();
/** A copy of `geo` for a stroke: its corners' normals averaged, so the pushed-out hull has no gaps there. */
function strokeGeo(geo) {
  if (strokeGeos.has(geo)) return strokeGeos.get(geo);
  const g = new THREE.BufferGeometry();
  const pos = geo.attributes.position;
  g.setAttribute('position', pos.clone());
  if (geo.index) g.setIndex(geo.index.clone());
  const from = geo.attributes.normal;
  const sums = new Map();
  const key = (i) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    if (!sums.has(k)) sums.set(k, new THREE.Vector3());
    const s = sums.get(k);
    s.x += from.getX(i);
    s.y += from.getY(i);
    s.z += from.getZ(i);
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) sums.get(key(i)).clone().normalize().toArray(out, i * 3);
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  strokeGeos.set(geo, g);
  return g;
}

/**
 * Give every solid part of a model that has no outline of its own a thin
 * black stroke. Parts smaller than `least` (rivets, nails) go without.
 */
export function strokeParts(root, least = 0.05) {
  const has = new Set();
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    if (o.material === outlineHullMaterial) {
      has.add(o.geometry);
      // (A hull already there: close its corners. Not one whose shape is animated.)
      if (o.geometry.type !== 'BufferGeometry') o.geometry = strokeGeo(o.geometry);
    }
    else parts.push(o);
  });
  for (const o of parts) {
    const m = o.material;
    if (Array.isArray(m) || m.transparent || m.side === THREE.BackSide || o.userData.noStroke || has.has(o.geometry) || !o.geometry.attributes.normal) continue;
    o.geometry.computeBoundingSphere();
    if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < least) continue;
    const hull = new THREE.Mesh(strokeGeo(o.geometry), outlineHullMaterial);
    hull.renderOrder = o.renderOrder;
    o.add(hull);
  }
}

let silverMatcap = null;
let ivoryMatcap = null;

/**
 * A cue ball: warm ivory, glossy but not metallic. A hand-drawn matcap of
 * soft light from the upper left falling off to a warm shadow, a faint warm
 * bounce from the floor along the bottom, and a small crisp highlight (the
 * polish), with no chrome horizon. `color` tints it.
 */
export function ivoryMaterial(color = 0xffffff, extra = {}) {
  if (!ivoryMatcap) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    g.clip();
    // Body: lit from the upper left, shading to a warm, darker ivory.
    const body = g.createRadialGradient(size * 0.38, size * 0.32, size * 0.05, size * 0.5, size * 0.5, size * 0.62);
    body.addColorStop(0, '#fffaee');
    body.addColorStop(0.45, '#f1e8d4');
    body.addColorStop(0.8, '#d6c9ab');
    body.addColorStop(1, '#b3a483');
    g.fillStyle = body;
    g.fillRect(0, 0, size, size);
    // Bounced light: a faint warm glow up from the floor along the bottom edge.
    const bounce = g.createRadialGradient(size * 0.55, size * 1.05, size * 0.1, size * 0.55, size * 1.05, size * 0.55);
    bounce.addColorStop(0, 'rgba(255,214,160,0.35)');
    bounce.addColorStop(1, 'rgba(255,214,160,0)');
    g.fillStyle = bounce;
    g.fillRect(0, 0, size, size);
    // A soft rim, so the edge turns away.
    const rim = g.createRadialGradient(size / 2, size / 2, size * 0.36, size / 2, size / 2, size / 2);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(1, 'rgba(70,52,30,0.28)');
    g.fillStyle = rim;
    g.fillRect(0, 0, size, size);
    // The polish: a small, crisp highlight with a softer halo.
    const halo = g.createRadialGradient(size * 0.35, size * 0.29, 0, size * 0.35, size * 0.29, size * 0.2);
    halo.addColorStop(0, 'rgba(255,255,255,0.55)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, size, size);
    const hot = g.createRadialGradient(size * 0.34, size * 0.28, 0, size * 0.34, size * 0.28, size * 0.065);
    hot.addColorStop(0, 'rgba(255,255,255,1)');
    hot.addColorStop(0.6, 'rgba(255,255,255,0.9)');
    hot.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hot;
    g.fillRect(0, 0, size, size);
    ivoryMatcap = new THREE.CanvasTexture(canvas);
    ivoryMatcap.colorSpace = THREE.SRGBColorSpace;
  }
  return new THREE.MeshMatcapMaterial({ color, matcap: ivoryMatcap, ...extra });
}

/**
 * Stylized chrome: a hand-drawn matcap (bright sky above a hard horizon, dark
 * ground below, a hot highlight and a darker rim), so the ball reads as polished
 * silver without an environment map. `color` tints it, like toonMaterial.
 */
export function silverMaterial(color = 0xffffff, extra = {}) {
  if (!silverMatcap) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    g.clip();
    const body = g.createLinearGradient(0, 0, 0, size);
    body.addColorStop(0, '#f6f8fb');
    body.addColorStop(0.46, '#c3c8d0');
    body.addColorStop(0.5, '#868c95'); // the horizon: chrome's hard reflection line
    body.addColorStop(0.62, '#aeb4bc');
    body.addColorStop(0.85, '#c3c8d0');
    body.addColorStop(1, '#6a7079');
    g.fillStyle = body;
    g.fillRect(0, 0, size, size);
    const rim = g.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size / 2);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(1, 'rgba(20,24,30,0.45)');
    g.fillStyle = rim;
    g.fillRect(0, 0, size, size);
    const hot = g.createRadialGradient(size * 0.36, size * 0.3, 0, size * 0.36, size * 0.3, size * 0.16);
    hot.addColorStop(0, 'rgba(255,255,255,1)');
    hot.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    hot.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hot;
    g.fillRect(0, 0, size, size);
    silverMatcap = new THREE.CanvasTexture(canvas);
    silverMatcap.colorSpace = THREE.SRGBColorSpace;
  }
  return new THREE.MeshMatcapMaterial({ color, matcap: silverMatcap, ...extra });
}

/**
 * Fade a material that's usually solid, and put it back as it was. Some are
 * see-through to begin with (a face is a drawing on a clear sheet): coming
 * back, those must stay so, or every soft edge in them turns hard and thick.
 * Returns true when it has just switched, one way or the other.
 */
export function fadeMaterial(m, opacity, see) {
  m.opacity = opacity;
  if (!!m.userData.faded === see) return false;
  if (see) m.userData.faded = { transparent: m.transparent, depthWrite: m.depthWrite };
  const was = m.userData.faded;
  m.transparent = see || was.transparent;
  m.depthWrite = !see && was.depthWrite;
  if (!see) m.userData.faded = null;
  m.needsUpdate = true; // switching to see-through needs a recompile
  return true;
}
