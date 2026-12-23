// A toon ball with an inverted-hull outline, a blob shadow, and a stripe so
// rolling reads visually (`finish` swaps the toon shading for polished
// chrome, 'silver', or a glossy ivory cue ball, 'ivory'). It can flash red when hit. Given `toCamera`, it also
// wears a camera-facing face (the hero's expressions, see faces.js).

import { createSquash } from './squash.js';
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { toonMaterial, silverMaterial, ivoryMaterial, outlineHullMaterial, clearOccluder } from './materials.js';
import { heroFaces, faceCap, faceRoller, skullTexture } from './faces.js';
import { createBreather } from './breathe.js';
import { createBlinker } from './blink.js';

const shadowMaterial = new THREE.MeshBasicMaterial({
  color: CONFIG.colors.shadow,
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});
shadowMaterial.userData.keep = true; // shared: never disposed (dispose.js)

function stripedSphere(radius, base, stripe) {
  const geo = new THREE.SphereGeometry(radius, 32, 20);
  const pos = geo.attributes.position;
  const colors = [];
  const a = new THREE.Color(base);
  const b = new THREE.Color(stripe);
  for (let i = 0; i < pos.count; i++) {
    const c = Math.abs(pos.getY(i)) < radius * 0.35 ? b : a;
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

export function createBallView(ball, { color, stripe, silver = false, finish = silver ? 'silver' : 'toon', toCamera = null, stroke = null }) {
  const r = ball.radius;
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    stripe != null ? stripedSphere(r, color, stripe) : new THREE.SphereGeometry(r, 32, 20),
    // A ball hides pickups behind it for real: it clears the x-ray mask.
    clearOccluder(({ silver: silverMaterial, ivory: ivoryMaterial }[finish] ?? toonMaterial)(stripe != null ? 0xffffff : color, { vertexColors: stripe != null })),
  );
  body.position.y = r;
  // Tilt the stripe so it doesn't start edge-on to the camera.
  body.rotation.set(0.6, 0, 0.4);
  // The outline: black, or `stroke` ({ color, scale }): your ball's green one,
  // there at all times, so you never lose track of yourself in a busy shot.
  const outline = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), stroke ? new THREE.MeshBasicMaterial({ color: stroke.color, side: THREE.BackSide }) : outlineHullMaterial);
  outline.scale.setScalar(stroke?.scale ?? CONFIG.render.outlineScale);
  outline.position.y = r;

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 24), shadowMaterial);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.005;

  group.add(shadow, outline, body);

  // The face is painted on the ball and rolls with it, then comes round to
  // the front as the ball comes to rest, and looks about (faces.js faceRoller).
  const cap = toCamera ? faceCap(heroFaces.confident(), r) : null;
  const face = cap?.face ?? null;
  if (cap) group.add(cap.pivot);
  const rollFace = cap ? faceRoller(cap.pivot, r, ball.x, ball.z) : null;
  let expression = 'confident';
  const blink = createBlinker();

  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();
  let lastX = ball.x;
  let lastZ = ball.z;

  // Hit flash: tint the ball red, fading back over hitFlashSeconds. The
  // material colour multiplies the ball's own colours, so red turns the white
  // body red (an emissive glow on top of white only reads as pale pink).
  const chrome = body.material;
  const baseColor = chrome.color.clone();
  // Knocked out (setSkull): the ball turns bone white.
  // Its face is painted on the ball (not the camera-facing sprite), so it
  // tumbles helplessly as the skull rolls.
  const bone = clearOccluder(toonMaterial(CONFIG.colors.skull, { map: skullTexture() }));
  const faceDir = new THREE.Vector3(0, 0, -1); // where skullTexture puts the face, in the body's frame
  const flashColor = new THREE.Color(CONFIG.colors.hitFlash);
  let flashLeft = 0;
  let flashLevel = 0;

  // `root` holds the ball (in its breathing group), so the ball's own group
  // can be moved and scaled on its own (falling, leaving down the stairs).
  const root = new THREE.Group();
  // Breathing (breathe.js): the ball in a group that swells and settles at rest.
  const breath = new THREE.Group();
  const breathe = createBreather();
  breath.add(group);
  // Squash and stretch (squash.js): impacts squash it along the hit's line.
  const squash = createSquash(r, 'hero');
  squash.inner.add(breath);
  root.add(squash.object);
  let seeThrough = 1; // opacity while dodging (Tap Shoes: ball.passing)
  let beamT = -1; // seconds into the beam-out, or -1
  let lastE = 0; // how far down the stairs it had gone last frame
  const rollAxis = new THREE.Vector3(-1, 0, 0); // rolling north (-z)
  let fallT = -1; // seconds into a fall (pit or lava), or -1

  return {
    object: root,
    /** Leave by the exit, down its stairs. It lasts CONFIG.render.exitDescendSeconds. */
    beamOut() {
      beamT = 0;
      lastE = 0;
    },
    /**
     * Going down the stairs: where the drawn ball is, relative to the ball's
     * own spot ({ dy, dz, scale, dark: 0..1, visible }), so what it carries
     * can follow it down; null otherwise.
     */
    get descent() {
      if (beamT < 0) return null;
      return { dy: group.position.y, dz: group.position.z, scale: group.scale.x, dark: 1 - body.material.color.r / (baseColor.r || 1), visible: group.visible };
    },
    /** An impact along the line (nx, nz) at `speed`: it squashes and springs back (not as a skull). */
    impact(nx, nz, speed) {
      if (body.material !== bone) squash.hit(nx, nz, speed);
    },
    flash() {
      flashLeft = CONFIG.render.hitFlashSeconds;
    },
    /** Knocked out: a bone-white skull (on), or back to the ball's own look. */
    setSkull(on) {
      if ((body.material === bone) === on) return;
      body.material = on ? bone : chrome;
      if (face) face.visible = !on;
      group.scale.setScalar(on ? CONFIG.hero.skullScale : 1); // the skull is smaller
      // Start with the face turned to the camera, upright, so you see it
      // before it rolls away.
      if (on && toCamera) {
        q.setFromUnitVectors(faceDir, toCamera);
        body.quaternion.copy(q);
      }
    },
    /** Show an expression: 'confident', 'determined', 'worried', 'ouch' or 'dead'. */
    setExpression(name) {
      if (!face || name === expression) return;
      expression = name;
      face.material.map = heroFaces[name]();
      face.material.needsUpdate = true;
    },
    get expression() {
      return expression;
    },
    /** Current flash strength, 0..1 (for debugging and tests). */
    get flashLevel() {
      return flashLevel;
    },
    /** Sync to the simulation and roll by the distance moved since last frame. */
    update(dt = 0) {
      squash.update(dt);
      rollFace?.(ball, ball.look, dt);
      if (face) {
        const tex = blink(heroFaces[expression](), dt);
        if (face.material.map !== tex) {
          face.material.map = tex;
          face.material.needsUpdate = true;
        }
      }
      // Not as a skull, and not beaming out.
      if (body.material !== bone && beamT < 0) breathe(breath, dt, Math.hypot(ball.vx, ball.vz), expression === 'worried' || expression === 'determined');
      else breath.scale.set(1, 1, 1);
      // Dodging (Tap Shoes): see-through while an enemy passes through you.
      if (ball.passing || seeThrough < 1) {
        const target = ball.passing ? CONFIG.cards.dodgeOpacity : 1;
        seeThrough += (target - seeThrough) * Math.min(1, dt * 14);
        if (seeThrough > 0.99 && !ball.passing) seeThrough = 1;
        const see = seeThrough < 1;
        for (const m of [body.material, face?.material]) {
          if (!m) continue;
          if (m.transparent !== see) {
            m.transparent = see;
            m.depthWrite = !see;
            m.needsUpdate = true;
          }
          m.opacity = seeThrough;
        }
        outline.visible = !see;
      }
      if (flashLeft > 0 || flashLevel > 0) {
        flashLeft = Math.max(0, flashLeft - dt);
        flashLevel = flashLeft / CONFIG.render.hitFlashSeconds;
        chrome.color.lerpColors(baseColor, flashColor, flashLevel);
      }
      const dx = ball.x - lastX;
      const dz = ball.z - lastZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-6) {
        // Rolling axis is up × motion.
        axis.set(dz, 0, -dx).divideScalar(dist);
        q.setFromAxisAngle(axis, dist / r);
        body.quaternion.premultiply(q);
      }
      lastX = ball.x;
      lastZ = ball.z;
      root.position.set(ball.x, 0, ball.z);
      if (fallT >= 0) {
        fallT += dt;
        const t = Math.min(1, fallT / CONFIG.render.fallSeconds);
        group.position.y = -t * t * 1.2;
        group.scale.setScalar(Math.max(0.001, (body.material === bone ? CONFIG.hero.skullScale : 1) * (1 - t * 0.6)));
        group.visible = t < 1;
      }
      if (beamT >= 0) {
        // Leaving down the stairs: it rolls a little way down the steps
        // (north, down the table), sinking, shrinking and darkening into the
        // dark, turning as it rolls.
        beamT += dt;
        const u = Math.min(1, beamT / CONFIG.render.exitDescendSeconds);
        const e = u * u * (3 - 2 * u);
        const S = CONFIG.render.stairs;
        group.position.z = -S.opening * 0.45 * e;
        group.position.y = -S.depth * 1.1 * e;
        group.scale.setScalar(Math.max(0.001, 1 - 0.45 * e));
        q.setFromAxisAngle(rollAxis, (S.opening * 0.45 * (e - lastE)) / r);
        lastE = e;
        body.quaternion.premultiply(q);
        body.material.color.copy(baseColor).multiplyScalar(1 - 0.9 * e);
        if (face) face.material.color.setScalar(1 - 0.9 * e);
        group.visible = u < 1;
      }
    },
    /** Fell in a pit or lava: drop out of sight over CONFIG.render.fallSeconds. */
    fall() {
      fallT = 0;
    },
    /** Jump without rolling (respawn), and undo leaving by the stairs. */
    snap() {
      fallT = -1;
      lastX = ball.x;
      lastZ = ball.z;
      root.position.set(ball.x, 0, ball.z);
      beamT = -1;
      group.scale.set(1, 1, 1);
      group.position.set(0, 0, 0);
      face?.material.color.setScalar(1);
      group.visible = true;
      body.material.color.copy(baseColor);
    },
  };
}
