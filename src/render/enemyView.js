// Enemy ball: a magenta toon sphere with an outline and a face that always
// looks at the camera, like the mockup. Enemies don't show rolling; the face
// is a camera-facing sprite set just in front of the sphere. It's calm while
// the enemy can't see the hero and turns angry while it can.

import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createSquash } from './squash.js';
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { toonMaterial, outlineHullMaterial, clearOccluder, matteGradient } from './materials.js';
import { createBreather } from './breathe.js';
import { createBlinker } from './blink.js';
import { calmFace, angryFace, goblinCalmFace, goblinAngryFace, bruteCalmFace, bruteAngryFace, tarantulaCalmFace, tarantulaAngryFace, beachCoolFace, beachExcitedFace, beachHurtFace, ghostIdleFace, ghostAwareFace, ghostAttackFace, ghostHurtFace, golemIdleFace, golemAwareFace, golemAttackFace, golemHurtFace, lavaIdleFace, lavaSurprisedFace, lavaMeanFace, lavaOuchFace, jekyllSleepFace, jekyllWokenFace, jekyllAttackFace, ouchFace, deadFace, faceCap, faceRoller, blinkOf } from './faces.js';
import { disposeTree } from './dispose.js';

// A faded (see-through) enemy draws after the walls (levelView's WALL_ORDER, 5).
const SEE_THROUGH_ORDER = 6;
const shadowMaterial = new THREE.MeshBasicMaterial({
  color: CONFIG.colors.shadow,
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});
shadowMaterial.userData.keep = true; // shared: never disposed (dispose.js)

/** A Brute's fur: short strands in light and dark, over a near-white base the body colour tints. */
let furTex = null;
/**
 * The All-Seeing Eye's white (your mockups): a pale, faintly pink sclera
 * with branching red veins. Laid on a sphere whose pole is at its back (see
 * createEnemyView), so the canvas's top is the back of the eye and its
 * bottom the front: the veins grow from the back and fade before the iris.
 */
let eyeTex = null;
function eyeVeinTexture() {
  if (eyeTex) return eyeTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, '#ecc6bc');
  grad.addColorStop(0.55, '#f6e4dd');
  grad.addColorStop(1, '#fbf1ec');
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.lineCap = 'round';
  // A vein wanders down from (x, y), thinning, forking now and then.
  const vein = (x, y, a, w, len, depth) => {
    for (let i = 0; i < len && w > 0.35; i++) {
      const nx = x + Math.sin(a) * 5;
      const ny = y + Math.cos(a) * 5;
      const fade = Math.min(1, Math.max(0, (c.height * 0.84 - ny) / (c.height * 0.2))); // right up to the iris, then gone
      g.strokeStyle = `rgba(${200 + rnd() * 30 | 0}, ${50 + rnd() * 25 | 0}, ${40 + rnd() * 20 | 0}, ${0.85 * fade})`;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      // (Wrapping round the back: draw it at the far side too.)
      if (nx < 8 || nx > c.width - 8) {
        g.beginPath();
        g.moveTo(x + (nx < 8 ? c.width : -c.width), y);
        g.lineTo(nx + (nx < 8 ? c.width : -c.width), ny);
        g.stroke();
      }
      x = nx;
      y = ny;
      a += (rnd() - 0.5) * 0.7;
      w *= 0.975;
      if (depth < 3 && rnd() < 0.09) vein(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), w * 0.65, len * 0.5, depth + 1);
    }
  };
  for (let i = 0; i < 12; i++) vein((i / 12) * c.width + rnd() * 30, rnd() * 20, (rnd() - 0.5) * 0.6, 4.4 + rnd() * 2, 46 + rnd() * 10, 0);
  eyeTex = new THREE.CanvasTexture(c);
  eyeTex.colorSpace = THREE.SRGBColorSpace;
  eyeTex.wrapS = THREE.RepeatWrapping;
  eyeTex.anisotropy = 4;
  return eyeTex;
}
/** The eye's iris (your mockups), green or `angry` red: streaked, a dark rim and pupil, a highlight, in a soft socket ring. */
const irisTexs = {};
function irisTexture(angry) {
  const key = angry ? 'angry' : 'calm';
  if (irisTexs[key]) return irisTexs[key];
  const E = CONFIG.render.eye;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const cx = S / 2;
  // The drawing spans faceCap's 1.7 ball radii: radii in px from ball radii.
  const px = (k) => (k / 1.7) * S;
  const R = px(E.irisSize);
  const col = new THREE.Color(angry ? E.irisAngry : E.irisCalm);
  const css = (k, a = 1) => `rgba(${Math.min(255, col.r * 255 * k) | 0}, ${Math.min(255, col.g * 255 * k) | 0}, ${Math.min(255, col.b * 255 * k) | 0}, ${a})`;
  // The socket: a soft shaded ring round the iris.
  const sock = g.createRadialGradient(cx, cx, R * 0.98, cx, cx, R * 1.28);
  sock.addColorStop(0, 'rgba(120, 60, 50, 0.45)');
  sock.addColorStop(0.35, 'rgba(255, 240, 235, 0.55)');
  sock.addColorStop(1, 'rgba(255, 240, 235, 0)');
  g.fillStyle = sock;
  g.beginPath();
  g.arc(cx, cx, R * 1.28, 0, Math.PI * 2);
  g.fill();
  // The iris: light at the pupil, deeper out to a dark rim.
  const ir = g.createRadialGradient(cx, cx, R * 0.2, cx, cx, R);
  ir.addColorStop(0, css(1.35));
  ir.addColorStop(0.75, css(1));
  ir.addColorStop(1, css(0.45));
  g.fillStyle = ir;
  g.beginPath();
  g.arc(cx, cx, R, 0, Math.PI * 2);
  g.fill();
  // Streaks out from the pupil.
  let seed = angry ? 5 : 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2;
    const r0 = R * (0.36 + rnd() * 0.1);
    const r1 = R * (0.7 + rnd() * 0.25);
    g.strokeStyle = rnd() < 0.5 ? css(1.6, 0.35) : css(0.55, 0.3);
    g.lineWidth = 1 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cx + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * r1, cx + Math.sin(a) * r1);
    g.stroke();
  }
  // The rim.
  g.strokeStyle = 'rgba(20, 10, 8, 0.75)';
  g.lineWidth = R * 0.07;
  g.beginPath();
  g.arc(cx, cx, R * 0.97, 0, Math.PI * 2);
  g.stroke();
  // The pupil.
  const pu = g.createRadialGradient(cx - R * 0.08, cx - R * 0.08, R * 0.05, cx, cx, R * 0.42);
  pu.addColorStop(0, '#2a2422');
  pu.addColorStop(1, '#050404');
  g.fillStyle = pu;
  g.beginPath();
  g.arc(cx, cx, R * 0.42, 0, Math.PI * 2);
  g.fill();
  // The highlight, up and right.
  g.fillStyle = 'rgba(255, 255, 255, 0.92)';
  g.beginPath();
  g.ellipse(cx + R * 0.32, cx - R * 0.36, R * 0.15, R * 0.11, -0.5, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (irisTexs[key] = t);
}

function furTexture() {
  if (furTex) return furTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, c.width, c.height);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.lineCap = 'round';
  // Clumps first (soft light and dark patches), then strands, mostly running down the ball.
  for (let i = 0; i < 90; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.07)';
    g.beginPath();
    g.ellipse(rnd() * c.width, rnd() * c.height, 10 + rnd() * 24, 6 + rnd() * 12, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * c.width;
    const y = rnd() * c.height;
    const len = 7 + rnd() * 10;
    const a = Math.PI / 2 + (rnd() - 0.5) * 0.9; // downward, with a little sway
    const light = rnd() < 0.45;
    g.strokeStyle = light ? `rgba(255,255,255,${0.25 + rnd() * 0.3})` : `rgba(0,0,0,${0.1 + rnd() * 0.15})`; // soft strands (lightened at your request)
    g.lineWidth = 1.2 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a + 0.4) * len * 0.5, y + Math.sin(a) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  furTex = new THREE.CanvasTexture(c);
  furTex.colorSpace = THREE.SRGBColorSpace;
  furTex.wrapS = THREE.RepeatWrapping;
  furTex.anisotropy = 4;
  return furTex;
}

/**
 * A beach ball's skin: six gores from pole to pole (the sphere's u runs round
 * its middle), pink, cream, blue, cream, yellow, cream, as in your mockup;
 * the face sits on a cream gore (the body turns with the face).
 */
let beachTex = null;
function beachTexture() {
  if (beachTex) return beachTex;
  const B = CONFIG.render.beachBall;
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 16;
  const g = c.getContext('2d');
  B.gores.forEach((hex, i) => {
    g.fillStyle = `#${hex.toString(16).padStart(6, '0')}`;
    g.fillRect((i * c.width) / B.gores.length, 0, c.width / B.gores.length + 1, c.height);
  });
  beachTex = new THREE.CanvasTexture(c);
  beachTex.colorSpace = THREE.SRGBColorSpace;
  beachTex.wrapS = THREE.RepeatWrapping;
  beachTex.offset.x = B.goreOffset; // a cream gore under the face
  return beachTex;
}
/** The beach ball's valve cap at its top pole: a little cream disc with a raised ring. */
function beachValve(r) {
  const g = new THREE.Group();
  const cream = clearOccluder(toonMaterial(0xf6ecdc));
  const discGeo = new THREE.CylinderGeometry(r * 0.17, r * 0.19, r * 0.05, 20);
  const hull = new THREE.Mesh(discGeo, outlineHullMaterial);
  hull.scale.set(1.1, 1.4, 1.1);
  g.add(hull, new THREE.Mesh(discGeo, cream));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.09, r * 0.025, 6, 16).rotateX(Math.PI / 2), cream);
  ring.position.y = r * 0.04;
  g.add(ring);
  g.position.y = r * 0.99;
  return g;
}

/**
 * A Golem's body (your concept and your notes on it): tightly packed stone
 * masses, not a smooth sphere with cracks. Each stone is the patch of sphere
 * nearest its seed, raised into a low-poly block: cut by a few flat planes
 * tipped this way and that (so it has broad facets), each stone its own
 * shade of terracotta or sandstone and each facet a touch lighter or
 * darker. Between stones, wide V-shaped crevices with flat walls, shaded
 * dark, so they read as gaps. Round the face (+z, where the face sits as
 * the body turns with it): a heavy brow stone over each eye and a broad jaw
 * stone under the mouth, standing out further, the cheeks between set
 * back. The silhouette stays round: stones stay within a few hundredths of
 * the radius.
 */
function golemStones(r, id = '') {
  const G = CONFIG.render.golem;
  const S = G.stones;
  let seed = 7;
  for (const ch of String(id)) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
  // The face's stones first (fixed, so every golem has its brow and jaw),
  // then the rest, spread round the sphere, kept clear of the face's.
  const stones = [
    { dir: v3(-0.34, 0.44, 0.83), h: S.brow, brow: true },
    { dir: v3(0.34, 0.44, 0.83), h: S.brow, brow: true },
    { dir: v3(0, -0.6, 0.8), h: S.jaw, jaw: true },
    { dir: v3(-0.62, -0.08, 0.78), h: 0.99 }, // cheeks, set back
    { dir: v3(0.62, -0.08, 0.78), h: 0.99 },
    { dir: v3(0, 0.05, 1), h: 0.975 }, // the middle of the face, between the eyes and mouth
  ];
  const rest = S.count;
  for (let i = 0; i < rest * 3 && stones.length < 6 + rest; i++) {
    const y = 1 - ((i + 0.5) / (rest * 3)) * 2;
    const rr = Math.sqrt(1 - y * y);
    const a = i * 2.39996 + rnd() * 0.5;
    const d = v3(Math.cos(a) * rr + (rnd() - 0.5) * 0.3, y + (rnd() - 0.5) * 0.3, Math.sin(a) * rr + (rnd() - 0.5) * 0.3);
    if (stones.some((s) => s.dir.angleTo(d) < 0.62)) continue;
    stones.push({ dir: d, h: S.height[0] + rnd() * (S.height[1] - S.height[0]) });
  }
  // Each stone: its shade, and its facets (planes: a normal tipped from its
  // direction, at its height), each facet with its own tone.
  const up = new THREE.Vector3();
  for (const s of stones) {
    s.color = new THREE.Color(S.palette[Math.floor(rnd() * S.palette.length)]);
    up.set(0, 1, 0);
    if (Math.abs(s.dir.y) > 0.9) up.set(1, 0, 0);
    const t1 = new THREE.Vector3().crossVectors(s.dir, up).normalize();
    const t2 = new THREE.Vector3().crossVectors(s.dir, t1).normalize();
    s.planes = [];
    const nf = S.facets;
    for (let j = 0; j < nf; j++) {
      const a = (j / nf) * Math.PI * 2 + rnd() * 0.8;
      const tilt = S.tilt * (0.55 + rnd() * 0.6);
      const n = s.dir.clone().addScaledVector(t1, Math.cos(a) * tilt).addScaledVector(t2, Math.sin(a) * tilt).normalize();
      s.planes.push({ n, tone: 1 + (rnd() - 0.5) * 2 * S.facetTone });
    }
    // The brow stones' facets tip down over the eyes; the jaw's up under the mouth (a heavier look).
    if (s.brow) s.planes.push({ n: s.dir.clone().add(new THREE.Vector3(0, -0.55, 0.15)).normalize(), tone: 0.82 });
    if (s.jaw) s.planes.push({ n: s.dir.clone().add(new THREE.Vector3(0, 0.5, 0.1)).normalize(), tone: 0.9 });
    // A flat top (facing straight out), the stone's largest face.
    s.planes.push({ n: s.dir.clone(), tone: 1.04 });
  }
  const geo = new THREE.IcosahedronGeometry(r, G.detail);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const dark = new THREE.Color(S.creviceColor);
  const c = new THREE.Color();
  const d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    // Its stone, and how far into it (to the nearest edge with a neighbour).
    let s1 = null;
    let a1 = Infinity;
    let a2 = Infinity;
    for (const s of stones) {
      const a = d.angleTo(s.dir);
      if (a < a1) {
        a2 = a1;
        a1 = a;
        s1 = s;
      } else if (a < a2) a2 = a;
    }
    const edge = (a2 - a1) / 2; // angle from the border between the two stones
    // The stone's block: the nearest of its planes along this direction.
    let k = Infinity;
    let face = null;
    for (const p of s1.planes) {
      const dot = d.dot(p.n);
      if (dot <= 0.2) continue;
      const t = s1.h / dot;
      if (t < k) {
        k = t;
        face = p;
      }
    }
    k = Math.min(k, s1.h + 0.04);
    // The crevice: a V of flat walls down to its floor.
    const floor = 1 - S.creviceDepth;
    const wall = floor + (edge / S.crevice) * (s1.h - floor) * 1.6;
    const inCrevice = wall < k;
    if (inCrevice) k = wall;
    pos.setXYZ(i, d.x * r * k, d.y * r * k, d.z * r * k);
    c.copy(s1.color).multiplyScalar(face.tone);
    if (inCrevice) c.lerp(dark, Math.min(1, 0.55 + 0.45 * (1 - edge / S.crevice)));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * A Golem's body (your concept): a sphere of rounded rock chunks, each its
 * own dome, chiselled flat (flat-shaded facets), with dark seams between.
 * Cells round seed points on the sphere (one per chunk, jittered per golem);
 * the face's patch (round +z, where the face sits as the body turns with it)
 * is kept low and smooth so the face holes sit on it.
 */
function golemRock(r, id = '', G = CONFIG.render.golem) {
  let seed = 7;
  for (const ch of String(id)) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const seeds = [];
  const n = G.chunks;
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const rr = Math.sqrt(1 - y * y);
    const a = i * 2.39996 + rnd() * 0.6;
    const v = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
    v.x += (rnd() - 0.5) * 0.25;
    v.y += (rnd() - 0.5) * 0.25;
    v.z += (rnd() - 0.5) * 0.25;
    seeds.push({ v: v.normalize(), h: 1 + (rnd() - 0.5) * G.chunkVary, tone: 1 + (rnd() - 0.5) * G.toneVary });
  }
  const geo = new THREE.IcosahedronGeometry(r, G.detail);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color(G.color);
  const seam = new THREE.Color(G.seamColor);
  const c = new THREE.Color();
  const d = new THREE.Vector3();
  const cell = Math.sqrt((4 * Math.PI) / n) * 0.7; // a chunk's rough radius (chord)
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    let f1 = Infinity;
    let f2 = Infinity;
    let near = null;
    for (const s of seeds) {
      const dist = d.distanceTo(s.v);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
        near = s;
      } else if (dist < f2) f2 = dist;
    }
    const edge = f2 - f1; // 0 on a seam
    const groove = 1 - THREE.MathUtils.smoothstep(edge, 0, G.seamWidth);
    const dome = Math.sqrt(Math.max(0, 1 - (f1 / cell) ** 2));
    let k = 1 + G.bulge * dome * near.h - G.seamDepth * groove;
    // The face's patch: lower and smoother, so the face lies on it.
    const facing = THREE.MathUtils.smoothstep(d.z, 0.7, 0.95) * G.faceFlat;
    k = THREE.MathUtils.lerp(k, 1 + G.bulge * 0.5 - G.seamDepth * groove * 0.6, facing);
    pos.setXYZ(i, d.x * r * k, d.y * r * k, d.z * r * k);
    c.copy(base).multiplyScalar(near.tone * (0.85 + 0.15 * dome)).lerp(seam, groove);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const eyeDir = new THREE.Vector3();
const eyeGoal = new THREE.Quaternion();
const eyeFlush = new THREE.Color();

export function createEnemyView(ball) {
  const r = ball.radius;
  const group = new THREE.Group();

  const color = (ball.type && CONFIG.enemy.types[ball.type].color) ?? CONFIG.colors.enemy;
  let poisonShown = false;
  // A Brute is furry: a painted coat of short strands (its shape cue next to the similar-sized Golem).
  // A Rubber is a beach ball (your mockup): coloured gores and a valve cap.
  const beach = ball.type === 'rubber';
  // A training dummy (your mockup): a watermelon in a stitched burlap sack, its face painted on.
  const dummy = ball.type === 'dummy';
  // The All-Seeing Eye (your mockups): a veined eyeball, its iris always on you.
  const eye = ball.type === 'eye';
  // Each goblin is a little different (goblinVariant): its own dirt, scar or none, hat and skin tone.
  const gv = !ball.type && CONFIG.render.goblin ? goblinVariant(ball.id) : null;
  const skin = gv ? { map: goblinSkin(gv) } : ball.type === 'brute' ? { map: furTexture() } : beach ? { map: beachTexture() } : dummy ? { map: dummyTexture() } : eye ? { map: eyeVeinTexture() } : {};
  const painted = beach || dummy || eye || (!ball.type && !!CONFIG.render.goblin); // (its texture carries its colours)
  const body = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), clearOccluder(toonMaterial(painted ? 0xffffff : color, skin)));
  if (beach) body.add(beachValve(r));
  if (dummy) body.add(dummyKnot(r));
  if (eye) body.geometry = new THREE.SphereGeometry(r, 40, 24).rotateX(-Math.PI / 2); // (its pole at the back, where the veins start)
  body.position.y = r;
  const outline = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), outlineHullMaterial);
  outline.scale.setScalar(CONFIG.render.outlineScale);
  outline.position.y = r;

  // A bomb has no face: it's a thing, not a creature (it never attacks).
  // Its face is painted on the ball and rolls with it, then comes round to the
  // front as it comes to rest, and looks about (faces.js faceRoller).
  // A goblin (the basic enemy) has its own faces.
  const goblin = !ball.type && !!CONFIG.render.goblin;
  // A Jekyll left alone keeps its eyes closed (dozing, the calm face's blink); provoked, they open, angry.
  const brute = ball.type === 'brute';
  const jekyll = ball.type === 'jekyll';
  const spider = ball.type === 'tarantula';
  const ghost = ball.type === 'ghost'; // a sheet, gliding (your mockup)
  const golem = ball.type === 'golem'; // a ball of rock chunks, its face holes in the rock (your concept)
  const lavaGolem = ball.type === 'lavaGolem'; // the same rock, dark crust over a molten core (your sheet)
  let zzz = null; // a sleeping Jekyll's floating Z's
  // A Jekyll: asleep (snoring) until hit; woken it howls (><); attacking, its eyes glow yellow.
  // A Rubber (your beach ball sheet): cool when idle, glancing the way it looks; thrilled to see you (and to attack).
  let glance = 1;
  const calm = lavaGolem ? lavaIdleFace : golem ? golemIdleFace : ghost ? ghostIdleFace : beach ? () => beachCoolFace(glance) : goblin ? goblinCalmFace : brute ? bruteCalmFace : spider ? tarantulaCalmFace : jekyll ? () => jekyllSleepFace() : calmFace;
  const angryLook = lavaGolem ? () => (ball.lunging ? lavaMeanFace() : lavaSurprisedFace()) : golem ? () => (ball.lunging ? golemAttackFace() : golemAwareFace()) : ghost ? () => (ball.lunging ? ghostAttackFace() : ghostAwareFace()) : beach ? beachExcitedFace : goblin ? goblinAngryFace : brute ? bruteAngryFace : spider ? tarantulaAngryFace : jekyll ? () => (ball.jekyllAttack ? jekyllAttackFace() : jekyllWokenFace()) : angryFace;
  const cap = ball.type === 'bomb' || ball.type === 'gold' || dummy || eye ? null : faceCap(calm(), ghost ? r * CONFIG.render.ghost.faceOut : golem ? r * CONFIG.render.golem.faceOut : lavaGolem ? r * CONFIG.render.lavaGolem.faceOut : r); // (a dummy's face is painted on its sack; a ghost's sits on its sheet)
  if (ghost) cap.pivot.position.y = r;
  const face = cap?.face ?? null;
  const patterned = ball.type === 'brute' || ball.type === 'golem' || lavaGolem || (!ball.type && !!CONFIG.render.goblin); // (a goblin's blotches too)
  let angry = false;
  const rollFace = cap ? faceRoller(cap.pivot, r, ball.x, ball.z, { walk: spider || ghost }) : null; // (spiders walk and ghosts glide: they turn to face the way they go, never rolling)

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 24), shadowMaterial);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.005;

  // A Ghost (your mockup): the ball under a white sheet, a rounded dome
  // falling in soft folds to a wavy hem on the floor.
  let sheet = null;
  if (ghost) {
    sheet = ghostSheet(r);
    body.geometry = sheet.geometry;
    body.material.color.set(CONFIG.render.ghost.color);
    body.position.y = 0;
    outline.geometry = sheet.hull;
    outline.scale.setScalar(1);
    outline.position.y = 0;
  }
  group.add(shadow, outline, body);
  if (cap) group.add(cap.pivot);
  // The eye's iris: green, with a red one over it that fades in while it sees
  // you; both on one pivot that turns to look at you (and the white with it).
  let iris = null;
  if (eye) {
    const calmIris = faceCap(irisTexture(false), r);
    const angryIris = faceCap(irisTexture(true), r * 1.003);
    angryIris.face.material.opacity = 0;
    calmIris.pivot.add(angryIris.face);
    group.add(calmIris.pivot);
    iris = { pivot: calmIris.pivot, red: angryIris.face.material, heat: 0, placed: false, t: 0 };
  }
  // A Tarantula stands up on eight legs (walking them, below), hairy.
  const legs = spider ? spiderLegs(r) : null;
  if (spider) {
    const lift = r * CONFIG.render.tarantula.lift;
    for (const o of [body, outline, cap.pivot]) o.position.y += lift;
    body.add(spiderBristles(r));
    group.add(legs.object);
  }
  // A Golem that will still split is cracked round the middle like an egg
  // about to hatch (the last, smallest pieces just die, so they're whole).
  // A Golem (your concept): a ball of rounded rock chunks, chiselled, with dark seams between them.
  if (golem || lavaGolem) {
    body.geometry = lavaGolem ? golemRock(r, ball.id, CONFIG.render.lavaGolem) : golemStones(r, ball.id);
    body.material = clearOccluder(toonMaterial(0xffffff, { vertexColors: true, flatShading: true }));
    // (The outline grown along smooth normals: the facets' own would split it into shards.)
    const smooth = mergeVertices(body.geometry.clone().deleteAttribute('color').deleteAttribute('normal').deleteAttribute('uv'));
    outline.geometry = grownCopy(smooth, r * 0.05);
    outline.scale.setScalar(1);
  }
  // A Lava Golem's molten core, glowing through the seams of its crust
  // (unlit, so it always looks hot); a child of the body, so it rolls with it.
  if (lavaGolem) {
    const L = CONFIG.render.lavaGolem;
    body.add(new THREE.Mesh(new THREE.SphereGeometry(r * L.coreRadius, 32, 20), new THREE.MeshBasicMaterial({ color: L.coreColor })));
  }

  // A bomb has a fuse on top (its shape cue, not just its colour). Once lit
  // the body turns red and a spark flickers at the fuse's tip; the fuse
  // burns shorter with each step, so the countdown reads without colour.
  let spark = null;
  let fuse = null;
  const FUSE_LEN = 0.22;
  if (ball.type === 'bomb') {
    fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, FUSE_LEN, 8).translate(0, FUSE_LEN / 2, 0), toonMaterial(0xc9b48a));
    fuse.position.set(0, r * 2 - 0.05, 0);
    fuse.rotation.z = -0.35;
    spark = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    spark.visible = false;
    fuse.add(spark);
    group.add(fuse);
  }
  let sparkT = 0;

  // A Sticky Icky has blobs of goop stuck on it (its shape cue).
  if (ball.type === 'sticky') {
    // Neon lime blobs (they were dark green), outlined, on its lower half (the helmet covers the top).
    const goop = toonMaterial(CONFIG.render.stickyHelm.goopColor);
    for (const [ang, h, s] of [[0.4, 0.3, 0.085], [2.3, 0.15, 0.07], [4.1, 0.42, 0.075], [5.4, 0.1, 0.06], [1.2, 0.5, 0.065], [3.2, 0.35, 0.06]]) {
      const geo = new THREE.SphereGeometry(r * s * 4, 10, 8);
      const blob = new THREE.Group();
      const hull = new THREE.Mesh(geo, outlineHullMaterial);
      hull.scale.setScalar(1.18);
      blob.add(hull, new THREE.Mesh(geo, goop));
      const y = r * (0.3 + h * 1.4);
      const rr = Math.sqrt(Math.max(0, r * r - (y - r) ** 2)) * 0.97;
      blob.position.set(Math.cos(ang) * rr, y, Math.sin(ang) * rr);
      blob.scale.set(1, 1.3, 1); // a little drippy
      group.add(blob);
    }
  }
  // A basic enemy is a goblin (design doc: Goblins): a floppy felt hat that
  // stays upright on top while the ball rolls under it, and one floating fist
  // beside it. The hat flies off when it dies (as a helmet would).
  let helmet = null;
  let helmetFly = null; // once it pops off: { vx, vy, vz, spin, t }
  let hat = null;
  const fists = []; // { mesh, side, cfg }: floating fists (a goblin's one, a Brute's two)
  if (!ball.type && CONFIG.render.goblin) {
    hat = goblinHat(r, gv);
    helmet = hat; // flies off on death like the helmet
    group.add(hat);
    if (CONFIG.render.enemyFists) {
      const fist = goblinFist(r, color, 0.4, goblinSkin(gv)); // (grubby like the rest of it)
      group.add(fist);
      fists.push({ mesh: fist, side: 1, cfg: CONFIG.render.goblin });
    }
    // Tiny pointy ears, on the face's pivot so they roll and turn with the face.
    if (cap) cap.pivot.add(goblinEars(r, new THREE.Color(color).multiplyScalar(gv.tone)));
  }
  // A Brute (your mockup): a steel helmet with a red plume (upright, wobbling,
  // flying off at 1 HP like the hats), a snout (and painted teeth) on its face, two
  // big fists, and a shaggy coat of fur tufts.
  if (brute) {
    const B = CONFIG.render.brute;
    hat = bruteHelmet(r);
    helmet = hat;
    group.add(hat);
    for (const side of CONFIG.render.enemyFists ? [-1, 1] : []) {
      const f = goblinFist(r, new THREE.Color(color).multiplyScalar(0.9), B.fistSize);
      f.scale.x *= side; // the left one mirrored (its thumb on the inside)
      group.add(f);
      fists.push({ mesh: f, side, cfg: B });
    }
    if (cap) cap.pivot.add(bruteSnout(r, color));
    body.add(furCoat(r, color));
  }
  // A Jekyll wears a nightcap (your mockup): it's always dozing until provoked.
  if (ball.type === 'jekyll') {
    hat = nightcap(r);
    helmet = hat;
    group.add(hat);
    // His bulbous nose, on the face's pivot (it rolls and turns with the face).
    if (cap) cap.pivot.add(jekyllNose(r));
    // "Z"s drifting up from him while he sleeps.
    zzz = snoreZs(r);
    group.add(zzz.object);
  }
  // A Sticky Icky wears a spiked steel-blue helmet, slimed (your mockup): upright, wobbling, off at 1 HP like the hats.
  if (ball.type === 'sticky') {
    hat = stickyHelm(r);
    helmet = hat;
    group.add(hat);
  }
  // An Ice ball wears an ushanka (its shape cue, not just its colour): the same upright, wobbling, flying-off hat.
  if (ball.type === 'ice') {
    hat = ushanka(r);
    helmet = hat;
    group.add(hat);
  }
  const hatForward = ball.type === 'ice' ? CONFIG.render.ushanka.forward : brute ? CONFIG.render.brute.helmetForward : ball.type === 'sticky' ? CONFIG.render.stickyHelm.forward : ball.type === 'jekyll' ? CONFIG.render.nightcap.forward : CONFIG.render.goblin?.hatForward ?? 0;
  if (!ball.type && CONFIG.render.helmet && ball.hp >= 2 && !hat) {
    const R = CONFIG.render;
    const hr = r * R.helmetScale;
    const cap = new THREE.SphereGeometry(hr, 28, 10, 0, Math.PI * 2, 0, R.helmetCover);
    helmet = new THREE.Group();
    const shell = new THREE.Mesh(cap, toonMaterial(R.helmetColor, { side: THREE.DoubleSide }));
    // The outline: a slightly bigger back-faced copy, which also darkens the inside of the cap.
    const hull = new THREE.Mesh(cap, outlineHullMaterial);
    hull.scale.setScalar(CONFIG.render.outlineScale);
    const rimR = hr * Math.sin(R.helmetCover);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(rimR, hr * 0.07, 6, 28), toonMaterial(R.helmetRimColor));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = hr * Math.cos(R.helmetCover);
    helmet.add(hull, shell, rim);
    helmet.position.y = r;
    group.add(helmet);
  }
  // Rocks the helmet back, away from wherever the face sits on the ball now
  // (toward the camera, slid by where it looks), easing so it wobbles rather
  // than snaps. The first call places it outright.
  const UP = new THREE.Vector3(0, 1, 0);
  const helmetUp = new THREE.Vector3();
  const helmetGoal = new THREE.Quaternion();
  const faceAt = new THREE.Vector3();
  let helmetPlaced = false;
  function rockHelmet(dt) {
    if (!helmet || helmetFly || !face || helmet === hat) return;
    const R = CONFIG.render;
    // The face's direction from the ball's centre: the helmet tips the other
    // way, as far as it takes to keep helmetClear between the face's middle
    // and its crown, so the higher the face (looking up), the further back.
    faceAt.set(0, 0, 1).applyQuaternion(cap.pivot.quaternion);
    const fx = faceAt.x;
    const fy = faceAt.y;
    const fz = faceAt.z;
    const len = Math.hypot(fx, fz) || 1;
    const faceAngle = Math.atan2(len, fy); // from straight up
    const tilt = Math.min(R.helmetTiltMax, Math.max(R.helmetTiltMin, R.helmetClear - faceAngle));
    helmetUp.set(-fx / len, 0, -fz / len).multiplyScalar(Math.sin(tilt)).addScaledVector(UP, Math.cos(tilt)).normalize();
    helmetGoal.setFromUnitVectors(UP, helmetUp);
    if (!helmetPlaced || dt <= 0) helmet.quaternion.copy(helmetGoal);
    else helmet.quaternion.slerp(helmetGoal, 1 - Math.exp(-R.helmetRockRate * dt));
    helmetPlaced = true;
  }
  /** The helmet pops off (into the scene, so it outlives a shrinking ball): up, away and tumbling. */
  function popHelmet() {
    if (!helmet || helmetFly || !group.parent) return;
    group.parent.attach(helmet);
    if (helmet === hat) ball.hatOff = true; // its labels drop to a bare head's height
    const a = Math.random() * Math.PI * 2;
    helmetFly = { vx: Math.cos(a) * 1.2, vy: 3.2, vz: Math.sin(a) * 1.2, spin: 9 + Math.random() * 5, axis: new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), t: 0 };
  }
  // The hat leans back against the way the ball is going (on a spring), so
  // it wobbles when the ball starts, stops or bounces; and it follows the
  // face's gaze (ball.look), tilting and turning toward it like a head.
  const hatTilt = { x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0 };
  function wobbleHat(dt) {
    if (dt <= 0) return;
    const G = CONFIG.render.goblin;
    // Where it looks, on the ground (screen right is +x, screen up is -z).
    const L = ball.look;
    let lx = 0;
    let lz = 0;
    if (L && L.amount > 0) {
      const gx = L.sx ?? L.x;
      const gz = L.sy != null ? -L.sy : L.z;
      const len = Math.hypot(gx, gz) || 1;
      lx = (gx / len) * Math.min(1, L.amount);
      lz = (gz / len) * Math.min(1, L.amount);
    }
    const tx = THREE.MathUtils.clamp(-ball.vz * G.hatLean, -0.35, 0.35) + lz * G.hatLook; // about x: back from motion along z; back further looking up
    const tz = THREE.MathUtils.clamp(ball.vx * G.hatLean, -0.35, 0.35) - lx * G.hatLook; // about z: back from motion along x; over toward a look to the side
    const ty = lx * G.hatLookTurn; // and turned toward it (its front toward +x for a look right)
    // In small steps: one long frame (back from another window or tab) in a
    // single step threw the stiff spring into a spin.
    const n = Math.ceil(dt / (1 / 120));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      for (const [k, v, t] of [['x', 'vx', tx], ['z', 'vz', tz], ['y', 'vy', ty]]) {
        hatTilt[v] += ((t - hatTilt[k]) * G.hatSpring - hatTilt[v] * G.hatDamp) * h;
        hatTilt[k] += hatTilt[v] * h;
      }
    }
    hat.rotation.set(hatForward + hatTilt.x, hatTilt.y, hatTilt.z);
  }
  // The fist floats at its side, bobbing; shakes when angry; drops when
  // hurt; trails behind when the ball moves.
  let fistT = Math.random() * 10;
  const fistAt = new THREE.Vector3();
  function moveFist(dt) {
    fistT += dt;
    const hurt = ouchLeft > 0 && ouchLeft < Infinity;
    for (const { mesh, side, cfg: G } of fists) {
      // (A Brute's two bob out of step, one shaking a beat behind the other.)
      const t = fistT + (side < 0 ? 0.7 : 0);
      const shake = angry && !hurt ? Math.sin(t * 22) * 0.035 : 0;
      fistAt.set(
        side * r * G.fistOut - THREE.MathUtils.clamp(ball.vx * 0.03, -0.15, 0.15),
        r * G.fistUp + Math.sin(t * 2.4) * 0.025 + (angry && !hurt ? 0.07 : 0) - (hurt ? 0.1 : 0) + shake,
        r * (G.fistForward ?? 0.35) - THREE.MathUtils.clamp(ball.vz * 0.03, -0.15, 0.15),
      );
      mesh.position.lerp(fistAt, 1 - Math.exp(-14 * dt));
      mesh.rotation.z = side * ((angry ? -0.5 : -0.2) + shake * 4);
    }
  }
  let ouchLeft = 0; // seconds left on the ouch face
  let ouchFrom = null; // the ball that hurt it: the wincing face looks at it
  const winceLook = { x: 0, z: 0, amount: 1 };
  // The face it's wearing (open-eyed); what shows can be its blink.
  let faceTex = face?.material.map ?? null;
  const blink = createBlinker();
  function showFace(tex) {
    faceTex = tex;
    setMap(tex);
  }
  function setMap(tex) {
    if (face.material.map === tex) return;
    face.material.map = tex;
    face.material.needsUpdate = true;
  }
  let ghostOpacity = ball.phased ? CONFIG.enemy.types.ghost.fadedOpacity : 1;
  let frontFade = 1; // see-through in front of your skull's close-up (fadeFront)
  let fadingFront = false;
  let shownOpacity = 1;

  let dying = -1;
  // How it dies (die(style)): 'pop' (a quick swell, then shrink away),
  // 'vanish' (gone at once: the effects carry the death, shards, rubble,
  // goop or dust) or 'deflate' (a Rubber: it shudders as it goes thin and
  // flat like a balloon losing its air, then shrinks away).
  let deathStyle = 'pop';
  let deathDur = 0.25;
  let hopT = -1; // seconds into a hop (spotting you), or -1
  let rageT = 0; // an enraged Jekyll's shaking clock
  let glowT = 0;
  let lastRollX = ball.x; // a beach ball's free roll
  let lastRollZ = ball.z;
  const rollQ = new THREE.Quaternion();
  const rollAxis = new THREE.Vector3();
  let snoreT = Math.random() * 3; // a dozing Jekyll's snore clock (each out of step)
  let rageHop = 0; // seconds to its next angry hop
  let falling = false;

  // Breathing (breathe.js): everything of the ball's, hat and fist included,
  // in a group that swells and settles at rest.
  const breath = new THREE.Group();
  const breathe = createBreather();
  for (const o of [...group.children]) breath.add(o);
  // The hop (spotting you) lifts and squashes all of it but the shadow.
  const hopper = new THREE.Group();
  hopper.add(breath);
  // Squash and stretch (squash.js): every impact squashes all of it along the hit's line; a Rubber wobbles.
  const squash = createSquash(r, beach ? 'rubber' : brute ? 'brute' : 'default');
  squash.inner.add(hopper);
  group.add(squash.object);
  breath.remove(shadow);
  group.add(shadow);
  // A Tarantula tumbles when it's knocked: all of it rolls about its middle
  // (the tumbler), then rights itself (see the update).
  let tumbler = null;
  if (spider) {
    const mid = r * (1 + CONFIG.render.tarantula.lift);
    tumbler = new THREE.Group();
    tumbler.position.y = mid;
    const inner = new THREE.Group();
    inner.position.y = -mid;
    for (const o of [...breath.children]) inner.add(o);
    tumbler.add(inner);
    breath.add(tumbler);
  }
  let tumble = 'no'; // 'no', 'rolling', 'righting'
  let tumbleT = 0;
  let landT = -1;
  let tumbleX = ball.x;
  let tumbleZ = ball.z;
  const tumbleFrom = new THREE.Quaternion();
  const upright = new THREE.Quaternion();

  // The hop: the ball and all it wears rise and fall on an arc (the shadow
  // stays on the floor, shrinking a little), stretching tall on the way up
  // and squashing as it lands.
  function hopStep(dt) {
    if (hopT < 0) return;
    const R = CONFIG.render;
    hopT += dt;
    const t = hopT / R.enemyHopSeconds;
    const done = t >= 1.25; // a short squash after landing
    const air = t < 1 ? Math.sin(Math.PI * t) : 0;
    const y = air * R.enemyHopHeight;
    // Stretch rising, squash at take-off and landing.
    const sq = t < 1 ? (t < 0.5 ? 1 : -0.4) * R.enemyHopSquash * Math.sin(Math.PI * Math.min(1, t * 2)) : -R.enemyHopSquash * Math.sin(Math.PI * Math.min(1, (t - 1) / 0.25));
    const sy = done ? 1 : 1 + sq;
    const sxz = done ? 1 : 1 - sq * 0.5;
    hopper.position.y = done ? 0 : y;
    hopper.scale.set(sxz, sy, sxz);
    shadow.scale.setScalar(1 - 0.3 * air);
    if (done) hopT = -1;
  }

  return {
    object: group,
    /** See-through (on) while it stands in front of your skull's close-up; eases back after. */
    fadeFront(on) {
      fadingFront = on;
    },
    update(dt) {
      group.position.set(ball.x, 0, ball.z);
      hopStep(dt);
      squash.update(dt);
      // Wincing: the face holds still, turned to whoever hit it (if anyone).
      const wincing = ouchLeft > 0 && dying < 0;
      if (wincing && ouchFrom) {
        const dx = ouchFrom.x - ball.x;
        const dz = ouchFrom.z - ball.z;
        const d = Math.hypot(dx, dz) || 1;
        winceLook.x = dx / d;
        winceLook.z = dz / d;
      }
      // (A tumbling Tarantula's face rolls with it, not turning on its own.)
      rollFace?.(ball, wincing && ouchFrom ? winceLook : ball.look, tumble !== 'no' ? 0 : dt, wincing);
      // A patterned body (a Brute's fur, a Golem's cracks) turns with the face, so it rolls with the ball.
      if (patterned && cap) body.quaternion.copy(cap.pivot.quaternion);
      // A ghost's sheet turns (only about upright) with its face, and its hem ripples, more as it glides.
      if (sheet) {
        faceAt.set(0, 0, 1).applyQuaternion(cap.pivot.quaternion);
        const yaw = Math.atan2(faceAt.x, faceAt.z);
        body.rotation.set(0, yaw, 0);
        outline.rotation.set(0, yaw, 0);
        sheet.ripple(dt, Math.hypot(ball.vx, ball.vz));
      }
      // A Tarantula's body and legs turn (only about upright) with its face; the legs walk.
      if (legs) {
        faceAt.set(0, 0, 1).applyQuaternion(cap.pivot.quaternion);
        const yaw = Math.atan2(faceAt.x, faceAt.z);
        body.rotation.set(0, yaw, 0);
        legs.object.rotation.y = yaw;
        // Knocked (ball.knocked, set by the game on any collision): it tumbles,
        // rolling with the distance it covers; slowing to a stop, it hops up,
        // turns upright in the air and lands on its legs.
        const T = CONFIG.render.tarantula;
        const tx = ball.x - tumbleX;
        const tz = ball.z - tumbleZ;
        const td = Math.hypot(tx, tz);
        tumbleX = ball.x;
        tumbleZ = ball.z;
        if (ball.knocked && tumble === 'no' && dying < 0) tumble = 'rolling';
        let curling = 0;
        if (tumble === 'rolling') {
          curling = 1;
          if (td > 1e-6 && td < 2) tumbler.quaternion.premultiply(rollQ.setFromAxisAngle(rollAxis.set(tz, 0, -tx).divideScalar(td), td / (r * (1 + T.lift))));
          if (Math.hypot(ball.vx, ball.vz) < T.rightSpeed && dt > 0) {
            tumble = 'righting';
            tumbleT = 0;
            tumbleFrom.copy(tumbler.quaternion);
          }
        } else if (tumble === 'righting') {
          tumbleT += dt;
          const t = Math.min(1, tumbleT / T.rightSeconds);
          // Upright a little before it lands; its legs come down to meet the floor.
          const u = Math.min(1, t * 1.35);
          tumbler.quaternion.slerpQuaternions(tumbleFrom, upright, u * u * (3 - 2 * u));
          hopper.position.y = Math.sin(Math.PI * t) * T.rightHop;
          curling = 1 - u;
          if (t >= 1) {
            tumble = 'no';
            ball.knocked = false;
            tumbler.quaternion.identity();
            hopper.position.y = 0;
            landT = 0;
          }
        }
        if (landT >= 0) {
          // The landing: a quick squash.
          landT += dt;
          const k = Math.min(1, landT / 0.2);
          const sq = T.landSquash * Math.sin(Math.PI * k);
          hopper.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
          if (k >= 1) {
            landT = -1;
            hopper.scale.set(1, 1, 1);
          }
        }
        legs.walk(ball, dying < 0 ? dt : 0, curling);
      }
      // A beach ball's stripes roll freely with the ball, on their own: they
      // never come round upright when it stops (the face does, as on any enemy).
      // (A dummy rolls the same way, sack, face and all: it never rights itself, and may end up melon side up.)
      if (beach || dummy) {
        const dx = ball.x - lastRollX;
        const dz = ball.z - lastRollZ;
        const d = Math.hypot(dx, dz);
        if (d > 1e-6 && d < 2) body.quaternion.premultiply(rollQ.setFromAxisAngle(rollAxis.set(dz, 0, -dx).divideScalar(d), d / r));
        lastRollX = ball.x;
        lastRollZ = ball.z;
      }
      // Down to its last HP: the helmet is knocked off, so you can tell at a
      // glance it goes down to one more hit.
      // (a goblin's hat and an Ice ball's ushanka too: losing it says one more hit finishes it)
      if (helmet && !helmetFly && ball.hp <= 1 && ball.hp > 0 && dying < 0) popHelmet();
      if (hat && !helmetFly && helmet === hat) wobbleHat(dt);
      if (fists.length && dying < 0) moveFist(dt);
      if (dying < 0 && !dummy) breathe(breath, dt, Math.hypot(ball.vx, ball.vz), angry); // (a dummy is a thing: it doesn't breathe)
      if (face && dying < 0) setMap(blink(faceTex, dt));
      rockHelmet(dt);
      if (ouchLeft > 0 && (ouchLeft -= dt) <= 0) showFace(angry ? angryLook() : calm());
      // A beach ball at ease glances about coolly: its eyes follow its look, left or right.
      if (beach && face && !angry && ouchLeft <= 0 && dying < 0) {
        const L = ball.look;
        const lx = L && L.amount > 0.15 ? (L.sx ?? L.x) : 0;
        if (Math.abs(lx) > 0.2 && Math.sign(lx) !== glance) {
          glance = Math.sign(lx);
          showFace(calm());
        }
      }
      if ((ghost || golem || lavaGolem) && face && angry && ouchLeft <= 0 && dying < 0) showFace(angryLook()); // startled, then wicked as it lunges
      if (jekyll && face && ouchLeft <= 0 && dying < 0) {
        zzz?.update(dt, !angry);
        if (!angry) {
          // Asleep it snores: its mouth opens to an "o" and closes again, slowly.
          const R = CONFIG.render;
          snoreT = (snoreT + dt) % R.snoreSeconds;
          showFace(jekyllSleepFace(snoreT < R.snoreSeconds * R.snoreOpen));
        } else showFace(angryLook()); // woken (><) or attacking (glowing eyes)
      }
      if (ball.type === 'gold' && dying < 0) {
        // It shrinks as it wears down (its physics radius shrinks with it).
        const s = group.scale.x + (ball.radius / r - group.scale.x) * Math.min(1, dt * 6);
        group.scale.setScalar(s);
      }
      // A Ghost fades while it's faded; any enemy fades in front of your
      // skull's close-up. Both ease, and multiply.
      if (ball.type === 'ghost') {
        const target = ball.phased ? CONFIG.enemy.types.ghost.fadedOpacity : 1;
        ghostOpacity += (target - ghostOpacity) * Math.min(1, dt * 8);
      }
      frontFade += ((fadingFront ? CONFIG.objects.chestFadeOpacity : 1) - frontFade) * Math.min(1, dt * 10);
      if (!fadingFront && frontFade > 0.995) frontFade = 1;
      const opacity = ghostOpacity * frontFade;
      if (opacity < 1 || shownOpacity < 1) {
        shownOpacity = opacity;
        // See-through (its face too); solid otherwise.
        const see = opacity < 0.99;
        for (const m of [body.material, face?.material]) {
          if (!m) continue;
          if (m.transparent !== see) {
            m.transparent = see;
            m.depthWrite = !see;
            m.needsUpdate = true; // switching to see-through needs a recompile
            // See-through, it draws in the transparent pass, where the walls
            // also draw (renderOrder 5) and would paint over it, your report
            // of walls clipping a faded Ghost: draw it after them, so only a
            // wall truly in front of it (by depth) hides it.
            group.traverse((o) => {
              if (o.material === m) o.renderOrder = see ? SEE_THROUGH_ORDER : 0;
            });
          }
          m.opacity = opacity;
        }
        // The black outline is a shell behind the ball: through a see-through
        // body it would read as a dark blob, so it goes while faded.
        outline.visible = !see;
      }
      if (ball.type === 'sticky' && dying < 0) {
        // Creeping: it heaves along like a blob, squashing and stretching in
        // time with its pace; it settles back round once it stops.
        const c = ball.crawl;
        const s = c ? Math.sin(c.t * c.hz * Math.PI * 2) : 0;
        const k = Math.min(1, dt * 12);
        group.scale.x += (1 + 0.1 * s - group.scale.x) * k;
        group.scale.z += (1 + 0.1 * s - group.scale.z) * k;
        group.scale.y += (1 - 0.16 * s - group.scale.y) * k;
      }
      if (ball.type === 'jekyll' && dying < 0) {
        // Woken: flushed and swollen; attacking: red, swollen and glowing; asleep: peach.
        const J = CONFIG.enemy.types.jekyll;
        const hyde = angry;
        const attacking = hyde && ball.jekyllAttack;
        body.material.color.setHex(attacking ? J.attackColor : hyde ? J.enragedColor : color);
        glowT += dt;
        body.material.emissive.setHex(J.attackColor).multiplyScalar(attacking ? J.attackGlow * (0.75 + 0.25 * Math.sin(glowT * 14)) : 0);
        const s = group.scale.x + ((hyde ? J.enragedScale : 1) - group.scale.x) * Math.min(1, dt * 10);
        group.scale.setScalar(s);
        // Enraged: it shakes with anger and keeps hopping in place.
        const R = CONFIG.render;
        if (hyde) {
          rageT += dt;
          hopper.position.x = Math.sin(rageT * R.rageShakeHz * Math.PI * 2) * r * R.rageShake;
          hopper.position.z = Math.cos(rageT * R.rageShakeHz * Math.PI * 1.7) * r * R.rageShake * 0.6;
          if ((rageHop -= dt) <= 0) {
            if (hopT < 0) hopT = 0;
            rageHop = R.rageHopEvery * (0.8 + 0.4 * Math.random());
          }
        } else if (rageT) {
          rageT = 0;
          rageHop = 0;
          hopper.position.x = hopper.position.z = 0;
        }
      }
      if (iris && dying < 0) {
        // It looks at you, always (through walls), tipped up toward the camera.
        const E = CONFIG.render.eye;
        let dx = 0;
        let dz = 1;
        if (ball.stare) {
          dx = ball.stare.x - ball.x;
          dz = ball.stare.z - ball.z;
          const d = Math.hypot(dx, dz) || 1;
          dx /= d;
          dz /= d;
        }
        const el = THREE.MathUtils.degToRad(E.lookElevationDeg);
        eyeDir.set(dx * Math.cos(el), Math.sin(el), dz * Math.cos(el));
        eyeGoal.setFromUnitVectors(Z_AXIS, eyeDir);
        if (!iris.placed) iris.pivot.quaternion.copy(eyeGoal);
        else iris.pivot.quaternion.slerp(eyeGoal, 1 - Math.exp(-E.turnRate * dt));
        iris.placed = true;
        body.quaternion.copy(iris.pivot.quaternion); // (its veins stay behind its iris)
        // Seeing you: the iris reddens, the white flushes, and it throbs.
        iris.heat += ((angry ? 1 : 0) - iris.heat) * Math.min(1, dt * 4);
        iris.red.opacity = iris.heat;
        body.material.color.setHex(color).lerp(eyeFlush.setHex(E.flush), iris.heat * E.flushShare);
        if (ball.poisoned) body.material.color.lerp(eyeFlush.setHex(CONFIG.cards.poisonColor), CONFIG.cards.poisonTint);
        iris.t += dt;
        const th = 1 + E.throb * iris.heat * Math.sin(iris.t * E.throbHz * Math.PI * 2);
        const w = 1 / Math.sqrt(th);
        body.scale.set(w, th, w);
        iris.pivot.scale.set(w, th, w);
        outline.scale.set(w, th, w).multiplyScalar(CONFIG.render.outlineScale);
      }
      if (ball.type !== 'jekyll' && ball.type !== 'bomb' && !eye && dying < 0 && !!ball.poisoned !== poisonShown) {
        // Poisoned (the Poisoned Pen): tinted sickly green.
        poisonShown = !!ball.poisoned;
        body.material.color.setHex(color);
        if (poisonShown) body.material.color.lerp(new THREE.Color(CONFIG.cards.poisonColor), CONFIG.cards.poisonTint);
      }
      if (spark) {
        const lit = ball.fuse != null;
        spark.visible = lit;
        sparkT += dt;
        spark.scale.setScalar(1 + 0.35 * Math.sin(sparkT * 18)); // a steady flicker, not a flash
        // Full length until lit, shorter once lit, a stub once it has come to rest (about to blow).
        fuse.scale.y = !lit ? 1 : ball.fuse > 0 ? 0.6 : 0.3;
        spark.position.set(0, FUSE_LEN, 0);
        spark.scale.y /= fuse.scale.y; // keep the spark round on the squashed fuse
        // Lit: blinking red, faster once it has stopped and is about to go off.
        const blink = !lit || Math.sin(sparkT * (ball.fuse > 0 ? 10 : 26)) > -0.3;
        body.material.color.setHex(lit && blink ? CONFIG.enemy.types.bomb.litColor : color);
      }
      if (dying >= 0 && falling) {
        // Fell in a pit or lava: it slides on into the middle of the hole
        // (it's out of the physics by now) and drops out of sight, shrinking.
        if (ball.fallTo) {
          const k = 1 - Math.exp(-CONFIG.physics.fallSlide * dt);
          ball.x += (ball.fallTo.x - ball.x) * k;
          ball.z += (ball.fallTo.z - ball.z) * k;
        }
        dying += dt * (0.25 / CONFIG.render.fallSeconds);
        const t = Math.min(1, dying / 0.25);
        group.position.y = -t * t * 1.2;
        group.scale.setScalar(Math.max(0.001, 1 - t * 0.6));
        if (t >= 1) group.visible = false;
      }
      if (helmetFly) {
        // The helmet, knocked off: up, away and tumbling, then it drops and fades.
        const f = helmetFly;
        f.t += dt;
        f.vy -= 9 * dt;
        helmet.position.x += f.vx * dt;
        helmet.position.y = Math.max(0.05, helmet.position.y + f.vy * dt);
        helmet.position.z += f.vz * dt;
        helmet.rotateOnWorldAxis(f.axis, f.spin * dt);
        const fade = Math.max(0, 1 - Math.max(0, f.t - 0.6) / 0.4);
        helmet.scale.setScalar(fade);
        if (fade <= 0) {
          helmet.parent?.remove(helmet);
          disposeTree(helmet);
          helmetFly = null;
          helmet = null; // gone for good
        }
      }
      if (dying >= 0 && !falling) {
        dying += dt;
        const t = Math.min(1, dying / deathDur);
        if (deathStyle === 'vanish') {
          group.visible = false;
        } else if (deathStyle === 'deflate') {
          // Air rushing out: a fast shudder that dies down as it sinks flat
          // onto the floor and spreads out.
          const D = CONFIG.render.deflate;
          const k = Math.min(1, t / D.flatShare);
          const ease = 1 - (1 - k) * (1 - k);
          const amp = D.shake * r * (1 - 0.6 * k);
          group.position.x += Math.sin(dying * D.shakeHz * 6.283) * amp;
          group.position.z += Math.cos(dying * D.shakeHz * 5.1) * amp;
          const wob = 1 + Math.sin(dying * D.shakeHz * 3.7) * 0.05 * (1 - k);
          // Flat and spread out like a pancake, it lies a moment, then shrinks away.
          const after = D.flatShare + D.holdShare;
          const gone = t <= after ? 1 : Math.max(0, 1 - (t - after) / (1 - after));
          const w = 1 + (D.spread - 1) * ease;
          group.scale.set(w * wob * gone, (1 - (1 - D.flat) * ease) * Math.max(gone, 0.001), (w / wob) * gone);
          if (t >= 1) group.visible = false;
        } else {
          // Pop: a quick swell, then shrink away.
          const s = t < 0.3 ? 1 + t : Math.max(0, 1.3 * (1 - (t - 0.3) / 0.7));
          group.scale.setScalar(s);
          if (t >= 1) group.visible = false;
        }
      }
    },
    /** An impact along the line (nx, nz) at `speed`: it squashes and springs back. */
    impact(nx, nz, speed) {
      if (dying < 0) squash.hit(nx, nz, speed);
    },
    /** How squashed it is now (+) or stretched (-) (debugging). */
    get squashed() {
      return squash.amount;
    },
    /** Angry while it can see the hero, calm (and a bit dumb) otherwise. */
    setAngry(on) {
      if (on === angry || (!face && !eye)) return;
      angry = on;
      if (face && ouchLeft <= 0) showFace(on ? angryLook() : calm());
    },
    /** Seconds left on the ouch face (debugging). */
    get ouching() {
      return ouchLeft;
    },
    /** Hurt: the ouch face (>.<) for `seconds`, turned to `from` (the ball that hit it, if any), then back to calm or angry. */
    ouch(seconds, from = null) {
      if (!face) return;
      ouchLeft = seconds;
      ouchFrom = from;
      showFace(beach ? beachHurtFace() : ghost ? ghostHurtFace() : golem ? golemHurtFace() : lavaGolem ? lavaOuchFace() : ouchFace());
    },
    /** Spotted you: hop once in place. */
    hop() {
      if (dying < 0 && hopT < 0) hopT = 0;
    },
    die(style = null) {
      hopT = -1;
      if (dying < 0) {
        dying = 0;
        deathStyle = style ?? (['ice', 'golem', 'lavaGolem', 'sticky', 'gold', 'dummy'].includes(ball.type) ? 'vanish' : beach ? 'deflate' : 'pop');
        deathDur = deathStyle === 'deflate' ? CONFIG.render.deflate.seconds : 0.25;
      }
      // Killed: it wears your death face (XX eyes) as it pops, which the kill cam's slow motion shows.
      if (face && !falling) {
        ouchLeft = Infinity;
        showFace(deadFace());
      }
      if (!falling) popHelmet();
    },
    /** Fell in a pit or lava: drops out of sight (CONFIG.render.fallSeconds). */
    fall() {
      falling = true;
      if (dying < 0) dying = 0;
    },
    get gone() {
      return dying >= (falling ? 0.25 : deathDur) && !helmetFly; // (its knocked-off helmet still flying: not yet)
    },
    dispose() {
      body.geometry.dispose();
      body.material.dispose();
      outline.geometry.dispose();
      face?.material.dispose();
      helmet?.parent?.remove(helmet);
      disposeTree(helmet); // (detached first, so the view's own disposal would miss it)
    },
  };
}

/** The quilting on an ushanka's crown: diamond stitching over the purple, drawn once. */
let quiltTex = null;
function quiltTexture() {
  if (quiltTex) return quiltTex;
  const U = CONFIG.render.ushanka;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
  // A soft highlight in each diamond, so the quilt looks padded.
  g.fillStyle = hex(U.crownColor);
  g.fillRect(0, 0, 128, 128);
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(64, 0);
  g.lineTo(128, 64);
  g.lineTo(64, 128);
  g.lineTo(0, 64);
  g.closePath();
  g.fill();
  g.strokeStyle = hex(U.quiltColor);
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(64, 0);
  g.lineTo(128, 64);
  g.lineTo(64, 128);
  g.lineTo(0, 64);
  g.closePath();
  g.stroke();
  quiltTex = new THREE.CanvasTexture(c);
  quiltTex.colorSpace = THREE.SRGBColorSpace;
  quiltTex.wrapS = quiltTex.wrapT = THREE.RepeatWrapping;
  quiltTex.repeat.set(7, 2);
  return quiltTex;
}

/**
 * An Ice ball's ushanka (your mockup): a quilted dome over the top, a ring
 * of cream fur puffs round its edge, and earflaps (fur-trimmed, a green
 * button on one) hanging either side of the face. On a pivot at the ball's
 * centre, tipped back like the goblin's hat; the flaps are counter-tipped so
 * they hang straight down.
 */
function ushanka(r) {
  const U = CONFIG.render.ushanka;
  const R = r * U.size;
  const cover = 1.0; // radians of the dome down from its top
  const squash = U.crownHeight; // stretched tall so the dome reads (squashed lower, the ball's own top poked through)
  const quilted = clearOccluder(toonMaterial(0xffffff, { map: quiltTexture() }));
  // The flaps are quilted too: the crown's pattern, at a size to suit a flap.
  const flapQuilt = quiltTexture().clone();
  flapQuilt.repeat.set(3, 2);
  flapQuilt.needsUpdate = true;
  const flapMat = clearOccluder(toonMaterial(0xffffff, { map: flapQuilt }));
  const fur = clearOccluder(toonMaterial(U.furColor));
  const hat = new THREE.Group();
  hat.position.y = r;
  hat.rotation.x = U.forward;
  // The crown.
  const domeGeo = new THREE.SphereGeometry(R, 28, 12, 0, Math.PI * 2, 0, cover);
  const dome = new THREE.Mesh(domeGeo, quilted);
  const domeHull = new THREE.Mesh(domeGeo, outlineHullMaterial);
  domeHull.scale.setScalar(1.05);
  // Stretched up from its rim: the brim stays where it sits, the top rises.
  const lift = -(squash - 1) * R * Math.cos(cover);
  for (const m of [dome, domeHull]) {
    m.scale.y *= squash;
    m.position.y = lift;
  }
  hat.add(domeHull, dome);
  // The fur brim: puffs along the dome's front edge, a little uneven.
  const rimR = R * Math.sin(cover);
  const rimY = R * Math.cos(cover);
  const puffGeo = new THREE.SphereGeometry(r * U.puffSize, 12, 8);
  // Across the forehead only, from one earflap round the front to the other (not round the back).
  for (let i = 0; i < U.puffs; i++) {
    const a = U.furInset + (i / (U.puffs - 1)) * (Math.PI - 2 * U.furInset);
    const p = new THREE.Mesh(puffGeo, fur);
    const k = 1 + 0.12 * Math.sin(i * 2.7);
    p.position.set(Math.cos(a) * rimR, rimY + 0.02 * r * Math.sin(i * 1.9), Math.sin(a) * rimR);
    p.scale.set(k, 0.85 * k, k);
    hat.add(p);
  }
  // The earflaps, hanging straight down at the sides of the face.
  const flaps = new THREE.Group();
  flaps.rotation.x = -U.forward;
  const flapGeo = new THREE.SphereGeometry(1, 16, 12);
  for (const side of [-1, 1]) {
    const flap = new THREE.Group();
    const w = r * 0.26;
    const h = r * (0.55 + U.flapDrop * 0.5);
    const d = r * 0.5;
    flap.position.set(side * r * 1.04, -r * U.flapDrop * 0.5 + r * 0.15, r * 0.05);
    // The blue flap runs up into the crown (no white showing at its top,
    // so dome and flap read as one piece of the hat)...
    const body = new THREE.Mesh(flapGeo, flapMat);
    body.scale.set(w, h * 1.22, d * 0.95);
    body.position.set(side * w * 0.25, h * 0.2, 0); // a little out from the lining, and up
    // ...over its fur lining: a white flap a little larger, lower, just
    // behind (inside) the blue one, showing only as a white edge round its
    // front, back and foot (puffs here read as spots).
    const lining = new THREE.Mesh(flapGeo, fur);
    lining.scale.set(w * 0.95, h * 1.1, d * 1.2);
    lining.position.y = -h * 0.12;
    const hull = new THREE.Mesh(flapGeo, outlineHullMaterial);
    hull.scale.set(w * 1.3, h * 1.38, d * 1.28);
    hull.position.y = h * 0.04;
    flap.add(hull, lining, body);
    if (side > 0) {
      const button = new THREE.Mesh(new THREE.SphereGeometry(r * 0.07, 10, 8), clearOccluder(toonMaterial(U.buttonColor)));
      button.position.set(w * 0.95, -h * 0.25, -d * 0.1);
      flap.add(button);
    }
    flaps.add(flap);
  }
  hat.add(flaps);
  return hat;
}

/** A goblin's floppy felt hat: a drooping brim and a cone whose tip flops over. */
function goblinHat(r, gv) {
  const G = CONFIG.render.goblin;
  const hr = r * 0.9;
  const h = r * 1.5;
  const pts = [
    new THREE.Vector2(hr * 1.35, -0.03),
    new THREE.Vector2(hr * 1.28, 0.02),
    new THREE.Vector2(hr * 1.0, 0.05),
    new THREE.Vector2(hr * 0.9, 0.12),
  ];
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    pts.push(new THREE.Vector2(hr * 0.9 * (1 - t) ** 1.15 + 0.01, 0.12 + (h - 0.12) * t));
  }
  const geo = new THREE.LatheGeometry(pts, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const rad = Math.hypot(x, z);
    // The brim droops at its edge...
    if (y < 0.1 && rad > hr) y -= (rad - hr) * 0.45;
    // ...and the cone's top flops over to one side.
    const t = Math.max(0, (y - 0.15) / (h - 0.15));
    x += G.hatFlop * h * t * t;
    y -= G.hatFlop * 0.55 * h * t * t * t;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  const body = new THREE.Group();
  // Like the ball, the hat and fist hide pickups behind them (they clear the x-ray mask).
  // (Matte: a softer light ramp, so its folds facing the light don't flash pale.)
  const felt = new THREE.Mesh(geo, clearOccluder(toonMaterial(0xffffff, { side: THREE.DoubleSide, map: goblinHatTexture(gv), gradientMap: matteGradient() })));
  const hull = new THREE.Mesh(geo, outlineHullMaterial);
  hull.scale.setScalar(1.05);
  const band = new THREE.Mesh(new THREE.TorusGeometry(hr * 0.86, 0.025, 6, 24).rotateX(Math.PI / 2), clearOccluder(toonMaterial(new THREE.Color(G.hatColor).multiplyScalar(0.6))));
  band.position.y = 0.11;
  body.add(hull, felt, band);
  body.position.y = r * G.hatSeat;
  // On a pivot at the ball's centre, tipped back: the camera looks down
  // steeply, so a hat straight up on top would hide the face under its brim;
  // tipped back it sits above the face as seen, as in the art.
  const hat = new THREE.Group();
  hat.position.y = r;
  hat.rotation.x = G.hatForward;
  hat.add(body);
  return hat;
}

/**
 * A goblin's ears: two small pointed leaves either side of the face (the
 * face looks along the pivot's +z), sticking out sideways and up, flattened
 * front to back, outlined like everything else.
 */
function goblinEars(r, color) {
  const G = CONFIG.render.goblin;
  const skin = clearOccluder(toonMaterial(new THREE.Color(color).multiplyScalar(0.92)));
  const len = r * G.earLength;
  const geo = new THREE.ConeGeometry(r * G.earWidth, len, 8).translate(0, len / 2, 0); // its base at the origin
  const ears = new THREE.Group();
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    const leaf = new THREE.Mesh(geo, skin);
    const hull = new THREE.Mesh(geo, outlineHullMaterial);
    hull.scale.set(1.25, 1.12, 1.25);
    hull.position.y = -len * 0.06;
    ear.add(hull, leaf);
    ear.scale.z = 0.45; // flat, like a leaf
    // At the side of the head, a little above the eyes and back from the face...
    ear.position.set(side * r * 0.9, r * G.earUp, -r * 0.15);
    // ...pointing out and up (the cone's tip is +y).
    ear.rotation.z = -side * (Math.PI / 2 - G.earLift);
    ears.add(ear);
  }
  return ears;
}

/** A goblin's fist: a round mitten with a thumb, floating at its side. */
function goblinFist(r, color, size = 0.4, map = null) {
  // (With a painted skin, `map`, the texture carries its colour, a shade darker.)
  const skin = clearOccluder(toonMaterial(new THREE.Color(map ? 0xffffff : color).multiplyScalar(0.92), map ? { map } : {}));
  const fist = new THREE.Group();
  const s = r * size;
  const ball = new THREE.SphereGeometry(s, 16, 12);
  const hand = new THREE.Mesh(ball, skin);
  hand.scale.set(1.1, 0.95, 1);
  const hull = new THREE.Mesh(ball, outlineHullMaterial);
  hull.scale.set(1.1 * 1.12, 0.95 * 1.12, 1.12);
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(s * 0.42, 10, 8), skin);
  thumb.position.set(-s * 0.55, s * 0.5, s * 0.55);
  const thumbHull = new THREE.Mesh(thumb.geometry, outlineHullMaterial);
  thumbHull.position.copy(thumb.position);
  thumbHull.scale.setScalar(1.18);
  fist.add(hull, thumbHull, hand, thumb);
  fist.position.set(r * CONFIG.render.goblin.fistOut, r * CONFIG.render.goblin.fistUp, r * 0.35);
  return fist;
}

/**
 * A Brute's helmet (your mockup): a steel dome with a raised rim band,
 * rivets round it, a pyramid stud on its front and a red feather plume
 * sweeping back from its crown. On a pivot at the ball's centre, tipped back
 * like the hats, so the face shows under its rim.
 */
function bruteHelmet(r) {
  const B = CONFIG.render.brute;
  const R = r * B.helmetSize;
  const cover = 1.0;
  const steel = clearOccluder(toonMaterial(B.helmetColor));
  const band = clearOccluder(toonMaterial(B.bandColor));
  const brass = clearOccluder(toonMaterial(B.studColor));
  const plumeMat = clearOccluder(toonMaterial(B.plumeColor));
  const hat = new THREE.Group();
  hat.position.y = r * (1 + B.helmetLift); // raised a little, so no lock of fur pokes through the dome
  hat.rotation.x = B.helmetForward;
  const outlined = (geo, mat, parent, hullScale = 1.08) => {
    const m = new THREE.Mesh(geo, mat);
    const h = new THREE.Mesh(geo, outlineHullMaterial);
    h.scale.setScalar(hullScale);
    const g = new THREE.Group();
    g.add(h, m);
    parent.add(g);
    return g;
  };
  // The dome.
  outlined(new THREE.SphereGeometry(R, 28, 12, 0, Math.PI * 2, 0, cover), steel, hat, 1.05);
  // The rim band round its edge.
  const rimR = R * Math.sin(cover);
  const rimY = R * Math.cos(cover);
  const rim = outlined(new THREE.CylinderGeometry(rimR * 1.04, rimR * 1.08, r * 0.2, 28, 1, true), band, hat, 1.06);
  rim.position.y = rimY - r * 0.04;
  // Rivets round the band (the front half: the back is hidden).
  const rivetGeo = new THREE.SphereGeometry(r * 0.055, 8, 6);
  for (let i = 0; i < 7; i++) {
    const a = 0.25 + (i / 6) * (Math.PI - 0.5);
    const rivet = new THREE.Mesh(rivetGeo, brass);
    rivet.position.set(Math.cos(a) * rimR * 1.1, rimY - r * 0.04, Math.sin(a) * rimR * 1.1);
    hat.add(rivet);
  }
  // The pyramid stud on the front, set down on the band.
  const stud = outlined(new THREE.OctahedronGeometry(r * 0.16), brass, hat, 1.15);
  stud.scale.set(1, 1.15, 0.6);
  // Sitting on the band's face, in the middle of it (flat side against it).
  stud.position.set(0, rimY - r * 0.04, rimR * 1.12);
  // The plume: red feathers fanned from the crown, sweeping back.
  const plume = new THREE.Group();
  plume.position.set(0, R * 0.96, -R * 0.12);
  const featherGeo = new THREE.ConeGeometry(r * 0.17, r * B.plumeLength, 7).translate(0, (r * B.plumeLength) / 2, 0);
  // Fanned out to one side and a little back, as in the mockup (straight up,
  // from the high camera, it showed only as a spike).
  for (const [lean, tilt, k] of [[-0.25, 0.35, 1], [-0.45, 0.75, 0.9], [-0.15, 0.05, 0.8], [-0.55, 1.1, 0.75], [-0.35, 0.55, 0.65]]) {
    const f = outlined(featherGeo, plumeMat, plume, 1.12);
    f.scale.set(k, k, k * 0.45); // flat, like a feather (its flat face to the front)
    f.rotation.set(lean, 0, tilt);
  }
  hat.add(plume);
  return hat;
}

/**
 * A Sticky Icky's helmet (your mockup "Spiked Slime Helm"): a dark steel-blue
 * dome with a lighter rim band and rivets, steel spikes standing out round
 * its crown, and neon lime goop on it: blobs on the dome and a drip hanging
 * off the band over one eye.
 */
function stickyHelm(r) {
  const S = CONFIG.render.stickyHelm;
  const R = r * S.size;
  const cover = 1.0;
  const dome = clearOccluder(toonMaterial(S.domeColor));
  const band = clearOccluder(toonMaterial(S.bandColor));
  const spikeMat = clearOccluder(toonMaterial(S.spikeColor));
  const goop = clearOccluder(toonMaterial(S.goopColor));
  const hat = new THREE.Group();
  hat.position.y = r * (1 + S.lift);
  hat.rotation.x = S.forward;
  const outlined = (geo, mat, hullScale = 1.08) => {
    const g = new THREE.Group();
    const h = new THREE.Mesh(geo, outlineHullMaterial);
    h.scale.setScalar(hullScale);
    g.add(h, new THREE.Mesh(geo, mat));
    hat.add(g);
    return g;
  };
  outlined(new THREE.SphereGeometry(R, 28, 12, 0, Math.PI * 2, 0, cover), dome, 1.05);
  const rimR = R * Math.sin(cover);
  const rimY = R * Math.cos(cover);
  const rim = outlined(new THREE.CylinderGeometry(rimR * 1.04, rimR * 1.1, r * 0.2, 28, 1, true), band, 1.06);
  rim.position.y = rimY - r * 0.04;
  const rivetGeo = new THREE.SphereGeometry(r * 0.05, 8, 6);
  for (let i = 0; i < 7; i++) {
    const a = 0.25 + (i / 6) * (Math.PI - 0.5);
    const rivet = new THREE.Mesh(rivetGeo, band);
    rivet.position.set(Math.cos(a) * rimR * 1.11, rimY - r * 0.04, Math.sin(a) * rimR * 1.11);
    hat.add(rivet);
  }
  // Spikes: one on the crown and a ring round the dome, each standing out along it.
  const len = r * S.spikeLength;
  const spikeGeo = new THREE.ConeGeometry(r * 0.13, len, 8).translate(0, len / 2, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const spots = [[0, 0]];
  for (let i = 0; i < S.spikes; i++) spots.push([0.62, (i / S.spikes) * Math.PI * 2 + 0.3]);
  for (const [polar, az] of spots) {
    dir.set(Math.sin(polar) * Math.cos(az), Math.cos(polar), Math.sin(polar) * Math.sin(az));
    const sp = outlined(spikeGeo, spikeMat, 1.15);
    sp.position.copy(dir).multiplyScalar(R * 0.97);
    sp.quaternion.setFromUnitVectors(up, dir);
  }
  // Goop: blobs on the dome...
  const blobGeo = new THREE.SphereGeometry(r * 0.13, 10, 8);
  for (const [polar, az, k] of [[0.45, 2.0, 1], [0.7, 0.9, 0.8], [0.35, 4.2, 0.9]]) {
    dir.set(Math.sin(polar) * Math.cos(az), Math.cos(polar), Math.sin(polar) * Math.sin(az));
    const b = outlined(blobGeo, goop, 1.15);
    b.position.copy(dir).multiplyScalar(R * 1.0);
    b.scale.set(k * 1.2, k * 0.7, k * 1.2);
    b.quaternion.setFromUnitVectors(up, dir);
  }
  // ...and a drip hanging off the band at the front, to one side.
  const dripGeo = new THREE.CapsuleGeometry(r * 0.07, r * 0.28, 4, 8);
  const drip = outlined(dripGeo, goop, 1.15);
  const da = Math.PI / 2 - 0.45;
  drip.position.set(Math.cos(da) * rimR * 1.12, rimY - r * 0.24, Math.sin(da) * rimR * 1.12);
  drip.rotation.x = -S.forward; // hangs straight down
  return hat;
}

/**
 * A Jekyll's nightcap (your mockup): a soft lavender cone that flops over to
 * one side and hangs down past the head, a rolled cuff round its rim in a
 * paler shade, and a gold tassel at its tip.
 */
function nightcap(r) {
  const N = CONFIG.render.nightcap;
  const hr = r * N.size;
  const h = r * N.height;
  const cloth = clearOccluder(toonMaterial(N.color, { side: THREE.DoubleSide }));
  const cuffMat = clearOccluder(toonMaterial(N.cuffColor));
  const gold = clearOccluder(toonMaterial(N.tasselColor));
  // The cone, from the rim up to a point, bent over to one side and down.
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push(new THREE.Vector2(hr * (1 - t) ** 0.9 + 0.004, h * t));
  }
  const geo = new THREE.LatheGeometry(pts, 24);
  const pos = geo.attributes.position;
  const bend = (y) => {
    const t = y / h;
    return { dx: N.flop * h * t * t, dy: -N.droop * h * t * t * t };
  };
  for (let i = 0; i < pos.count; i++) {
    const { dx, dy } = bend(pos.getY(i));
    pos.setXYZ(i, pos.getX(i) + dx, pos.getY(i) + dy, pos.getZ(i));
  }
  geo.computeVertexNormals();
  const body = new THREE.Group();
  const hull = new THREE.Mesh(geo, outlineHullMaterial);
  hull.scale.setScalar(1.06);
  body.add(hull, new THREE.Mesh(geo, cloth));
  // The rolled cuff.
  const cuffGeo = new THREE.TorusGeometry(hr * 0.98, r * 0.13, 8, 28).rotateX(Math.PI / 2);
  const cuffHull = new THREE.Mesh(cuffGeo, outlineHullMaterial);
  cuffHull.scale.setScalar(1.05);
  const cuff = new THREE.Group();
  cuff.add(cuffHull, new THREE.Mesh(cuffGeo, cuffMat));
  cuff.position.y = r * 0.06;
  body.add(cuff);
  // The tassel at the tip: a bead and a little skirt of threads.
  const tip = bend(h);
  const tassel = new THREE.Group();
  tassel.position.set(tip.dx, h + tip.dy, 0);
  const beadGeo = new THREE.SphereGeometry(r * 0.09, 10, 8);
  const skirtGeo = new THREE.ConeGeometry(r * 0.13, r * 0.3, 8).translate(0, -r * 0.2, 0);
  for (const [geoT, sc] of [[beadGeo, 1.2], [skirtGeo, 1.15]]) {
    const hh = new THREE.Mesh(geoT, outlineHullMaterial);
    hh.scale.setScalar(sc);
    tassel.add(hh, new THREE.Mesh(geoT, gold));
  }
  body.add(tassel);
  body.position.y = r * N.seat;
  const hat = new THREE.Group();
  hat.position.y = r;
  hat.rotation.x = N.forward;
  hat.add(body);
  return hat;
}

/** A Jekyll's nose: a bulbous knob a shade darker than his skin, between the eyes and the moustache. */
function jekyllNose(r) {
  const geo = new THREE.SphereGeometry(r * 0.16, 14, 10);
  const nose = new THREE.Group();
  const hull = new THREE.Mesh(geo, outlineHullMaterial);
  hull.scale.setScalar(1.14);
  nose.add(hull, new THREE.Mesh(geo, clearOccluder(toonMaterial(CONFIG.enemy.types.jekyll.noseColor))));
  nose.scale.set(1, 1.15, 0.8);
  nose.position.set(0, -r * 0.08, r * 0.95);
  return nose;
}

/**
 * Z's drifting up from a sleeping Jekyll (your mockup): two blue letters,
 * one big and one small, rising, swaying and fading in turn while he sleeps.
 */
let zTex = null;
function snoreZs(r) {
  if (!zTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.font = '900 54px system-ui, -apple-system, "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 8;
    g.strokeStyle = '#1b2433';
    g.strokeText('Z', 32, 34);
    g.fillStyle = '#7fb3e8';
    g.fillText('Z', 32, 34);
    zTex = new THREE.CanvasTexture(c);
    zTex.colorSpace = THREE.SRGBColorSpace;
  }
  const object = new THREE.Group();
  const zs = [0, 0.5].map((phase, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false }));
    s.renderOrder = 15;
    object.add(s);
    return { s, phase, size: r * (i ? 0.45 : 0.62) };
  });
  let t = Math.random() * 3;
  let shown = 1;
  return {
    object,
    update(dt, asleep) {
      t += dt;
      shown += ((asleep ? 1 : 0) - shown) * Math.min(1, dt * 6);
      object.visible = shown > 0.02;
      const period = CONFIG.render.snoreSeconds * 1.2;
      for (const z of zs) {
        const u = ((t / period + z.phase) % 1 + 1) % 1; // 0 .. 1 up its rise
        z.s.position.set(r * (0.5 + 0.25 * Math.sin(u * Math.PI * 2)) + r * 0.3 * u, r * (3.0 + 1.3 * u), -r * 0.2);
        z.s.scale.setScalar(z.size * (0.6 + 0.6 * u));
        z.s.material.opacity = shown * Math.min(1, u * 5) * (1 - u);
      }
    },
  };
}

/** A Brute's snout, on its face's pivot (the face looks along +z). */
function bruteSnout(r, color) {
  const B = CONFIG.render.brute;
  const g = new THREE.Group();
  const skin = clearOccluder(toonMaterial(new THREE.Color(color).multiplyScalar(0.75)));
  // The snout: a broad, flattened knob just under the eyes, with two nostrils.
  const snoutGeo = new THREE.SphereGeometry(r * 0.2, 14, 10);
  const snout = new THREE.Mesh(snoutGeo, skin);
  const snoutHull = new THREE.Mesh(snoutGeo, outlineHullMaterial);
  snoutHull.scale.setScalar(1.14);
  const knob = new THREE.Group();
  knob.add(snoutHull, snout);
  knob.scale.set(1.25, 0.75, 0.7);
  knob.position.set(0, -r * 0.08, r * 0.93);
  g.add(knob);
  const nostril = new THREE.MeshBasicMaterial({ color: 0x1a0f08 });
  for (const side of [-1, 1]) {
    const n = new THREE.Mesh(new THREE.SphereGeometry(r * 0.045, 8, 6), nostril);
    n.scale.set(1.3, 0.8, 0.5);
    n.position.set(side * r * 0.09, -r * 0.1, r * 1.07);
    g.add(n);
  }
  // (Its teeth are painted on the face: faces.js bruteFace.)
  return g;
}

/**
 * A Brute's shaggy coat: flat, pointed fur tufts in rows over the whole
 * ball, each hanging down and out from where it grows, in a few shades of
 * its brown, outlined, so its silhouette is ragged like your mockup's. Kept
 * clear of the face (which looks along the body's +z: the body turns with
 * the face). Two instanced meshes (the tufts and their outlines), so many
 * Brutes stay cheap.
 */
function furCoat(r, color) {
  const B = CONFIG.render.brute;
  const len = r * B.tuftLength;
  // A pointed lock of fur: a flat cone lying along the ball, its point hanging
  // down (rounded clumps read as mushrooms; upright spikes as a chestnut).
  const geo = new THREE.ConeGeometry(r * B.tuftWidth, len, 6).rotateX(Math.PI).translate(0, -len / 2, 0); // its base at the origin, point along -y
  const spots = [];
  const n = B.tufts;
  const faceClear = Math.cos(THREE.MathUtils.degToRad(B.faceClearDeg));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n; // a Fibonacci sphere: evenly spread
    const rad = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const p = new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad);
    if (p.z > faceClear) continue; // leave the face clear
    if (p.y > B.tuftTop) continue; // (the top is under the helmet)
    spots.push(p);
  }
  const tufts = new THREE.InstancedMesh(geo, clearOccluder(toonMaterial(0xffffff)), spots.length);
  const hulls = new THREE.InstancedMesh(geo, outlineHullMaterial, spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const base = new THREE.Color(color);
  const shade = new THREE.Color();
  const down = new THREE.Vector3(0, -1, 0);
  spots.forEach((p, i) => {
    // Hanging down along the surface and a little out from it (at the
    // bottom, simply out): the cone's tip (-y) points that way.
    tip.copy(down).addScaledVector(p, -down.dot(p)); // down, along the surface
    if (tip.lengthSq() < 1e-4) tip.copy(p);
    tip.normalize().multiplyScalar(0.95).addScaledVector(p, B.tuftLift).normalize(); // along the ball, lifting a little at the point, like shingles
    q.setFromUnitVectors(down, tip);
    const k = 0.8 + 0.4 * ((i * 7919) % 13) / 13; // sizes vary a little
    sc.set(k, k, k * 0.28); // flat, lying on the ball
    m.compose(p.clone().multiplyScalar(r * 0.92), q, sc);
    tufts.setMatrixAt(i, m);
    tufts.setColorAt(i, shade.copy(base).multiplyScalar(B.tuftShadeMin + (B.tuftShadeMax - B.tuftShadeMin) * ((i * 104729) % 11) / 10));
    sc.set(sc.x * 1.12, sc.y * 1.08, sc.z * 1.6); // a thin outline
    m.compose(p.clone().multiplyScalar(r * 0.92), q, sc);
    hulls.setMatrixAt(i, m);
  });
  const coat = new THREE.Group();
  coat.add(hulls, tufts);
  coat.position.y = 0; // (the body's own frame: its centre)
  return coat;
}


/**
 * A Tarantula's eight legs (render.tarantula), four a side, each a short
 * thick leg from a hip low on its body out and up to a knee, then down to a
 * foot on the floor. In its own frame the face looks along +z (the legs
 * turn with it). walk(ball, dt) steps them by the distance the ball moved:
 * two sets of four (front and third legs on one side, second and fourth on
 * the other) lift and swing forward in turn, as a real spider walks; the
 * steps shrink to nothing as it slows, and its legs settle where they are.
 */
function spiderLegs(r) {
  const T = CONFIG.render.tarantula;
  const object = new THREE.Group();
  const mat = clearOccluder(toonMaterial(T.legColor));
  const hipY = r * (1 + T.lift - T.hipHeight);
  const knee = new THREE.Vector3(r * T.kneeOut, r * T.kneeUp, 0);
  const foot = new THREE.Vector3(r * T.footOut, -hipY + r * T.legWidth * 0.6, 0);
  const width = r * T.legWidth;
  // One leg's geometry (pointing out along +x from its hip at the origin): two tapered segments and a knee.
  function segment(a, b, r0, r1) {
    const len = a.distanceTo(b);
    const geo = new THREE.CylinderGeometry(r1, r0, len, 7).translate(0, len / 2, 0);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    return geo.translate(a.x, a.y, a.z);
  }
  const parts = [segment(new THREE.Vector3(), knee, width * 1.1, width), segment(knee, foot, width, width * 0.55), new THREE.SphereGeometry(width * 1.05, 8, 6).translate(knee.x, knee.y, knee.z)].map((geo) => [geo, grownCopy(geo, width * 0.35)]);
  const legs = [];
  for (const side of [1, -1]) {
    T.spread.forEach((deg, i) => {
      // (Each part with its outline: a copy grown a little along its normals.)
      const pivot = new THREE.Group();
      for (const [geo, hull] of parts) pivot.add(new THREE.Mesh(hull, outlineHullMaterial), new THREE.Mesh(geo, mat));
      pivot.position.y = hipY;
      object.add(pivot);
      // Its resting direction: `deg` ahead of straight out, on its side
      // (+x, or -x); every other leg down each side in one step set, the
      // other side the other way round.
      legs.push({ pivot, side, a: THREE.MathUtils.degToRad(deg), set: (i + (side > 0 ? 0 : 1)) % 2 });
    });
  }
  let phase = 0;
  let size = 0; // how big the steps are (0 standing, 1 walking)
  let curl = 0; // 0 standing .. 1 curled in, flailing (tumbling)
  let clock = 0;
  let lastX = null;
  let lastZ = null;
  function pose() {
    legs.forEach(({ pivot, side, a, set }, i) => {
      const p = phase + set * Math.PI;
      const up = Math.max(0, Math.sin(p)) * T.stepLift * size + curl * (T.curlLift + T.flail * Math.sin(clock * T.flailHz * Math.PI * 2 + i * 1.7));
      const swing = -Math.cos(p) * T.stepSwing * size; // forward while lifted
      const ang = a + swing; // ahead of straight out
      const dx = side * Math.cos(ang);
      const dz = Math.sin(ang);
      pivot.position.x = dx * r * T.hipOut;
      pivot.position.z = dz * r * T.hipOut;
      pivot.rotation.set(0, Math.atan2(-dz, dx), up);
    });
  }
  pose();
  return {
    object,
    /** `curling` (0..1): how far curled in and flailing it should be (tumbling), rather than walking. */
    walk(ball, dt, curling = 0) {
      if (lastX == null) {
        lastX = ball.x;
        lastZ = ball.z;
      }
      const d = Math.hypot(ball.x - lastX, ball.z - lastZ);
      lastX = ball.x;
      lastZ = ball.z;
      if (dt <= 0 || d > 2) return;
      clock += dt;
      curl += (curling - curl) * (1 - Math.exp(-14 * dt));
      if (curling < 0.5) phase += (d / T.stride) * Math.PI * 2; // (no steps while tumbling)
      const speed = Math.hypot(ball.vx, ball.vz);
      const want = curling > 0.5 ? 0 : Math.min(1, speed / T.walkSpeed);
      size += (want - size) * (1 - Math.exp(-(want > size ? 12 : 5) * dt));
      pose();
    },
  };
}

/** A copy of `geo` with every vertex pushed out along its normal by `by` (an outline hull that keeps a leg's shape). */
function grownCopy(geo, by) {
  const g = geo.clone();
  g.computeVertexNormals();
  const pos = g.attributes.position;
  const nrm = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + nrm.getX(i) * by, pos.getY(i) + nrm.getY(i) * by, pos.getZ(i) + nrm.getZ(i) * by);
  return g;
}

/**
 * A Tarantula's hairs: short dark bristles sticking out all over its body
 * (the spiky outline on your concept sheet), kept clear of its face (which
 * looks along the body's +z, raised to its resting angle). Two instanced
 * meshes, like the Brute's fur.
 */
function spiderBristles(r) {
  const T = CONFIG.render.tarantula;
  const len = r * T.bristleLength;
  const geo = new THREE.ConeGeometry(r * T.bristleWidth, len, 5).translate(0, len / 2, 0); // its base at the origin, point along +y
  const e = THREE.MathUtils.degToRad(CONFIG.look.restElevationDeg);
  const faceDir = new THREE.Vector3(0, Math.sin(e), Math.cos(e));
  const clear = Math.cos(THREE.MathUtils.degToRad(T.faceClearDeg));
  const spots = [];
  const n = Math.round(T.bristles * 1.5);
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const rad = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const p = new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad);
    if (p.dot(faceDir) > clear || p.y < -0.45) continue; // not on the face, nor underneath
    spots.push(p);
  }
  const hairs = new THREE.InstancedMesh(geo, clearOccluder(toonMaterial(T.bristleColor)), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const out = new THREE.Vector3();
  const UPV = new THREE.Vector3(0, 1, 0);
  spots.forEach((p, i) => {
    // Out from the ball, splayed a little at random.
    out.copy(p).add(new THREE.Vector3(((i * 37) % 11) / 11 - 0.5, ((i * 53) % 7) / 7 - 0.5, ((i * 71) % 13) / 13 - 0.5).multiplyScalar(0.5)).normalize();
    q.setFromUnitVectors(UPV, out);
    const k = 0.7 + 0.6 * (((i * 7919) % 13) / 13);
    m.compose(p.clone().multiplyScalar(r * 0.97), q, new THREE.Vector3(1, k, 1));
    hairs.setMatrixAt(i, m);
  });
  return hairs;
}

/**
 * A training dummy's skin (your mockup; drawn for how it reads at play
 * size), wrapped round its sphere (u round from -x, so the front, +z, is a
 * quarter of the way along; v up). Coarse burlap down to a ragged hem below
 * the middle, the watermelon's stripes under it, and a rope seam laced down
 * its right side. Its face is a decal: drawn flat in crude charcoal (with
 * the tally on its cheek and the blue patch below), then projected onto
 * the sack from the direction the game's camera sees it at rest
 * (render.dummy.faceElevationDeg), so it reads square on from above. The
 * charcoal sits in the weave: strong on the raised strands, faint in the
 * gaps between them.
 */
let dummyTex = null;
function dummyTexture() {
  if (dummyTex) return dummyTex;
  const D = CONFIG.render.dummy;
  const W = 512;
  const H = 256;
  const mk = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')];
  };
  const [c, g] = mk(W, H);
  let seed = 41;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const hemY = D.hem * H;
  // The watermelon: dark and light green stripes, a little wavy.
  g.fillStyle = '#b9c457';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#2f5a1e';
  for (let i = 0; i < 16; i++) {
    const x0 = (i / 16) * W;
    g.beginPath();
    for (let y = hemY - 20; y <= H; y += 8) g.lineTo(x0 + Math.sin(y * 0.09 + i) * 4, y);
    for (let y = H; y >= hemY - 20; y -= 8) g.lineTo(x0 + 15 + Math.sin(y * 0.09 + i + 1) * 4, y);
    g.fill();
  }
  // The burlap, down to a ragged hem: coarse, uneven strands over dark gaps.
  const hem = [];
  for (let x = 0; x <= W; x += 8) hem.push([x, hemY + (rand() - 0.5) * 16 + Math.sin(x * 0.05) * 5]);
  g.save();
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(W, 0);
  for (let k = hem.length - 1; k >= 0; k--) g.lineTo(hem[k][0], hem[k][1]);
  g.closePath();
  g.fillStyle = '#5e3f20'; // the dark gaps between strands
  g.fill();
  g.clip();
  const P = D.weave; // pixels between strands
  const strand = (x0, y0, x1, y1, w, tone = 0.78 + rand() * 0.32) => {
    // A strand: a wobbly band of uneven width, its own tone, lit along one edge.
    g.strokeStyle = `rgb(${Math.round(196 * tone)},${Math.round(150 * tone)},${Math.round(92 * tone)})`;
    g.lineWidth = w;
    g.beginPath();
    const n = 4;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const j = (rand() - 0.5) * P * 0.25;
      const x = x0 + (x1 - x0) * t + (y0 === y1 ? 0 : j);
      const y = y0 + (y1 - y0) * t + (y0 === y1 ? j : 0);
      k ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    g.strokeStyle = 'rgba(255,232,185,0.3)';
    g.lineWidth = Math.max(1, w * 0.22);
    g.stroke();
    g.strokeStyle = 'rgba(70,45,18,0.35)'; // a dark line down its middle: the twist of the yarn
    g.lineWidth = 1.2;
    g.stroke();
  };
  // The warp (down the sack), whole...
  const cols = Math.round(W / P);
  const rows = Math.ceil(H / P);
  for (let i = 0; i < cols; i++) strand(i * P + P / 2, -4, i * P + P / 2 + (rand() - 0.5) * 3, H + 4, P * (0.5 + rand() * 0.25));
  // ...and the weft (round it), over every other warp strand: a plain weave, each crossing a little different.
  for (let r = 0; r < rows; r++) {
    const y = r * P + P / 2 + (rand() - 0.5) * 4;
    const tone = 0.8 + rand() * 0.3; // one yarn round the row
    const w = P * (0.5 + rand() * 0.3);
    for (let i = r % 2; i < cols; i += 2) strand(i * P - P * 0.12, y, i * P + P * 1.12, y, w * (0.85 + rand() * 0.3), tone * (0.93 + rand() * 0.14));
  }
  // Loose fibres and grime: short dark and light scratches, so no two patches match.
  for (let k = 0; k < 380; k++) {
    const x = rand() * W;
    const y = rand() * hemY;
    g.strokeStyle = rand() < 0.5 ? `rgba(60,38,16,${0.25 + rand() * 0.3})` : `rgba(240,210,160,${0.15 + rand() * 0.2})`;
    g.lineWidth = 0.8 + rand();
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 10, y + (rand() - 0.5) * 10);
    g.stroke();
  }
  g.restore();
  // Frayed threads hanging off the hem.
  g.strokeStyle = '#a37443';
  g.lineWidth = 2;
  for (const [x, y] of hem) {
    for (let k = 0; k < 2; k++) {
      g.beginPath();
      const fx = x + rand() * 8;
      g.moveTo(fx, y - 3);
      g.lineTo(fx + (rand() - 0.5) * 4, y + 4 + rand() * 7);
      g.stroke();
    }
  }
  // The rope seam, laced down its right side, from the knot to the hem.
  const sx = D.seamU * W;
  g.strokeStyle = '#6e4a22';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(sx, 0);
  g.lineTo(sx, hemY);
  g.stroke();
  for (let y = 10; y < hemY; y += 13) {
    g.strokeStyle = '#d9c08a';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(sx - 8, y);
    g.lineTo(sx + 8, y + 8);
    g.stroke();
    g.strokeStyle = 'rgba(90,60,25,0.7)';
    g.lineWidth = 1.5;
    g.stroke();
  }

  // The decal: face, tally and patch, drawn flat (canvas S×S covers ±1 ball radius).
  const S = 400;
  const [dc, d] = mk(S, S);
  const px = (v) => ((v + 1) / 2) * S; // ball radii -> decal pixels
  // Charcoal: each mark is a few overlapping passes, wobbling and changing
  // thickness, like a hand going over it again.
  const charcoal = (pts, width, passes = 3) => {
    d.strokeStyle = '#000';
    d.lineCap = 'round';
    d.lineJoin = 'round';
    for (let p = 0; p < passes; p++) {
      for (let k = 0; k + 1 < pts.length; k++) {
        d.lineWidth = width * (0.6 + rand() * 0.7);
        d.beginPath();
        const j = () => (rand() - 0.5) * width * 0.5;
        d.moveTo(px(pts[k][0]) + j(), px(pts[k][1]) + j());
        d.lineTo(px(pts[k + 1][0]) + j(), px(pts[k + 1][1]) + j());
        d.stroke();
      }
    }
  };
  const blob = (x, y, rx, ry, rot) => {
    // A filled eye: a scribbled, lumpy oval.
    d.fillStyle = '#000';
    d.beginPath();
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const w = 0.85 + rand() * 0.3;
      d.lineTo(px(x + Math.cos(a + rot) * rx * w), px(y + Math.sin(a + rot) * ry * w));
    }
    d.fill();
  };
  const F = D.faceScale; // features, in ball radii, before this scale
  const f = (x, y) => [x * F, y * F];
  // Brows: a hard V, the left steeper than the right.
  charcoal([f(-0.5, -0.36), f(-0.3, -0.27), f(-0.08, -0.15)], 16);
  charcoal([f(0.08, -0.16), f(0.27, -0.25), f(0.46, -0.31)], 14);
  // Eyes: lopsided blobs, the right a little bigger and lower.
  blob(-0.24 * F, -0.02 * F, 0.075 * F, 0.1 * F, 0.3);
  blob(0.22 * F, 0.01 * F, 0.09 * F, 0.11 * F, -0.2);
  // The mouth: a gritted grimace, a crooked rounded box with one tooth line.
  charcoal([f(-0.34, 0.22), f(-0.1, 0.19), f(0.18, 0.2), f(0.35, 0.25), f(0.37, 0.38), f(0.15, 0.44), f(-0.12, 0.43), f(-0.33, 0.38), f(-0.36, 0.24)], 11);
  charcoal([f(0.0, 0.2), f(0.02, 0.43)], 8, 2);
  // The tally on its cheek: four strokes and a slash, scrawled.
  for (let k = 0; k < 4; k++) charcoal([[0.6 + k * 0.07, -0.08 + (rand() - 0.5) * 0.04], [0.6 + k * 0.07 + (rand() - 0.5) * 0.03, 0.14]], 6, 2);
  charcoal([[0.55, 0.1], [0.86, -0.04]], 6, 2);
  const marks = d.getImageData(0, 0, S, S).data; // alpha: the charcoal
  // The patch (its own layer): a blue-grey square sewn on with big sand stitches, below the tally.
  const [pc, pg] = mk(S, S);
  pg.translate(px(0.62), px(0.5));
  pg.rotate(-0.18);
  const ps = 0.34 * (S / 2);
  pg.fillStyle = '#4e5f7a';
  pg.fillRect(-ps / 2, -ps / 2, ps, ps * 0.9);
  pg.strokeStyle = '#2b3546';
  pg.lineWidth = 3;
  pg.strokeRect(-ps / 2, -ps / 2, ps, ps * 0.9);
  pg.strokeStyle = '#d9c08a';
  pg.lineWidth = 5;
  for (const [x, y, dx, dy] of [[-0.5, -0.25, -0.12, 0], [-0.5, 0.2, -0.12, 0], [0.5, -0.25, 0.12, 0], [0.5, 0.2, 0.12, 0], [-0.15, -0.5, 0, -0.12], [0.2, 0.4, 0, 0.12]]) {
    pg.beginPath();
    pg.moveTo((x - dx) * ps, (y - dy) * ps);
    pg.lineTo((x + dx) * ps, (y + dy) * ps);
    pg.stroke();
  }
  const patch = pg.getImageData(0, 0, S, S).data;

  // Project the decal onto the sack, seen from the camera's side.
  const e = THREE.MathUtils.degToRad(D.faceElevationDeg);
  const fwd = new THREE.Vector3(0, Math.sin(e), Math.cos(e)); // the face looks this way
  const right = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(fwd, right); // up the face, toward the crown
  const img = g.getImageData(0, 0, W, H);
  const px2 = img.data;
  const dir = new THREE.Vector3();
  for (let y = 0; y < H; y++) {
    const theta = ((y + 0.5) / H) * Math.PI; // from the top
    for (let x = 0; x < W; x++) {
      const phi = ((x + 0.5) / W) * Math.PI * 2;
      // (three's SphereGeometry: x = -cos(phi) sin(theta), y = cos(theta), z = sin(phi) sin(theta))
      dir.set(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
      if (dir.dot(fwd) < 0.15) continue;
      const sx2 = dir.dot(right);
      const sy2 = -dir.dot(up); // down the decal
      if (Math.abs(sx2) > 1 || Math.abs(sy2) > 1) continue;
      const ix = Math.min(S - 1, Math.floor(px(sx2)));
      const iy = Math.min(S - 1, Math.floor(px(sy2)));
      const di = (iy * S + ix) * 4;
      const i = (y * W + x) * 4;
      const pa = patch[di + 3] / 255;
      if (pa > 0) for (let k = 0; k < 3; k++) px2[i + k] = px2[i + k] * (1 - pa) + patch[di + k] * pa;
      const ma = marks[di + 3] / 255;
      if (ma > 0) {
        // Charcoal in the weave: the brighter (raised) the strand there, the more pigment it holds.
        const luma = (px2[i] * 0.3 + px2[i + 1] * 0.59 + px2[i + 2] * 0.11) / 255;
        const a = ma * Math.min(1, 0.45 + luma * 0.9) * (0.85 + rand() * 0.15);
        for (let k = 0; k < 3; k++) px2[i + k] = px2[i + k] * (1 - a) + [22, 20, 19][k] * a;
      }
    }
  }
  g.putImageData(img, 0, 0);
  dummyTex = new THREE.CanvasTexture(c);
  dummyTex.colorSpace = THREE.SRGBColorSpace;
  dummyTex.anisotropy = 4;
  return dummyTex;
}

/**
 * The top of a dummy's sack: the burlap gathered into a frayed tuft and
 * tied off with a fat sand-coloured rope knot (a ring round the neck and a
 * twisted loop over it), its loose end trailing down the side and off the
 * ball. On its body, so it all rolls with it.
 */
function dummyKnot(r) {
  const D = CONFIG.render.dummy;
  const knot = new THREE.Group();
  const rope = clearOccluder(toonMaterial(D.ropeColor));
  const outlined = (geo, mat, grow = 1.1) => {
    const h = new THREE.Mesh(geo, outlineHullMaterial);
    h.scale.setScalar(grow);
    const g = new THREE.Group();
    g.add(h, new THREE.Mesh(geo, mat));
    return g;
  };
  // The ring round the neck, and a loop twisted over it (the knot).
  knot.add(outlined(new THREE.TorusGeometry(r * 0.21, r * 0.095, 8, 18).rotateX(Math.PI / 2), rope));
  const loop = outlined(new THREE.TorusGeometry(r * 0.13, r * 0.075, 8, 14), rope);
  loop.position.set(r * 0.12, r * 0.06, r * 0.12);
  loop.rotation.set(0.5, 0.8, 0.3);
  knot.add(loop);
  // The tuft: the gathered burlap above it, flaring out, its top frayed.
  const tuftGeo = new THREE.CylinderGeometry(r * 0.3, r * 0.16, r * 0.42, 12, 1, true).translate(0, r * 0.25, 0);
  const pos = tuftGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > r * 0.3) pos.setY(i, pos.getY(i) + (i % 3 === 0 ? r * 0.08 : i % 3 === 1 ? -r * 0.04 : 0));
  tuftGeo.computeVertexNormals();
  knot.add(outlined(tuftGeo, clearOccluder(toonMaterial(0xa9783f, { side: THREE.DoubleSide })), 1.08));
  // The trailing cord: from the knot over the crown, down the right side past the seam, and off the ball.
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(r * 0.2, 0, r * 0.05),
    new THREE.Vector3(r * 0.5, -r * 0.12, -r * 0.05),
    new THREE.Vector3(r * 0.86, -r * 0.52, -r * 0.05),
    new THREE.Vector3(r * 1.06, -r * 1.0, r * 0.08),
    new THREE.Vector3(r * 1.16, -r * 1.35, r * 0.3),
  ]);
  knot.add(outlined(new THREE.TubeGeometry(curve, 24, r * 0.07, 7, false), rope, 1.12));
  // Its frayed end: a little splayed tuft of fibres.
  const end = outlined(new THREE.ConeGeometry(r * 0.1, r * 0.16, 7).translate(0, -r * 0.08, 0), rope, 1.1);
  end.position.copy(curve.getPoint(1));
  end.lookAt(curve.getPoint(1).add(curve.getTangent(1)));
  end.rotateX(-Math.PI / 2);
  knot.add(end);
  knot.position.y = r * 0.99; // (the ring sits on the crown, not sunk into it)
  return knot;
}

/**
 * A goblin's skin (after your reference painting; its bright green is the
 * material's colour, which this multiplies): a little broad tonal
 * variation, and grime: irregular clustered patches of muted olive-brown
 * dirt, gathered on its forehead, temples and upper cheeks (round where
 * the face sits: the front is a quarter of the way round, u = 0.25, its
 * middle level with the eyes; the face's drawing is see-through between
 * its features, so the grime shows there), where the high camera sees
 * them; a few more scattered elsewhere. Wrapped round its body, which turns
 * with its face. Also on its fist, so the two match.
 */
/**
 * A goblin's own look (from its id, so the same goblin always looks the
 * same, in play and in the inspector): a seed for its dirt and stitches,
 * a very slight skin tone, its hat's brown (within about 10%), and a scar
 * on one cheek or none (about half have one).
 */
function goblinVariant(id = '') {
  let h = 2166136261;
  for (const ch of String(id).replace(/^inspect-/, '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let s = (h >>> 0) % 2147483646 + 1;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return {
    seed: (h >>> 0) % 100000,
    tone: 0.95 + rand() * 0.1, // skin: ±5%
    hue: (rand() - 0.5) * 0.03,
    hatTone: 0.9 + rand() * 0.2, // the hat's brown: ±10%
    scar: rand() < 0.5 ? 0 : rand() < 0.5 ? -1 : 1, // none, its right cheek (your left), its left
    stitches: 2 + Math.floor(rand() * 3), // 2 to 4
  };
}

const goblinSkins = new Map();
function goblinSkin(gv) {
  const key = `${gv.seed}`;
  if (goblinSkins.has(key)) return goblinSkins.get(key);
  const W = 256;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  let seed = 53 + gv.seed;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Its bright green, a very slight shade off (its own tone).
  const base = new THREE.Color(CONFIG.colors.enemy).offsetHSL(gv.hue, 0, 0).multiplyScalar(gv.tone);
  g.fillStyle = `#${base.getHexString()}`;
  g.fillRect(0, 0, W, H);
  // Broad, soft tonal variation: a shade lighter and darker in patches (the green stays bright).
  for (let k = 0; k < 40; k++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 8 + rand() * 18;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const light = rand() < 0.5;
    grad.addColorStop(0, light ? 'rgba(200,235,120,0.22)' : 'rgba(50,100,30,0.2)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    for (const dx of [-W, 0, W]) g.fillRect(x - r + dx, y - r, r * 2, r * 2);
  }
  // A smear of grime: an irregular, lopsided streak of dark brown dirt,
  // dragged one way (thicker at one end, trailing off at the other), its
  // edge ragged and crisp, not blurred; a darker core inside it.
  const grime = (x, y, rx, ry) => {
    const ang = (rand() - 0.5) * 1.2; // the way it was smeared
    const smear = (scale, color) => {
      g.fillStyle = color;
      for (const dx of [-W, 0, W]) {
        g.beginPath();
        const n = 22;
        for (let j = 0; j <= n; j++) {
          const a = (j / n) * Math.PI * 2;
          // Lopsided: fat at the leading end (cos > 0), thin trailing off.
          const fat = 0.55 + 0.45 * Math.max(0, Math.cos(a));
          const w = (0.62 + rand() * 0.55) * scale; // ragged
          const lx = Math.cos(a) * rx * w;
          const ly = Math.sin(a) * ry * w * fat;
          g.lineTo(x + dx + lx * Math.cos(ang) - ly * Math.sin(ang), y + lx * Math.sin(ang) + ly * Math.cos(ang));
        }
        g.fill();
      }
    };
    smear(1, `rgba(${92 + rand() * 12},${64 + rand() * 8},${30 + rand() * 6},0.72)`);
    smear(0.55, `rgba(${70 + rand() * 10},${46 + rand() * 6},${20 + rand() * 6},0.6)`);
  };
  const front = W * 0.25; // where the face looks
  // Forehead (above the brows, below the hat's brim), temples, upper cheeks.
  // Its smears: somewhere on its forehead, temples and cheeks (each goblin
  // its own picks and turns), and a couple elsewhere.
  const spots = [
    [-9, 0.24, 13, 7], // forehead
    [15, 0.2, 9, 5],
    [-37, 0.36, 7, 9], // temples (u runs from -x: lower u is the goblin's right, your left)
    [37, 0.4, 6, 8],
    [-28, 0.62, 7, 5], // cheeks
    [30, 0.64, 5, 4],
  ];
  for (const [dx, y, rx, ry] of spots) {
    if (rand() < 0.25) continue; // not every goblin is dirty everywhere
    grime(front + dx + (rand() - 0.5) * 16, H * y + (rand() - 0.5) * 10, rx * (0.8 + rand() * 0.4), ry * (0.8 + rand() * 0.4));
  }
  for (let k = 0; k < 2 + Math.floor(rand() * 3); k++) grime(front + 60 + rand() * (W - 120), H * (0.25 + rand() * 0.5), 8 + rand() * 6, 6 + rand() * 4);
  // A scar (about half of them): an old one on a cheek, two crossed
  // strokes, dark brown, crooked, tapering to points, with a darker seam.
  if (gv.scar) {
    const cx = front - gv.scar * 31; // (its left cheek is your right: higher u)
    const cy = H * 0.53;
    const stroke = (x0, y0, x1, y1, bend, w) => {
      const mx = (x0 + x1) / 2 + bend;
      const my = (y0 + y1) / 2 - bend * 0.5;
      const nx = -(y1 - y0);
      const ny = x1 - x0;
      const len = Math.hypot(nx, ny) || 1;
      g.fillStyle = '#5c3222';
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(mx + (nx / len) * w, my + (ny / len) * w, x1, y1);
      g.quadraticCurveTo(mx - (nx / len) * w, my - (ny / len) * w, x0, y0);
      g.fill();
      g.strokeStyle = 'rgba(40,16,10,0.85)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x0 + (mx - x0) * 0.25, y0 + (my - y0) * 0.25);
      g.quadraticCurveTo(mx, my, x1 + (mx - x1) * 0.25, y1 + (my - y1) * 0.25);
      g.stroke();
    };
    const t = (rand() - 0.5) * 0.5; // its tilt
    const L = 7.5;
    const end = (a) => [Math.cos(a) * L, Math.sin(a) * L];
    const [ax, ay] = end(Math.PI * 0.3 + t);
    const [bx, by] = end(Math.PI * 0.7 + t);
    stroke(cx - ax, cy - ay, cx + ax, cy + ay, 1.2, 2.8);
    stroke(cx - bx, cy - by, cx + bx, cy + by, -1, 2.4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  goblinSkins.set(key, tex);
  return tex;
}

/**
 * A goblin's hat's felt (its lathe's UVs: u round from the front, v from
 * the brim up to the tip): its plain, warm medium brown, matte (the
 * material's soft light ramp), with one patch sewn on: a clearly lighter
 * brown piece of fabric on its upper surface, facing the high camera, big
 * enough to read at play zoom, held on by three short, dark stitches.
 */
const goblinHats = new Map();
function goblinHatTexture(gv) {
  const key = `${gv.seed}`;
  if (goblinHats.has(key)) return goblinHats.get(key);
  const W = 256;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  let seed = 61 + gv.seed;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const felt = new THREE.Color(CONFIG.render.goblin.hatColor);
  g.fillStyle = `#${felt.getHexString()}`;
  g.fillRect(0, 0, W, H);
  // The patch: an irregular four-sided piece, a little off the front (each goblin's a little different), a darker edge round it.
  // Square on the front (u = 0, wrapping) and a little up the cone: the
  // surface the game's camera sees most of.
  const px = W * ((rand() - 0.5) * 0.03);
  const py = H * (0.5 + rand() * 0.03); // (canvas top is the tip)
  const corners = [[-30, -17], [27, -20], [31, 15], [-25, 19]].map(([x, y]) => [px + x + (rand() - 0.5) * 7, py + y + (rand() - 0.5) * 6]);
  const shape = (dx) => {
    g.beginPath();
    corners.forEach(([x, y], k) => (k ? g.lineTo(x + dx, y) : g.moveTo(x + dx, y)));
    g.closePath();
  };
  for (const dx of [-W, 0, W]) {
    shape(dx);
    g.fillStyle = `#${felt.clone().lerp(new THREE.Color(0xd8a46a), 0.55).getHexString()}`; // a clearly lighter, warmer tan-brown
    g.fill();
    g.strokeStyle = 'rgba(34,16,6,0.9)';
    g.lineWidth = 4;
    g.stroke();
  }
  // Three short, dark stitches over its edges, square to them.
  for (const [a, b] of [[0, 1], [1, 2], [3, 0]]) {
    const [x0, y0] = corners[a];
    const [x1, y1] = corners[b];
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const ang = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
    const dx = Math.cos(ang) * 9;
    const dy = Math.sin(ang) * 9;
    for (const ox of [-W, 0, W]) {
      g.strokeStyle = '#24110a';
      g.lineWidth = 7.5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(mx - dx + ox, my - dy);
      g.lineTo(mx + dx + ox, my + dy);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  goblinHats.set(key, tex);
  return tex;
}

/**
 * A Ghost's sheet (your mockup, render.ghost): a lathe from the hem up, a
 * dome over the ball (round its middle, a little bigger than it), the
 * sides falling straight and then flaring out to the floor, with soft
 * vertical folds that deepen toward the hem and a wavy bottom edge.
 * ripple(dt, speed) sets the hem moving, gently at rest and more as it glides.
 * Returns { geometry, hull (its outline: a copy grown along its normals), ripple }.
 */
function ghostSheet(r) {
  const G = CONFIG.render.ghost;
  const dome = r * G.dome;
  // (Points close together near the hem, so its waves and folds come out smooth.)
  const pts = [];
  for (const [k, y] of [[1, 0.015], [0.985, 0.05], [0.965, 0.1], [0.94, 0.16], [0.91, 0.24], [0.88, 0.34], [0.86, 0.46], [0.86, 0.6], [0.87, 0.75], [0.87, 0.88]]) {
    const out = dome + (r * G.hem - dome) * Math.max(0, (k - 0.86) / 0.14); // flaring from the dome's width out to the hem
    pts.push(new THREE.Vector2(out, y * r));
  }
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(0.001, dome * Math.cos(a)), r + dome * Math.sin(a)));
  }
  const geo = new THREE.LatheGeometry(pts, 72);
  const pos = geo.attributes.position;
  const base = Float32Array.from(pos.array);
  const shape = (t) => {
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      const z = base[i * 3 + 2];
      const rad = Math.hypot(x, z);
      if (rad < 1e-4 || y > r) continue;
      const th = Math.atan2(z, x);
      const low = 1 - y / r; // 0 at the middle, 1 at the floor
      // Folds: soft flutes down the sides, deeper toward the hem, drifting a little.
      const fold = 1 + G.folds * low * low * Math.sin(th * G.foldCount + t * 0.6);
      // The hem: a wavy bottom edge, rippling.
      const lift = low > 0.8 ? r * G.hemWave * (0.5 + 0.5 * Math.sin(th * G.foldCount + t * 1.8)) * ((low - 0.8) / 0.2) ** 2 : 0;
      pos.setXYZ(i, (x / rad) * rad * fold, y + lift, (z / rad) * rad * fold);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };
  shape(0);
  const hull = grownCopy(geo, r * 0.05);
  let t = Math.random() * 10;
  let pace = 0;
  return {
    geometry: geo,
    hull,
    ripple(dt, speed) {
      if (dt <= 0) return;
      pace += (Math.min(1, speed / 3) - pace) * Math.min(1, dt * 4);
      t += dt * (1 + pace * 3);
      shape(t);
      // (The outline follows the sheet's new shape.)
      const hp = hull.attributes.position;
      const np = geo.attributes.normal;
      for (let i = 0; i < hp.count; i++) hp.setXYZ(i, pos.getX(i) + np.getX(i) * r * 0.05, pos.getY(i) + np.getY(i) * r * 0.05, pos.getZ(i) + np.getZ(i) * r * 0.05);
      hp.needsUpdate = true;
    },
  };
}
