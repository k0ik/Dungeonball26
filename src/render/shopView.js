// The peddler's shop (design doc: The peddler), after your mockup: a market
// stall over the dark floor, its patchwork awning in faded reds, pinks and
// tan, stitched and ragged at the edge, two wooden shelves of goods, each
// with a gold price tag (a "SOLD" sign once bought), your ball at the
// bottom left and the merchant at the bottom right: a little old fellow
// under a big spotted mushroom cap, with a white beard, a purple robe and a
// glowing lantern, dozing contentedly. Your gold top left, your HP top
// right, Continue at the bottom. Drawn by its own small renderer (like the
// inspector), over the board.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { toonMaterial, outlineHullMaterial } from './materials.js';
import { itemMesh } from './itemsView.js';
import { createBallView } from './ballView.js';
import { faceCap } from './faces.js';
import { createBreather } from './breathe.js';
import { createHeldGear } from './heldGear.js';
import { disposeTree } from './dispose.js';

const S = CONFIG.shop;
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

/** A mesh with its black outline (a slightly bigger back-faced copy). */
function outlined(geo, mat, hull = 1.06) {
  const g = new THREE.Group();
  const h = new THREE.Mesh(geo, outlineHullMaterial);
  h.scale.setScalar(hull);
  g.add(h, new THREE.Mesh(geo, mat));
  return g;
}

/** The floor: dark stone tiles, drawn once. */
let floorTex = null;
function floorTexture() {
  if (floorTex) return floorTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#2b2a2e';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#323136';
  g.fillRect(4, 4, 120, 120);
  floorTex = new THREE.CanvasTexture(c);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(9, 9);
  return floorTex;
}

/** The stall: posts, two shelves, X-braces at the sides, and the patchwork awning on top. */
function buildStall() {
  const stall = new THREE.Group();
  const wood = toonMaterial(S.woodColor);
  const iron = toonMaterial(0x55575e);
  const W = S.stallWidth;
  const D = S.shelfDepth;
  const post = (x, z, h) => {
    const p = outlined(new THREE.BoxGeometry(0.12, h, 0.12), wood, 1.08);
    p.position.set(x, h / 2, z);
    stall.add(p);
  };
  for (const x of [-W / 2, W / 2]) {
    post(x, D / 2, S.awningFront);
    post(x, -D / 2, S.awningBack);
  }
  for (const y of S.shelves) {
    const shelf = outlined(new THREE.BoxGeometry(W + 0.24, 0.09, D + 0.1), wood, 1.04);
    shelf.position.set(0, y - 0.045, 0);
    stall.add(shelf);
    for (const x of [-W / 2, W / 2]) {
      const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), iron);
      bolt.position.set(x, y - 0.045, D / 2 + 0.07);
      stall.add(bolt);
    }
  }
  // X-braces at the sides.
  for (const x of [-W / 2, W / 2]) {
    for (const lean of [-1, 1]) {
      const b = outlined(new THREE.BoxGeometry(0.06, S.shelves[1] - 0.1, 0.06), wood, 1.1);
      b.position.set(x, (S.shelves[0] + S.shelves[1]) / 2 - 0.2, 0);
      b.rotation.x = lean * 0.45;
      stall.add(b);
    }
  }
  // The awning: a patchwork of faded cloths, sloping down toward you, stitched at the seams.
  const awning = new THREE.Group();
  const cols = S.awningCols;
  const rows = 2;
  const aw = W + 0.6;
  const front = { y: S.awningFront, z: D / 2 + 0.25 };
  const back = { y: S.awningBack, z: -D / 2 - 0.1 };
  const slope = Math.atan2(back.y - front.y, front.z - back.z);
  const depth = Math.hypot(back.y - front.y, front.z - back.z);
  awning.position.set(0, (front.y + back.y) / 2, (front.z + back.z) / 2);
  awning.rotation.x = slope;
  const pw = aw / cols;
  const ph = depth / rows;
  let n = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const color = S.awningColors[(c * 3 + r * 2 + (c > 2 ? 1 : 0)) % S.awningColors.length];
      const patch = outlined(new THREE.BoxGeometry(pw * 1.03, 0.04, ph * 1.03), toonMaterial(color), 1.02);
      patch.position.set(-aw / 2 + pw * (c + 0.5), 0.004 * ((n++ % 3) - 1), -depth / 2 + ph * (r + 0.5));
      awning.add(patch);
    }
  }
  // Stitches across the seams.
  const thread = toonMaterial(S.stitchColor);
  for (let c = 1; c < cols; c++) {
    for (let k = 0; k < 3; k++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.025), thread);
      st.position.set(-aw / 2 + pw * c, 0.01, -depth / 2 + depth * (0.2 + 0.3 * k));
      awning.add(st);
    }
  }
  // The ragged front edge: flaps of cloth hanging down, of uneven lengths.
  for (let i = 0; i < cols * 2; i++) {
    const len = 0.1 + 0.16 * ((i * 7) % 5) / 4;
    const flap = outlined(new THREE.BoxGeometry(pw / 2 * 0.96, len, 0.03), toonMaterial(S.awningColors[(i + 1) % S.awningColors.length]), 1.03);
    flap.position.set(-aw / 2 + (pw / 2) * (i + 0.5), front.y - len / 2 - 0.01, front.z);
    stall.add(flap);
  }
  stall.add(awning);
  return stall;
}

/** The merchant's face: eyes shut, content, painted (his beard covers his mouth). */
let merchantTex = null;
function merchantFace() {
  if (merchantTex) return merchantTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = '#2a160c';
  g.lineCap = 'round';
  g.lineWidth = 5;
  for (const x of [46, 82]) {
    g.beginPath();
    g.arc(x, 50, 10, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  }
  g.fillStyle = 'rgba(232, 120, 100, 0.4)';
  for (const x of [32, 96]) {
    g.beginPath();
    g.ellipse(x, 66, 9, 6, 0, 0, Math.PI * 2);
    g.fill();
  }
  merchantTex = new THREE.CanvasTexture(c);
  merchantTex.colorSpace = THREE.SRGBColorSpace;
  return merchantTex;
}

/** The merchant: a robed little fellow under a big spotted mushroom cap, white-bearded, holding a lantern. */
function buildMerchant() {
  const m = new THREE.Group();
  const robe = outlined(new THREE.SphereGeometry(0.42, 24, 16), toonMaterial(S.robeColor), 1.05);
  robe.position.y = 0.4;
  robe.scale.set(1, 0.95, 0.9);
  m.add(robe);
  // His head, with the face painted on its front.
  const head = new THREE.Group();
  head.position.y = 0.72;
  const skin = outlined(new THREE.SphereGeometry(0.28, 20, 14), toonMaterial(S.skinColor), 1.05);
  head.add(skin);
  const cap = faceCap(merchantFace(), 0.28);
  cap.pivot.position.y = 0;
  head.add(cap.pivot);
  // A bulbous nose and a big white beard (clumps), under the eyes.
  const nose = outlined(new THREE.SphereGeometry(0.07, 12, 8), toonMaterial(0xd98a6a), 1.12);
  nose.position.set(0, -0.02, 0.27);
  head.add(nose);
  const beardMat = toonMaterial(0xf4f1ea);
  for (const [x, y, z, s] of [[0, -0.14, 0.2, 0.15], [-0.12, -0.1, 0.18, 0.11], [0.12, -0.1, 0.18, 0.11], [-0.06, -0.24, 0.17, 0.11], [0.06, -0.24, 0.17, 0.11], [0, -0.32, 0.14, 0.09]]) {
    const b = outlined(new THREE.SphereGeometry(s, 12, 8), beardMat, 1.08);
    b.position.set(x, y, z);
    head.add(b);
  }
  m.add(head);
  // The mushroom cap: a wide dome, red with cream spots and a patch, its rim drooping.
  const capG = new THREE.Group();
  capG.position.y = 0.98; // above his eyes, so his face shows under the brim
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push(new THREE.Vector2(0.56 * Math.cos(t * Math.PI * 0.5) + 0.005, 0.5 * Math.sin(t * Math.PI * 0.5) - 0.1 * (1 - t) ** 3));
  }
  const domeGeo = new THREE.LatheGeometry(pts, 28);
  capG.add(outlined(domeGeo, toonMaterial(S.capColor, { side: THREE.DoubleSide }), 1.04));
  // Its underside: a pale disc of gills, so the cap's rim reads from below.
  const gills = new THREE.Mesh(new THREE.CircleGeometry(0.55, 28).rotateX(Math.PI / 2), toonMaterial(0xe8d2b0, { side: THREE.DoubleSide }));
  gills.position.y = -0.09;
  capG.add(gills);
  const spot = toonMaterial(0xf2dcc0);
  for (const [a, e, s] of [[0.4, 0.5, 0.08], [1.6, 0.35, 0.1], [2.6, 0.6, 0.07], [3.8, 0.3, 0.09], [5.0, 0.55, 0.08], [0.9, 1.1, 0.07]]) {
    const d = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const sp = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 6), spot);
    sp.position.set(d.x * 0.56, d.y * 0.5, d.z * 0.56);
    sp.scale.set(1, 0.35, 1);
    sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    capG.add(sp);
  }
  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.14), toonMaterial(0xc98b5e));
  patch.position.set(-0.24, 0.38, 0.22);
  patch.rotation.set(0.6, 0.3, 0.5);
  capG.add(patch);
  capG.rotation.set(-0.12, 0, -0.14); // tipped back and to one side, jaunty
  m.add(capG);
  // The lantern, in front of him at his side: a dark frame round a glowing pane, with a warm light.
  const lantern = new THREE.Group();
  lantern.position.set(0.38, 0.28, 0.3);
  const frame = toonMaterial(0x3a2a1c);
  lantern.add(outlined(new THREE.BoxGeometry(0.16, 0.03, 0.16), frame, 1.1));
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.13), new THREE.MeshBasicMaterial({ color: 0xffc85a }));
  glass.position.y = 0.1;
  lantern.add(glass);
  const top = outlined(new THREE.ConeGeometry(0.11, 0.08, 4), frame, 1.1);
  top.position.y = 0.22;
  top.rotation.y = Math.PI / 4;
  lantern.add(top);
  const light = new THREE.PointLight(0xffb347, 2.2, 3, 1.5);
  light.position.y = 0.12;
  lantern.add(light);
  m.add(lantern);
  return { object: m, light, glass };
}

/**
 * `container`: where the shop goes (over the board). Returns { open(model,
 * actions) } -> { update(model), close() }. A model is { gold, hp, maxHp,
 * sword, shield, say: { text } | null, slots: [{ kind, name, price,
 * text, empty, poor }] }; actions { inspect(i), tip(), leave() }.
 */
export function createShopView(container) {
  const el = document.createElement('div');
  el.className = 'shop';
  el.innerHTML = `<canvas></canvas>
    <div class="sh-top"><span class="sh-gold"><i class="coin"></i><b></b></span><span class="sh-hp"><i class="sh-heart"></i><b></b></span></div>
    <div class="sh-tags"></div>
    <button type="button" class="sh-say"><span></span></button>
    <button type="button" class="card-skip sh-leave">Continue</button>`;
  container.appendChild(el);
  const canvas = el.querySelector('canvas');
  const tagsEl = el.querySelector('.sh-tags');
  const sayEl = el.querySelector('.sh-say');
  let renderer = null;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff0dc, 0x2a2420, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(-2, 5, 4);
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: floorTexture(), color: 0x6a6670 }) /* dark stone, as in the mockup */);
  scene.add(floor);
  scene.add(buildStall());
  const merchant = buildMerchant();
  merchant.object.rotation.y = -0.2;
  merchant.object.scale.setScalar(S.merchantScale);
  const breathe = createBreather();
  const merchantBreath = new THREE.Group(); // (breathes about his feet)
  merchantBreath.position.set(S.merchantAt[0], 0, S.merchantAt[1]);
  merchantBreath.add(merchant.object);
  scene.add(merchantBreath);
  const heroBall = { x: S.heroAt[0], z: S.heroAt[1], vx: 0, vz: 0, radius: CONFIG.ball.diameter / 2 * S.heroScale };
  const camera = new THREE.PerspectiveCamera(S.fov, 1, 0.05, 50);
  const heroView = createBallView(heroBall, { color: CONFIG.colors.hero, finish: CONFIG.render.heroFinish, toCamera: new THREE.Vector3(0, 0.4, 1).normalize(), stroke: CONFIG.render.heroStroke });
  scene.add(heroView.object);
  // Your sword and shield, if you hold them (or just bought them): beside
  // your ball as in play, so you can see what you already have.
  const gear = createHeldGear(scene, { scale: S.heroScale });

  let slotMeshes = [];
  let model = null;
  let actions = null;
  let raf = 0;
  let last = 0;
  let t = 0;

  function size() {
    const w = el.clientWidth || 400;
    const h = el.clientHeight || 700;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Fit the stall's width (and you and the merchant) in a narrow view.
    const fitW = S.fitWidth;
    const vfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(S.fov) / 2) * Math.max(1, (fitW / S.fitHeight) / camera.aspect));
    camera.fov = THREE.MathUtils.radToDeg(vfov);
    camera.position.set(0, S.camHeight, S.camDistance);
    camera.lookAt(0, S.lookAtY, 0);
    camera.updateProjectionMatrix();
    // (Before the first frame draws: the tags are placed through this camera,
    // and its view matrix is otherwise only brought up to date by a render.
    // Without it the tags sat below their shelves until something was bought.)
    camera.updateMatrixWorld();
  }

  /** The goods on the shelves, one per slot (none once sold). */
  function buildGoods() {
    for (const g of slotMeshes) {
      if (!g) continue;
      scene.remove(g);
      disposeTree(g);
    }
    slotMeshes = model.slots.map((s, i) => {
      if (s.empty) return null; // bought, or not stocked: bare shelf
      const g = itemMesh({ kind: s.kind });
      const drop = [];
      g.traverse((o) => (o.userData.xray || o === g.userData.shadow) && drop.push(o));
      for (const o of drop) o.parent.remove(o);
      g.scale.multiplyScalar(S.itemScale * (s.kind === 'potion' ? 0.42 : 1)); // (bottles small, clear of the awning's flaps)
      const [x, shelf] = S.slotAt[i];
      g.position.set(x, S.shelves[shelf], 0.02);
      if (s.kind === 'sword') {
        g.rotation.set(0, 0.3, -0.85); // leaning, as if laid on the shelf...
        g.position.x -= 0.18; // ...its middle over its tag (it leans to the right)
      }
      if (s.kind === 'shield') g.rotation.y = 0.15;
      g.userData.baseY = g.position.y;
      g.userData.phase = i * 1.3;
      scene.add(g);
      return g;
    });
  }

  /** The tags: a gold price tag under each slot (a SOLD sign once bought), placed by projecting the shelf's front edge. */
  const v = new THREE.Vector3();
  function placeTags() {
    const w = el.clientWidth;
    const h = el.clientHeight;
    [...tagsEl.children].forEach((tag) => {
      const [x, shelf] = S.slotAt[Number(tag.dataset.slot)];
      v.set(x, S.shelves[shelf] - 0.05, S.shelfDepth / 2 + 0.06).project(camera);
      tag.style.left = `${((v.x + 1) / 2) * w}px`;
      tag.style.top = `${((1 - v.y) / 2) * h}px`;
    });
    // The merchant's bubble: just below his feet, its tail pointing up at him.
    v.set(S.merchantAt[0], 0, S.merchantAt[1] + 0.25).project(camera);
    const mx = ((v.x + 1) / 2) * w;
    const bw = sayEl.offsetWidth || w * 0.9;
    const left = Math.max(8, Math.min(w - bw - 8, mx - bw * 0.7));
    sayEl.style.left = `${left}px`;
    sayEl.style.top = `${((1 - v.y) / 2) * h + 6}px`;
    sayEl.style.setProperty('--tail', `${Math.max(18, Math.min(bw - 18, mx - left))}px`);
  }

  function render(m) {
    model = m;
    gear.set(heroBall, { sword: m.sword, shield: m.shield });
    el.querySelector('.sh-gold b').textContent = m.gold;
    el.querySelector('.sh-hp b').textContent = `${m.hp}/${m.maxHp} HP`;
    tagsEl.innerHTML = '';
    m.slots.forEach((s, i) => {
      if (s.empty) return; // bought, or not stocked: bare shelf, no sign
      const tag = document.createElement('button');
      tag.type = 'button';
      tag.dataset.slot = i;
      // Too dear: the tag stays, dimmed and crossed out with a circle-slash
      // (still opens the closer look, which says why).
      tag.className = `sh-tag${s.poor ? ' poor' : ''}`;
      tag.innerHTML = '<i class="coin"></i><b></b>';
      tag.querySelector('b').textContent = s.price;
      tag.title = `${s.name}: ${s.text}${s.poor ? ' (Not enough gold)' : ''}`;
      tag.setAttribute('aria-label', tag.title);
      tag.addEventListener('click', () => actions.inspect(i)); // a closer look first, with BUY
      tagsEl.append(tag);
    });
    sayEl.hidden = !m.say;
    if (m.say) {
      sayEl.querySelector('span').textContent = m.say.text;
    }
    if (renderer) {
      buildGoods();
      placeTags();
    }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    t += dt;
    // The goods bob gently; the merchant breathes; his lantern flickers.
    for (const g of slotMeshes) if (g) g.position.y = g.userData.baseY + 0.015 * Math.sin(t * 1.6 + g.userData.phase);
    breathe(merchantBreath, dt, 0, false);
    const f = 0.85 + 0.1 * Math.sin(t * 9) + 0.05 * Math.sin(t * 23);
    merchant.light.intensity = 2.2 * f;
    merchant.glass.material.color.setRGB(1, 0.78 * f, 0.35 * f);
    heroView.update(dt);
    gear.update(dt, camera);
    renderer.render(scene, camera);
    placeTags(); // kept on their shelves (a resize, a late layout)
  }

  el.querySelector('.sh-leave').addEventListener('click', () => actions?.leave());
  sayEl.addEventListener('click', () => actions?.tip?.()); // another tip
  // Click a thing on the shelf for a closer look (with BUY): what's under the pointer.
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  canvas.addEventListener('click', (e) => {
    if (!actions) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(slotMeshes.filter(Boolean), true);
    if (!hits.length) {
      if (ray.intersectObject(merchant.object, true).length) actions.tip?.(); // tapping him: another tip
      return;
    }
    let o = hits[0].object;
    while (o && !slotMeshes.includes(o)) o = o.parent;
    const i = slotMeshes.indexOf(o);
    if (i >= 0) actions.inspect(i);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!actions) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    canvas.style.cursor = ray.intersectObjects([...slotMeshes.filter(Boolean), merchant.object], true).length ? 'pointer' : '';
  });
  const onResize = () => renderer && (size(), placeTags());
  window.addEventListener('resize', onResize);

  return {
    open(m, a) {
      actions = a;
      renderer ??= new THREE.WebGLRenderer({ canvas, antialias: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x1d1c20);
      el.classList.add('on');
      size();
      render(m);
      last = 0;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
      return {
        update: render,
        close() {
          cancelAnimationFrame(raf);
          el.classList.remove('on');
          actions = null;
        },
      };
    },
  };
}
