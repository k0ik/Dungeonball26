// The inspector (design doc: Inspecting things): click an enemy, a barrel or
// chest, or a pickup on your turn to learn about it. A modal over the paused
// board, like the artifact card: on the left a close-up of the thing on a
// stone plinth, drawn by its own small renderer and alive (an enemy breathes,
// glances about, now and then spots you, "!", hops, and loses you again,
// "?"); on the right its name and what it does. Drag the close-up to turn
// it; click outside it or press Esc to close.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { toonMaterial, outlineHullMaterial } from './materials.js';
import { disposeTree } from './dispose.js';

const I = CONFIG.inspect;

/**
 * `container`: the game's container (the modal goes over it). `hold(on)`
 * pauses the game behind it. Returns { open(entry), close(), get isOpen }.
 * An entry is { name, text, build() } where build() returns
 * { object, update(dt), aware?(on) }: the model (standing on y = 0, centred
 * at x = z = 0), its per-frame animation, and (for a creature) its
 * awareness, which the inspector cycles.
 */
export function createInspector(container, hold) {
  const el = document.createElement('div');
  el.className = 'inspect';
  el.innerHTML = `<div class="ins-panel" role="dialog" aria-modal="true">
      <div class="ins-stage"><canvas></canvas><b class="ins-alert" hidden></b><span class="ins-turn">Drag to turn</span></div>
      <div class="ins-info"><h2></h2><p></p><div class="ins-buy" hidden><span class="ins-price"><i class="coin"></i><b></b></span><button type="button" class="ins-buy-btn">BUY</button><small class="ins-why"></small></div><button type="button" class="card-skip ins-close">Close</button></div>
      <button type="button" class="ins-x" aria-label="Close">×</button>
    </div>`;
  container.appendChild(el);
  const canvas = el.querySelector('canvas');
  const stage = el.querySelector('.ins-stage');
  const alert = el.querySelector('.ins-alert');
  let renderer = null; // made on first open (a second WebGL context only when wanted)

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff3e0, 0x30261d, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-2, 4, 3);
  scene.add(sun);
  // The plinth: a squat stone slab, its top at y = 0.
  const plinth = new THREE.Group();
  const slabGeo = new THREE.CylinderGeometry(0.62, 0.66, 0.16, 8);
  const slab = new THREE.Mesh(slabGeo, toonMaterial(0x6b625a));
  slab.position.y = -0.082; // its top a hair below the floor the model stands on (shadows there would flicker)
  const slabHull = new THREE.Mesh(slabGeo, outlineHullMaterial);
  slabHull.scale.setScalar(1.03);
  slabHull.position.y = -0.082;
  plinth.add(slabHull, slab);
  scene.add(plinth);
  const turntable = new THREE.Group(); // dragged round (the plinth turns with it)
  scene.add(turntable);
  turntable.add(plinth);
  const camera = new THREE.PerspectiveCamera(I.fov, 1, 0.05, 50);
  const target = new THREE.Vector3();

  let current = null; // { model, entry, aware state }
  let raf = 0;
  let last = 0;
  let spin = 0; // the turntable's angle
  let spinVel = 0;
  let drag = null;

  /** Frame the model: the camera looks down at it from the south at inspect.elevationDeg, at a distance that fits it. */
  function frame(object) {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const height = Math.max(size.y, 0.3);
    const width = Math.max(size.x, size.z, 0.3);
    // Its bounding sphere (whatever its shape: tall, wide or deep) fits the view, with a margin.
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    target.copy(sphere.center);
    const dist = (sphere.radius * I.fit) / Math.sin(THREE.MathUtils.degToRad(I.fov) / 2);
    const e = THREE.MathUtils.degToRad(I.elevationDeg);
    camera.position.set(0, target.y + Math.sin(e) * dist, Math.cos(e) * dist);
    camera.lookAt(target);
    plinth.scale.setScalar(Math.max(0.45, width * 0.85));
  }

  function size() {
    const w = stage.clientWidth || 260;
    const h = stage.clientHeight || 260;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // The awareness cycle: idle a while, then "!" (it hops and glares), then "?" as it loses you, then idle again.
  function tickAware(a, dt) {
    if (!a) return;
    a.left -= dt;
    if (a.left > 0) return;
    if (a.phase === 'idle') {
      a.phase = 'aware';
      a.left = I.awareSeconds;
      current.model.aware(true);
      showAlert('!');
    } else if (a.phase === 'aware') {
      a.phase = 'lost';
      a.left = I.lostSeconds;
      current.model.aware(false);
      showAlert('?');
    } else {
      a.phase = 'idle';
      a.left = I.idleMin + Math.random() * (I.idleMax - I.idleMin);
      alert.hidden = true;
    }
  }
  function showAlert(ch) {
    alert.textContent = ch;
    alert.className = `ins-alert ${ch === '!' ? 'spot' : 'lost'}`;
    alert.hidden = false;
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    if (!current) return;
    if (!drag) {
      // Coasting after a drag; things without a creature's idle turn slowly on their own.
      spinVel *= Math.exp(-3 * dt);
      spin += (spinVel + (current.model.aware ? 0 : I.autoSpin)) * dt;
    }
    turntable.rotation.y = spin;
    current.model.update?.(dt);
    tickAware(current.awareState, dt);
    renderer.render(scene, camera);
  }

  // Drag to turn.
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, t: performance.now() };
    canvas.setPointerCapture(e.pointerId);
    spinVel = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    drag.x = e.clientX;
    const now = performance.now();
    const step = (dx / Math.max(80, canvas.clientWidth)) * Math.PI * 1.5;
    spin += step;
    spinVel = step / Math.max(0.008, (now - drag.t) / 1000);
    drag.t = now;
  });
  const endDrag = () => (drag = null);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // Click outside the panel, the Close button, or Esc: close.
  el.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.ins-panel')) close();
  });
  el.querySelector('.ins-close').addEventListener('click', () => close());
  el.querySelector('.ins-x').addEventListener('click', () => close());
  // In the shop: BUY (entry.onBuy), then it closes.
  el.querySelector('.ins-buy-btn').addEventListener('click', () => {
    const buy = current?.entry.onBuy;
    if (!buy) return;
    close();
    buy();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current) {
      e.stopPropagation();
      close();
    }
  }, true);

  function open(entry) {
    if (current) close();
    renderer ??= new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.querySelector('h2').textContent = entry.name;
    el.querySelector('p').textContent = entry.text;
    // From the shop's shelf: its price and BUY (greyed, with the reason, when you can't), and no Close (the × closes).
    const shop = entry.price != null;
    el.querySelector('.ins-buy').hidden = !shop;
    el.querySelector('.ins-close').hidden = shop;
    if (shop) {
      el.querySelector('.ins-price b').textContent = entry.price;
      el.querySelector('.ins-buy-btn').disabled = !!entry.why;
      el.querySelector('.ins-why').textContent = entry.why ?? '';
    }
    const model = entry.build();
    turntable.add(model.object);
    spin = I.startAngle;
    spinVel = 0;
    alert.hidden = true;
    current = { entry, model, awareState: model.aware ? { phase: 'idle', left: I.firstAware } : null };
    el.classList.add('on');
    hold(true);
    size();
    model.update?.(0);
    frame(model.object);
    last = 0;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function close() {
    if (!current) return;
    turntable.remove(current.model.object);
    current.model.dispose?.();
    disposeTree(current.model.object); // (its GPU memory too)
    current = null;
    cancelAnimationFrame(raf);
    el.classList.remove('on');
    alert.hidden = true;
    hold(false);
  }

  return {
    open,
    close,
    get isOpen() {
      return !!current;
    },
  };
}
