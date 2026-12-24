// Effects (design doc: "Visuals: warmth and mood", Effects). One particle
// system (soft round sprites: sparks and glints glow additively, dust and
// splinters don't), 3D wooden debris for broken barrels, and floor marks:
// an expanding shockwave ring and a lasting scorch where something blew up.
// All of it is cosmetic; the simulation never sees it.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { markGlow } from './bloom.js';
import { toonMaterial } from './materials.js';
import { disposeTree } from './dispose.js';

const E = CONFIG.effects;

function particleLayer(max, additive) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const alpha = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    // uGlow: the glowing layer shines past white, so its sparks and embers bloom (render.bloom.sparkGlow).
    uniforms: { uPx: { value: 100 }, uGlow: { value: additive ? CONFIG.render.bloom.sparkGlow : 1 } },
    vertexShader: `
attribute float size;
attribute float alpha;
attribute vec3 color;
varying vec3 vColor;
varying float vAlpha;
uniform float uPx;
void main() {
  vColor = color;
  vAlpha = alpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // A sprite is depth-tested at one depth for its whole square. Soft puffs
  // (dust, smoke) are tested at their far side instead, so a ball beside
  // one hides it rather than wearing it as a flat disc on its chin.
  mv.z -= ${additive ? '0.0' : '0.5'} * size;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, size * uPx);
}`,
    fragmentShader: `
varying vec3 vColor;
varying float vAlpha;
uniform float uGlow;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = vAlpha * (1.0 - smoothstep(${additive ? '0.05' : '0.3'}, 0.5, r));
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * uGlow, a);
${additive ? '' : '  #include <colorspace_fragment>\n' /* (dust came out too dark whenever the bloom was off) */}}`,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 8; // after the walls and chests
  const parts = Array.from({ length: max }, () => ({ life: 0 }));
  let next = 0;
  return {
    points,
    material,
    spawn(p) {
      const slot = parts[next];
      next = (next + 1) % max;
      Object.assign(slot, p, { age: 0 });
    },
    update(dt) {
      let n = 0;
      for (const p of parts) {
        if (p.life <= 0) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.life = 0;
          continue;
        }
        const drag = Math.exp(-(p.drag ?? 2) * dt);
        p.vx *= drag;
        p.vz *= drag;
        p.vy = p.vy * drag - (p.gravity ?? 0) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.02) {
          p.y = 0.02;
          p.vy = Math.abs(p.vy) * 0.3;
          p.vx *= 0.6;
          p.vz *= 0.6;
        }
        const u = p.age / p.life;
        pos[n * 3] = p.x;
        pos[n * 3 + 1] = p.y;
        pos[n * 3 + 2] = p.z;
        col[n * 3] = p.r;
        col[n * 3 + 1] = p.g;
        col[n * 3 + 2] = p.b;
        size[n] = p.size * (p.grow ? 1 + u * p.grow : 1 - u * 0.5);
        alpha[n] = p.alpha * (1 - u) * (1 - u);
        n++;
      }
      geo.setDrawRange(0, n);
      for (const a of ['position', 'color', 'size', 'alpha']) geo.attributes[a].needsUpdate = true;
    },
    clear() {
      for (const p of parts) p.life = 0;
    },
  };
}

/** A soft dark disc for scorch marks. */
function scorchTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(10,6,4,0.85)');
  grad.addColorStop(0.55, 'rgba(14,9,6,0.55)');
  grad.addColorStop(1, 'rgba(14,9,6,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // A few darker blotches so it isn't a perfect circle.
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 18 + Math.random() * 26;
    g.fillStyle = 'rgba(8,5,3,0.35)';
    g.beginPath();
    g.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 6 + Math.random() * 10, 0, Math.PI * 2);
    g.fill();
  }
  return new THREE.CanvasTexture(c);
}

/** A soft, irregular splat, white (tinted by the material) for blood dabs. */
function bloodTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  for (let i = 0; i < 6; i++) {
    const x = 32 + (Math.random() - 0.5) * 22;
    const y = 32 + (Math.random() - 0.5) * 22;
    const r = 8 + Math.random() * 12;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

export function createEffects(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const glow = particleLayer(E.maxParticles, true);
  markGlow(glow.points); // (sparks, embers and glints glow: the bloom)
  const soft = particleLayer(E.maxParticles, false);
  root.add(glow.points, soft.points);
  const tmp = new THREE.Color();

  // Impact flashes: camera-facing sprites with a soft white glow (sprites,
  // not points: big points are capped in size by many graphics drivers).
  const flashTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,250,230,0.85)');
    grad.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const flashes = Array.from({ length: 12 }, () => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: new THREE.Color().setScalar(CONFIG.render.bloom.sparkGlow), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    sp.visible = false;
    sp.renderOrder = 9;
    markGlow(sp);
    root.add(sp);
    return { sp, age: 0, size: 0 };
  });
  let nextFlash = 0;

  // Splats (design doc: Splats): paint-like splatters on the floor in the
  // ball's own colour, left by hits and kills, staying for the level. Four
  // shapes drawn white in one texture (2×2), tinted per splat.
  const splatTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    let seed = 17;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = '#fff';
    const blob = (x, y, r) => {
      g.beginPath();
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const rr = r * (0.8 + rnd() * 0.35);
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.fill();
    };
    for (let k = 0; k < 4; k++) {
      const cx = (k % 2) * 128 + 64;
      const cy = Math.floor(k / 2) * 128 + 64;
      const streak = k === 3; // the last one is a streak, for a kill's direction
      if (streak) {
        // Thrown along +x: a fat head tapering into a tail, with droplets ahead.
        g.beginPath();
        g.moveTo(cx - 50, cy);
        g.quadraticCurveTo(cx - 10, cy - 16, cx + 26, cy - 10);
        g.quadraticCurveTo(cx + 40, cy, cx + 26, cy + 10);
        g.quadraticCurveTo(cx - 10, cy + 16, cx - 50, cy);
        g.fill();
        for (let i = 0; i < 6; i++) blob(cx + 34 + i * 4 + rnd() * 4, cy + (rnd() - 0.5) * 16, 2 + rnd() * 3);
      } else {
        blob(cx, cy, 26 + k * 4);
        // Arms flung out, ending in droplets.
        const arms = 6 + k * 2;
        for (let i = 0; i < arms; i++) {
          const a = rnd() * Math.PI * 2;
          const len = 30 + rnd() * 26;
          g.beginPath();
          g.moveTo(cx + Math.cos(a + 0.18) * 20, cy + Math.sin(a + 0.18) * 20);
          g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
          g.lineTo(cx + Math.cos(a - 0.18) * 20, cy + Math.sin(a - 0.18) * 20);
          g.fill();
          blob(cx + Math.cos(a) * (len + 5), cy + Math.sin(a) * (len + 5), 2 + rnd() * 4);
        }
      }
    }
    // Mottle the paint so it reads as a stain the floor shows through.
    const img = g.getImageData(0, 0, 256, 256);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] *= 0.6 + 0.4 * rnd();
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const splatGeos = [0, 1, 2, 3].map((k) => {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const u0 = (k % 2) * 0.5;
    const v0 = 0.5 - Math.floor(k / 2) * 0.5; // canvas y runs down, uv v up
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
    return geo;
  });
  const splatMat = new THREE.MeshBasicMaterial({ map: splatTex, transparent: true, opacity: E.splatOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const splatSet = (order) =>
    splatGeos.map((geo) => {
      const m = new THREE.InstancedMesh(geo, splatMat, E.maxSplats);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(E.maxSplats * 3), 3);
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = order;
      root.add(m);
      return m;
    });
  const splatMeshes = splatSet(1); // on the floor
  const topMeshes = splatSet(6); // on wall tops: after the walls (drawn in the transparent pass), or they'd paint over them
  const splatNext = [0, 0, 0, 0];
  const topNext = [0, 0, 0, 0];
  // Wall splats: the same shapes stood up on a wall's face (after the walls,
  // which draw in the transparent pass).
  const wallSplats = splatGeos.slice(0, 3).map((geo) => {
    const g = geo.clone().rotateX(Math.PI / 2); // flat on the floor -> upright, facing +z
    const m = new THREE.InstancedMesh(g, splatMat, E.maxSplats);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(E.maxSplats * 3), 3);
    m.count = 0;
    m.frustumCulled = false;
    m.renderOrder = 6;
    root.add(m);
    return m;
  });
  const wallNext = [0, 0, 0];
  const splatM = new THREE.Matrix4();
  const splatQ = new THREE.Quaternion();
  const splatP = new THREE.Vector3();
  const splatS = new THREE.Vector3();
  const splatUp = new THREE.Vector3(0, 1, 0);
  /** A splat of shape `k` (3 is the streak) at (x, z), `size` tiles across, turned to `angle`. */
  function addSplat(k, x, z, size, angle, color, y = 0.006) {
    const onTop = y > 0.1;
    const m = (onTop ? topMeshes : splatMeshes)[k];
    const next = onTop ? topNext : splatNext;
    const i = next[k];
    next[k] = (i + 1) % E.maxSplats;
    m.count = Math.max(m.count, i + 1);
    splatP.set(x, y + 0.0004 * i / E.maxSplats, z); // a hair apart, so overlaps don't flicker
    splatQ.setFromAxisAngle(splatUp, angle);
    splatS.set(size * (k === 3 ? 2 : 1), 1, size);
    m.setMatrixAt(i, splatM.compose(splatP, splatQ, splatS));
    m.setColorAt(i, colorOf(color));
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
  }
  const bolts = []; // Wizard's Staff lightning: { line, age }
  const daggers = []; // Rogue's Dagger: { mesh, x, z, target, t, seconds }
  // A dagger: a steel blade along +z with a dark hilt.
  const daggerGeo = new THREE.ConeGeometry(0.05, 0.42, 6).rotateX(Math.PI / 2);
  const daggerMat = toonMaterial(0xd8dde6);

  // Debris: 3D pieces that fly, tumble, bounce and settle (or roll), then
  // shrink away: a barrel's (or a Training Dummy's) wooden staves, an Ice
  // ball's faceted shards, a Golem's tiny rocks, a Sticky Icky's goop
  // drops (each leaving a stain where it lands). One instanced mesh per shape.
  const pieceMesh = (geo, mat) => {
    const m = new THREE.InstancedMesh(geo, mat, E.maxDebris);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.frustumCulled = false;
    root.add(m);
    return m;
  };
  const shapes = {
    stave: pieceMesh(new THREE.BoxGeometry(0.2, 0.035, 0.07), toonMaterial(0xffffff)),
    shard: pieceMesh(new THREE.OctahedronGeometry(0.11).scale(0.75, 1.6, 0.5), toonMaterial(0xffffff, { flatShading: true })),
    rock: pieceMesh(new THREE.IcosahedronGeometry(0.12, 0), toonMaterial(0xffffff, { flatShading: true })),
    drop: pieceMesh(new THREE.SphereGeometry(0.05, 10, 8), toonMaterial(0xffffff)),
  };
  const REST = { stave: 0.02, shard: 0.05, rock: 0.11, drop: 0.03 }; // each shape's height resting on the floor
  const debris = [];
  /** Add a piece: { shape, x, y, z, vx, vy, vz, rx, ry, rz, wx, wz, life, color, size?, bounce?, roll?, shrink?, onLand? }. */
  function addPiece(d) {
    if (debris.length >= E.maxDebris * 3) debris.shift();
    debris.push({ age: 0, size: 1, bounce: 0.35, ...d });
  }
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e3 = new THREE.Euler();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();

  // Floor marks.
  const markGroup = new THREE.Group();
  root.add(markGroup);
  const scorchTex = scorchTexture();
  const scorchGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
  const rings = [];
  const scorches = [];
  // Blood dabs (a ring buffer of floor decals, each with its own fade).
  const bloodTex = bloodTexture();
  const bloodPool = Array.from({ length: E.maxBlood }, () => {
    const m = new THREE.Mesh(scorchGeo, new THREE.MeshBasicMaterial({ map: bloodTex, color: E.bloodColor, transparent: true, depthWrite: false, opacity: 0 }));
    m.visible = false;
    m.renderOrder = 1;
    markGroup.add(m);
    m.userData.t = 0;
    return m;
  });
  let bloodNext = 0;

  const rand = (a, b) => a + Math.random() * (b - a);
  const colorOf = (hex) => tmp.set(hex);
  const unit = (x, z) => {
    const l = Math.hypot(x, z);
    return l > 1e-6 ? [x / l, z / l] : [0, 1];
  };
  /** The share of a blow ({ dirX, dirZ, speed }) that debris carries on with, as (vx, vz). */
  const blowCarry = (blow, share) => {
    if (!blow) return [0, 0];
    const [ux, uz] = unit(blow.dirX, blow.dirZ);
    return [ux * blow.speed * share, uz * blow.speed * share];
  };
  /** A piece's first touch of the floor leaves an icy stain (melt), `k` of the drop stain's size. */
  const icyStain = (onFloor, k) => (p) => {
    if (onFloor(p.x, p.z)) addSplat(Math.floor(Math.random() * 3), p.x, p.z, E.deaths.dropStain * k * p.size, Math.random() * Math.PI * 2, E.iceStain);
  };

  function burst(layer, x, y, z, n, { color, speed = [1, 3], up = [0.5, 2], life = [0.3, 0.6], size = [0.06, 0.12], gravity = 6, drag = 2, alpha = 1, grow = 0, spread = 0 }) {
    const c = colorOf(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(...speed);
      layer.spawn({
        x: x + Math.cos(a) * spread,
        y,
        z: z + Math.sin(a) * spread,
        vx: Math.cos(a) * s,
        vy: rand(...up),
        vz: Math.sin(a) * s,
        life: rand(...life),
        size: rand(...size),
        r: c.r,
        g: c.g,
        b: c.b,
        gravity,
        drag,
        alpha,
        grow,
      });
    }
  }

  function fan(layer, x, y, z, nx, nz, n, opts) {
    // Like burst, but thrown out mostly along (nx, nz).
    const c = colorOf(opts.color);
    const base = Math.atan2(nz, nx);
    for (let i = 0; i < n; i++) {
      const a = base + rand(-1, 1) * (opts.cone ?? 0.9);
      const s = rand(...(opts.speed ?? [1.5, 4]));
      layer.spawn({
        x,
        y,
        z,
        vx: Math.cos(a) * s,
        vy: rand(...(opts.up ?? [0.3, 1.6])),
        vz: Math.sin(a) * s,
        life: rand(...(opts.life ?? [0.2, 0.45])),
        size: rand(...(opts.size ?? [0.04, 0.08])),
        r: c.r,
        g: c.g,
        b: c.b,
        gravity: opts.gravity ?? 8,
        drag: opts.drag ?? 3,
        alpha: opts.alpha ?? 1,
        grow: 0,
      });
    }
  }

  /** A quick white flash at a point of impact, `k` (0 to 1) of its full size. */
  function flash(x, y, z, k) {
    if (k <= 0.05) return;
    const f = flashes[nextFlash];
    nextFlash = (nextFlash + 1) % flashes.length;
    f.sp.position.set(x, y, z);
    f.age = 0;
    f.size = E.impactFlash * k;
    f.sp.visible = true;
  }

  return {
    /**
     * A ball hit a wall at (x, z), bouncing off along (nx, nz): a puff of dust, sparks and a flash.
     * Off a wall of earth (`dirt`, the theme's: { dust, crumbs, clods } colours) there are no sparks and no flash, only
     * dirt: dust, crumbs, and on harder hits a few small clods that tumble to the floor. */
    wallHit(x, z, nx, nz, speed, dirt = null) {
      if (speed < E.minHitSpeed) return;
      const k = Math.min(1, speed / CONFIG.aim.maxLaunchSpeed);
      const S = E.hitSize;
      if (dirt) {
        const D = E.dirt;
        const any = (list) => list[Math.floor(Math.random() * list.length)];
        for (let i = 0; i < 3; i++) fan(soft, x, 0.28, z, nx, nz, Math.round(D.dust[0] + D.dust[1] * k), { color: any(dirt.dust), speed: [0.3, 1.4 + 1.6 * k], up: [0.2, 1], life: [0.45, 0.95], size: [0.09 * S, 0.2 * S], gravity: 0.6, drag: 3.6, alpha: 0.55, cone: 1.3 });
        for (let i = 0; i < 3; i++) fan(soft, x, 0.2, z, nx, nz, Math.round(D.crumbs[0] + D.crumbs[1] * k), { color: any(dirt.crumbs), speed: [0.8, 2.4 + 2.6 * k], up: [0.8, 2.6], life: [0.3, 0.6], size: [0.013 * S, 0.028 * S], gravity: 9, drag: 1.2, cone: 1.1 });
        const base = Math.atan2(nz, nx);
        for (let i = 0; i < Math.round(D.clods * k); i++) {
          const a = base + rand(-1, 1);
          const v = rand(0.5, 1.4 + 1.5 * k);
          addPiece({ shape: 'rock', x: x + nx * 0.06, y: rand(0.15, 0.4), z: z + nz * 0.06, vx: Math.cos(a) * v, vy: rand(0.8, 2.2), vz: Math.sin(a) * v, rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6), wx: rand(-12, 12), wz: rand(-12, 12), life: rand(0.8, 1.5), size: rand(...D.clodSize), bounce: 0.2, color: new THREE.Color(any(dirt.clods)) });
        }
        return;
      }
      flash(x, 0.15, z, k * 0.7);
      fan(soft, x, 0.08, z, nx, nz, Math.round((3 + 7 * k) * E.hitCount), {
        color: E.dustColor,
        speed: [0.4, 1.6 + 1.5 * k],
        up: [0.1, 0.8],
        life: [0.4, 0.8],
        size: [0.1 * S, 0.2 * S],
        gravity: 0.5,
        drag: 4,
        alpha: 0.6,
        cone: 1.3,
      });
      if (k > 0.2) fan(glow, x, 0.15, z, nx, nz, Math.round((2 + 6 * k) * E.hitCount), { color: E.sparkColor, speed: [2, 5 + 2 * k], life: [0.15, 0.35], size: [0.03 * S, 0.05 * S] });
    },
    /** Two balls met at (x, z) with normal (nx, nz): sparks, tinted by `color` when it's a hit. */
    ballHit(x, z, nx, nz, speed, color = null) {
      if (speed < E.minHitSpeed) return;
      const k = Math.min(1, speed / CONFIG.aim.maxLaunchSpeed);
      const S = E.hitSize;
      const n = Math.round((4 + 10 * k) * E.hitCount);
      flash(x, 0.3, z, color != null ? Math.max(0.6, k) : k);
      // Out to both sides of the contact, across the line of impact.
      fan(glow, x, 0.3, z, -nz, nx, n / 2, { color: E.sparkColor, speed: [2, 5 + 4 * k], life: [0.18, 0.4], size: [0.03 * S, 0.06 * S], cone: 0.7 });
      fan(glow, x, 0.3, z, nz, -nx, n / 2, { color: E.sparkColor, speed: [2, 5 + 4 * k], life: [0.18, 0.4], size: [0.03 * S, 0.06 * S], cone: 0.7 });
      if (color != null) burst(glow, x, 0.3, z, Math.round((4 + 6 * k) * E.hitCount), { color, speed: [0.8, 3], up: [0.4, 1.8], life: [0.3, 0.6], size: [0.06 * S, 0.11 * S], gravity: 3, alpha: 0.95 });
    },
    /**
     * A splat on the floor: a ball of `color` was hit at (x, z), knocked
     * along (dx, dz). `big` for a kill: a large splat and a streak flung the
     * way it was going. `onFloor(x, z)` says whether there's floor there
     * (no splats over pits, lava or walls).
     */
    splat(x, z, dx, dz, color, big, onFloor = () => true, wallHit = null) {
      // Spattered onto a wall it was knocked toward, if one is close.
      const w = wallHit?.(x, z, dx, dz);
      if (w) {
        const k = Math.floor(Math.random() * 3);
        const m = wallSplats[k];
        const i = wallNext[k];
        wallNext[k] = (i + 1) % E.maxSplats;
        m.count = Math.max(m.count, i + 1);
        const size = Math.min(E.splatWallMax, (big ? E.splatKillSize : E.splatHitSize) * (1 - 0.4 * w.dist / E.splatWallReach));
        splatP.set(w.x + w.nx * 0.012, Math.min(CONFIG.render.wallHeight - size / 2, 0.08 + size / 2), w.z + w.nz * 0.012);
        splatQ.setFromAxisAngle(splatUp, Math.atan2(w.nx, w.nz));
        splatS.set(size, size, 1);
        m.setMatrixAt(i, splatM.compose(splatP, splatQ, splatS));
        m.setColorAt(i, colorOf(color));
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor.needsUpdate = true;
        // ...spilling over its top edge, which is most of a wall the camera sees.
        const top = size * 0.8;
        addSplat(Math.floor(Math.random() * 3), w.x - w.nx * top * 0.3, w.z - w.nz * top * 0.3, top, Math.random() * Math.PI * 2, color, CONFIG.render.wallHeight + 0.004);
      }
      if (!onFloor(x, z)) return;
      const len = Math.hypot(dx, dz);
      const a = len > 1e-6 ? Math.atan2(-dz, dx) : Math.random() * Math.PI * 2;
      const size = big ? E.splatKillSize : E.splatHitSize;
      addSplat(Math.floor(Math.random() * 3), x, z, size * (0.85 + Math.random() * 0.3), Math.random() * Math.PI * 2, color);
      if (big && len > 1e-6) {
        const ux = dx / len;
        const uz = dz / len;
        const sx = x + ux * size * 0.9;
        const sz = z + uz * size * 0.9;
        if (onFloor(sx, sz)) addSplat(3, sx, sz, size * 0.7, a, color);
      }
    },
    /** An enemy died at (x, z): a burst in its colour and a ring of sparkles. */
    kill(x, z, color) {
      burst(glow, x, 0.3, z, 22, { color, speed: [1.2, 3.5], up: [0.6, 2.4], life: [0.35, 0.75], size: [0.07, 0.14], gravity: 5, alpha: 0.95 });
      burst(glow, x, 0.3, z, 12, { color: E.sparkColor, speed: [2, 4.5], up: [0.5, 2], life: [0.2, 0.45], size: [0.03, 0.06] });
      burst(soft, x, 0.1, z, 6, { color: E.dustColor, speed: [0.3, 0.9], up: [0.1, 0.4], life: [0.5, 0.9], size: [0.15, 0.25], gravity: 0.3, drag: 3, alpha: 0.35, grow: 1 });
    },
    /** A barrel broke at (x, z): staves fly out and a puff of dust and splinters. */
    barrelBreak(x, z, color) {
      const c = colorOf(color);
      for (let i = 0; i < E.stavesPerBarrel; i++) {
        const a = (i / E.stavesPerBarrel) * Math.PI * 2 + rand(-0.3, 0.3);
        const s = rand(1.2, 2.6);
        addPiece({ shape: 'stave', x: x + Math.cos(a) * 0.15, y: rand(0.15, 0.45), z: z + Math.sin(a) * 0.15, vx: Math.cos(a) * s, vy: rand(1.5, 3), vz: Math.sin(a) * s, rx: rand(0, 6), ry: a, rz: rand(0, 6), wx: rand(-12, 12), wz: rand(-12, 12), life: rand(1.6, 2.4), color: c.clone().multiplyScalar(rand(0.75, 1.1)) });
      }
      burst(soft, x, 0.2, z, 10, { color: E.dustColor, speed: [0.4, 1.4], up: [0.2, 0.8], life: [0.5, 0.9], size: [0.14, 0.26], gravity: 0.5, drag: 3, alpha: 0.4, grow: 1 });
      burst(soft, x, 0.3, z, 10, { color, speed: [1, 3], up: [1, 2.5], life: [0.4, 0.7], size: [0.04, 0.07], gravity: 9 });
    },
    /** An Ice ball shattered at (x, z): faceted shards fly, tumble, skid and shrink away, with glints. */
    shatter(x, z, color, blow = null, onFloor = () => true) {
      const D = E.deaths;
      const c = colorOf(color).clone();
      const white = new THREE.Color(0xffffff);
      const [bx, bz] = blowCarry(blow, 0.45);
      for (let i = 0; i < D.shards; i++) {
        const a = (i / D.shards) * Math.PI * 2 + rand(-0.4, 0.4);
        const s = rand(1.4, 3.4);
        addPiece({ shape: 'shard', x: x + Math.cos(a) * 0.12, y: rand(0.15, 0.5), z: z + Math.sin(a) * 0.12, vx: Math.cos(a) * s + bx * rand(0.6, 1.2), vy: rand(1.5, 3.4), vz: Math.sin(a) * s + bz * rand(0.6, 1.2), rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6), wx: rand(-16, 16), wz: rand(-16, 16), life: rand(0.9, 1.5), size: rand(0.8, 1.5), bounce: 0.25, roll: 'skid', color: c.clone().lerp(white, rand(0.1, 0.6)), onTouch: icyStain(onFloor, 1) });
      }
      burst(glow, x, 0.3, z, 14, { color: 0xffffff, speed: [1.5, 4], up: [0.6, 2.2], life: [0.2, 0.45], size: [0.03, 0.06] });
      burst(soft, x, 0.2, z, 8, { color: 0xdff4ff, speed: [0.3, 1.2], up: [0.2, 0.7], life: [0.4, 0.8], size: [0.12, 0.22], gravity: 0.4, drag: 3, alpha: 0.35, grow: 1 });
    },
    /** A Golem crumbled at (x, z): a puff of tiny rocks (`colors`) that bounce and roll, shrinking as they go. */
    rubble(x, z, colors, blow = null) {
      const D = E.deaths;
      const [bx, bz] = blowCarry(blow, 0.4); // they take on the hitter's momentum
      for (let i = 0; i < D.rocks; i++) {
        const a = (i / D.rocks) * Math.PI * 2 + rand(-0.3, 0.3);
        const s = rand(1, 2.6);
        addPiece({ shape: 'rock', x: x + Math.cos(a) * 0.1, y: rand(0.2, 0.45), z: z + Math.sin(a) * 0.1, vx: Math.cos(a) * s + bx * rand(0.6, 1.2), vy: rand(1.6, 3.2), vz: Math.sin(a) * s + bz * rand(0.6, 1.2), rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6), wx: rand(-8, 8), wz: rand(-8, 8), life: rand(1.3, 1.9), size: rand(0.85, 1.5), bounce: 0.45, roll: 'roll', shrink: 'along', color: colorOf(colors[i % colors.length]).clone().multiplyScalar(rand(0.85, 1.1)) });
      }
      burst(soft, x, 0.15, z, 12, { color: E.dustColor, speed: [0.4, 1.4], up: [0.2, 0.8], life: [0.5, 1], size: [0.15, 0.28], gravity: 0.4, drag: 3, alpha: 0.45, grow: 1.2 });
    },
    /** A Sticky Icky burst at (x, z): goop drops fly out, each leaving a stain where it lands (if `onFloor` there). */
    goop(x, z, color, onFloor = () => true) {
      const D = E.deaths;
      const c = colorOf(color).clone();
      for (let i = 0; i < D.drops; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = rand(0.8, 3);
        addPiece({ shape: 'drop', x, y: rand(0.2, 0.45), z, vx: Math.cos(a) * s, vy: rand(1.2, 3), vz: Math.sin(a) * s, rx: 0, ry: 0, rz: 0, wx: 0, wz: 0, life: 3, size: rand(0.6, 1.5), color: c.clone().multiplyScalar(rand(0.85, 1.1)),
          onLand: (p) => {
            if (onFloor(p.x, p.z)) addSplat(Math.floor(Math.random() * 3), p.x, p.z, D.dropStain * p.size, Math.random() * Math.PI * 2, color);
          } });
      }
      burst(soft, x, 0.25, z, 10, { color, speed: [0.8, 2.4], up: [0.6, 1.8], life: [0.3, 0.6], size: [0.05, 0.09], gravity: 8 });
    },
    /**
     * Blood or goop thrown by a hit, driven by it: drops leave the far side
     * of the struck ball (x, z, `radius`) along the hitter's direction (dirX,
     * dirZ) at a share of the impact `speed`, fanned a little, and each leaves
     * a stain where it lands (if `onFloor` there). Harder hits throw more
     * drops, and further (`n`, the count, is the caller's to scale).
     */
    spray(x, z, { dirX, dirZ, speed, n, color, radius = 0.3, onFloor = () => true, stain = 1 }) {
      const D = E.deaths;
      const len = Math.hypot(dirX, dirZ);
      const ux = len > 1e-6 ? dirX / len : 0;
      const uz = len > 1e-6 ? dirZ / len : 1;
      const c = colorOf(color).clone();
      const base = Math.atan2(uz, ux);
      const S = E.spray;
      for (let i = 0; i < n; i++) {
        const a = base + rand(-S.cone, S.cone) * (Math.random() < 0.8 ? 1 : 1.8);
        const v = speed * rand(S.carry[0], S.carry[1]) + rand(0.2, 0.6);
        const ox = Math.cos(a);
        const oz = Math.sin(a);
        addPiece({ shape: 'drop', x: x + ox * radius * 0.8, y: rand(0.15, 0.4), z: z + oz * radius * 0.8, vx: ox * v, vy: rand(S.up[0], S.up[1]), vz: oz * v, rx: 0, ry: 0, rz: 0, wx: 0, wz: 0, life: 3, size: rand(0.5, 1.3), color: c.clone().multiplyScalar(rand(0.85, 1.1)),
          onLand: (p) => {
            if (onFloor(p.x, p.z)) addSplat(Math.floor(Math.random() * 3), p.x, p.z, D.dropStain * p.size * stain, Math.random() * Math.PI * 2, color);
          } });
      }
    },
    /** An Ice ball hit at (x, z): a few faceted chips flung along the blow, each leaving an icy stain where it lands. */
    chips(x, z, { dirX, dirZ, speed, n, color, radius = 0.3, onFloor = () => true }) {
      const [ux, uz] = unit(dirX, dirZ);
      const base = Math.atan2(uz, ux);
      const c = colorOf(color).clone();
      const white = new THREE.Color(0xffffff);
      for (let i = 0; i < n; i++) {
        const a = base + rand(-0.6, 0.6);
        const v = speed * rand(0.25, 0.65) + rand(0.3, 0.8);
        addPiece({ shape: 'shard', x: x + Math.cos(a) * radius * 0.8, y: rand(0.2, 0.45), z: z + Math.sin(a) * radius * 0.8, vx: Math.cos(a) * v, vy: rand(1, 2.4), vz: Math.sin(a) * v, rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6), wx: rand(-14, 14), wz: rand(-14, 14), life: rand(0.8, 1.3), size: rand(0.45, 0.85), bounce: 0.25, roll: 'skid', color: c.clone().lerp(white, rand(0.2, 0.6)), onTouch: icyStain(onFloor, 0.7) });
      }
      burst(glow, x, 0.3, z, 6, { color: 0xffffff, speed: [1, 3], up: [0.4, 1.6], life: [0.15, 0.35], size: [0.025, 0.05] });
    },
    /**
     * A Ghost hit at (x, z): little clouds (each a cluster of soft circles)
     * puffed out along the blow, drifting on with its momentum while they
     * float up, swell and fade.
     */
    clouds(x, z, { dirX, dirZ, speed, n, big = false }) {
      const G = E.ghostPuff;
      const [ux, uz] = unit(dirX, dirZ);
      const base = Math.atan2(uz, ux);
      const c = colorOf(G.color).clone();
      for (let i = 0; i < n; i++) {
        const a = big ? (i / n) * Math.PI * 2 + rand(-0.3, 0.3) : base + rand(-0.8, 0.8);
        const v = big ? rand(0.6, 1.6) + speed * 0.2 * Math.max(0, Math.cos(a - base)) : speed * rand(0.15, 0.4) + rand(0.2, 0.5);
        const vx = Math.cos(a) * v;
        const vz = Math.sin(a) * v;
        const vy = rand(G.rise[0], G.rise[1]);
        const life = rand(G.life[0], G.life[1]) * (big ? 1.4 : 1);
        const cx = x + Math.cos(a) * 0.2;
        const cz = z + Math.sin(a) * 0.2;
        // One cloud: a few circles bunched together, moving as one.
        for (let k = 0; k < G.circles; k++) {
          soft.spawn({ x: cx + rand(-1, 1) * G.bunch, y: 0.35 + rand(-0.5, 1) * G.bunch, z: cz + rand(-1, 1) * G.bunch, vx, vy, vz, life, size: rand(G.size[0], G.size[1]) * (big ? 1.6 : 1), r: c.r, g: c.g, b: c.b, gravity: -G.lift, drag: G.drag, alpha: G.alpha, grow: G.grow });
        }
      }
    },
    /** A ball went in or out of a portal at (x, z): a quick swirl of glowing sparks in its colour. */
    portalPuff(x, z, color) {
      const c = colorOf(color);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = 0.3;
        glow.spawn({ x: x + Math.cos(a) * r, y: 0.08, z: z + Math.sin(a) * r, vx: -Math.sin(a) * 2.2 - Math.cos(a) * 0.6, vy: rand(0.8, 1.8), vz: Math.cos(a) * 2.2 - Math.sin(a) * 0.6, life: rand(0.3, 0.55), size: rand(0.04, 0.08), r: c.r, g: c.g, b: c.b, gravity: 2, drag: 3, alpha: 0.95, grow: 0 });
      }
    },
    /** A Gold ball vanished at (x, z): a puff of glittering gold dust. */
    goldDust(x, z) {
      const D = E.deaths;
      burst(glow, x, 0.3, z, D.goldDust, { color: 0xffd34a, speed: [0.4, 2.2], up: [0.4, 1.6], life: [0.6, 1.3], size: [0.025, 0.06], gravity: -0.4, drag: 2.2, alpha: 0.95 });
      burst(glow, x, 0.3, z, 12, { color: 0xfff3b0, speed: [1, 3], up: [0.5, 2], life: [0.2, 0.5], size: [0.03, 0.05] });
      burst(soft, x, 0.2, z, 10, { color: 0xe8b84a, speed: [0.3, 1], up: [0.2, 0.6], life: [0.6, 1.1], size: [0.15, 0.3], gravity: -0.2, drag: 3, alpha: 0.4, grow: 1.4 });
    },
    /** A Rubber's last breath at (x, z): a soft puff of air as it deflates. */
    deflate(x, z) {
      burst(soft, x, 0.2, z, 10, { color: 0xffffff, speed: [0.5, 1.6], up: [0.1, 0.6], life: [0.4, 0.9], size: [0.12, 0.22], gravity: 0, drag: 3, alpha: 0.25, grow: 1.5, spread: 0.2 });
    },
    /** Something blew up at (x, z): sparks, embers, smoke, a shockwave ring and a scorch mark. */
    explosion(x, z, size = 1) {
      burst(glow, x, 0.35, z, Math.round(30 * size), { color: E.fireColor, speed: [2, 6 * size], up: [0.5, 3], life: [0.25, 0.6], size: [0.05, 0.1], gravity: 4 });
      burst(glow, x, 0.35, z, Math.round(14 * size), { color: E.emberColor, speed: [1, 3.5 * size], up: [2, 4.5], life: [0.6, 1.2], size: [0.03, 0.06], gravity: 5, drag: 1 });
      burst(soft, x, 0.3, z, Math.round(10 * size), { color: E.smokeColor, speed: [0.3, 1.2], up: [0.4, 1.2], life: [0.8, 1.4], size: [0.3, 0.5], gravity: -0.4, drag: 2, alpha: 0.45, grow: 1.5, spread: 0.3 });
      const ring = markGlow(new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(E.fireColor).multiplyScalar(CONFIG.render.bloom.sparkGlow), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })));
      ring.position.set(x, 0.03, z);
      ring.renderOrder = 7;
      markGroup.add(ring);
      rings.push({ mesh: ring, t: 0, size });
      const scorch = new THREE.Mesh(scorchGeo, new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, opacity: 0 }));
      scorch.position.set(x, 0.006, z);
      scorch.rotation.y = Math.random() * Math.PI * 2;
      scorch.scale.setScalar(E.scorchSize * size);
      scorch.renderOrder = 1;
      markGroup.add(scorch);
      scorches.push({ mesh: scorch, t: 0 });
    },
    /**
     * Your knockout at (x, z), flung along (nx, nz): a big spray of the
     * ball's metal skin, flakes of silver bursting off (mostly along its way),
     * with a few bright glints among them.
     */
    shed(x, z, nx, nz) {
      fan(soft, x, 0.3, z, nx, nz, E.shedFlakes, { color: E.metalColor, speed: [1.5, 7.5], up: [1, 4.5], life: [0.7, 1.5], size: [0.07, 0.16], gravity: 9, drag: 1.5, cone: 1.6 });
      burst(soft, x, 0.3, z, Math.round(E.shedFlakes / 2), { color: E.metalDarkColor, speed: [1, 5], up: [1, 4], life: [0.7, 1.4], size: [0.05, 0.12], gravity: 9, drag: 1.5 });
      burst(glow, x, 0.35, z, Math.round(E.shedFlakes / 3), { color: 0xffffff, speed: [2, 6], up: [1, 3], life: [0.2, 0.5], size: [0.03, 0.06], gravity: 6 });
    },
    /**
     * Your skull rolling: a dab of the shed metal skin on the floor at (x, z), `size`
     * across, that soaks in and fades over effects.bloodSeconds.
     */
    blood(x, z, size) {
      const m = bloodPool[bloodNext];
      bloodNext = (bloodNext + 1) % bloodPool.length;
      m.position.set(x, 0.005 + bloodNext * 1e-6, z);
      m.rotation.y = Math.random() * Math.PI * 2;
      m.scale.set(size * (0.7 + Math.random() * 0.6), 1, size);
      m.material.opacity = E.bloodOpacity;
      m.visible = true;
      m.userData.t = 0;
    },
    /** A coin was picked up at (x, z): a small golden glint. */
    glint(x, z) {
      burst(glow, x, 0.3, z, 6, { color: E.glintColor, speed: [0.5, 1.6], up: [0.8, 2], life: [0.2, 0.4], size: [0.04, 0.08], gravity: 3 });
    },
    /** The Wizard's Staff: a crackle of lightning from (ax, az) to (bx, bz). */
    bolt(ax, az, bx, bz) {
      const pts = [];
      const n = 7;
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const j = i === 0 || i === n ? 0 : rand(-0.18, 0.18);
        pts.push(new THREE.Vector3(ax + dx * t - (dz / len) * j, 0.35 + rand(-0.05, 0.08), az + dz * t + (dx / len) * j));
      }
      // A tube (lines are always 1px in WebGL): a bright core in a wider glow.
      const path = new THREE.CurvePath();
      for (let i = 0; i < n; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
      const line = new THREE.Group();
      for (const [radius, opacity] of [[E.boltWidth / 2, 1], [E.boltWidth * 1.4, 0.35]]) {
        const mesh = new THREE.Mesh(
          new THREE.TubeGeometry(path, n * 2, radius, 6, false),
          new THREE.MeshBasicMaterial({ color: E.boltColor, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
        );
        mesh.userData.opacity = opacity;
        mesh.renderOrder = 8;
        line.add(mesh);
      }
      root.add(line);
      bolts.push({ line, age: 0 });
      for (const p of pts) burst(glow, p.x, p.y, p.z, 2, { color: E.boltColor, speed: [0.1, 0.6], up: [0, 0.3], life: [0.15, 0.3], size: [0.06, 0.1] });
    },
    /** The Rogue's Dagger: a dagger flying from (x, z) to `target` (a ball, followed as it moves) over `seconds`. */
    dagger(x, z, target, seconds) {
      const mesh = new THREE.Mesh(daggerGeo, daggerMat);
      mesh.position.set(x, 0.4, z);
      root.add(mesh);
      daggers.push({ mesh, x, z, target, t: 0, seconds });
    },
    /** Remove everything (a new level). */
    clear() {
      for (const b of bolts) {
        root.remove(b.line);
        disposeTree(b.line);
      }
      bolts.length = 0;
      for (const d of daggers) root.remove(d.mesh);
      daggers.length = 0;
      for (const f of flashes) f.sp.visible = false;
      for (const m of [...splatMeshes, ...topMeshes]) m.count = 0;
      topNext.fill(0);
      for (const m of wallSplats) m.count = 0;
      wallNext.fill(0);
      splatNext.fill(0);
      glow.clear();
      soft.clear();
      debris.length = 0;
      for (const r of rings) markGroup.remove(r.mesh);
      for (const s of scorches) markGroup.remove(s.mesh);
      rings.length = 0;
      scorches.length = 0;
      for (const m of bloodPool) m.visible = false;
    },
    /** Advance everything; `pxPerUnit` is screen pixels per world unit (for particle sizes). */
    update(dt, pxPerUnit) {
      glow.material.uniforms.uPx.value = pxPerUnit * E.particleScale;
      soft.material.uniforms.uPx.value = pxPerUnit * E.particleScale;
      glow.update(dt);
      soft.update(dt);
      for (const f of flashes) {
        if (!f.sp.visible) continue;
        f.age += dt;
        const u = f.age / E.impactFlashSeconds;
        if (u >= 1) {
          f.sp.visible = false;
          continue;
        }
        f.sp.scale.setScalar(f.size * (0.6 + 0.6 * Math.sqrt(u))); // pops out...
        f.sp.material.opacity = (1 - u) ** 1.5; // ...and fades
      }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.age += dt;
        const fade = Math.max(0, 1 - b.age / E.boltSeconds);
        for (const m of b.line.children) m.material.opacity = m.userData.opacity * fade;
        if (b.age >= E.boltSeconds) {
          root.remove(b.line);
          for (const m of b.line.children) {
            m.geometry.dispose();
            m.material.dispose();
          }
          bolts.splice(i, 1);
        }
      }
      for (let i = daggers.length - 1; i >= 0; i--) {
        const d = daggers[i];
        d.t += dt;
        const k = Math.min(1, d.t / d.seconds);
        const x = d.x + (d.target.x - d.x) * k;
        const z = d.z + (d.target.z - d.z) * k;
        d.mesh.position.set(x, 0.4 + Math.sin(k * Math.PI) * 0.25, z);
        d.mesh.rotation.set(0, Math.atan2(d.target.x - d.x, d.target.z - d.z), 0);
        if (k >= 1) {
          root.remove(d.mesh);
          daggers.splice(i, 1);
        }
      }

      for (let i = debris.length - 1; i >= 0; i--) {
        const d = debris[i];
        d.age += dt;
        if (d.age >= d.life) {
          debris.splice(i, 1);
          continue;
        }
        const floorY = REST[d.shape] * d.size; // where it sits on the floor
        if (d.y > floorY || Math.abs(d.vy) > 0.05) {
          d.vy -= 12 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
          d.rx += d.wx * dt;
          d.rz += d.wz * dt;
          if (d.y < floorY) {
            d.y = floorY;
            if (d.onTouch && !d.touched) {
              d.touched = true;
              d.onTouch(d);
            }
            if (d.onLand) {
              // A goop drop: it lands, leaves its stain and is gone.
              d.onLand(d);
              debris.splice(i, 1);
              continue;
            }
            d.vy = Math.abs(d.vy) < 1 ? 0 : -d.vy * d.bounce;
            const keep = d.roll ? 0.8 : 0.5;
            d.vx *= keep;
            d.vz *= keep;
            d.wx *= 0.4;
            d.wz *= 0.4;
            // Settle flat (staves), or keep going on the floor (shards skid, rocks roll).
            if (d.vy === 0 && !d.roll) d.rx = d.rz = 0;
          }
        } else if (d.roll) {
          // On the floor: sliding to a stop; a rock rolls as it goes.
          const f = Math.exp(-(d.roll === 'roll' ? 1.6 : 3.5) * dt);
          d.vx *= f;
          d.vz *= f;
          d.x += d.vx * dt;
          d.z += d.vz * dt;
          if (d.roll === 'roll') {
            const r = 0.12 * d.size;
            d.rx += (d.vz / r) * dt;
            d.rz -= (d.vx / r) * dt;
          }
        }
      }
      const counts = {};
      for (const k in shapes) counts[k] = 0;
      for (const d of debris) {
        const m = shapes[d.shape];
        const n = counts[d.shape];
        if (n >= E.maxDebris) continue;
        counts[d.shape]++;
        // Shrinking away: at the end of its life, or (a Golem's rocks) all along it.
        const left = d.life - d.age;
        const fade = d.shrink === 'along' ? Math.max(0, 1 - (d.age / d.life) ** 1.5) : Math.min(1, left / 0.4);
        q.setFromEuler(e3.set(d.rx, d.ry, d.rz));
        m4.compose(v3.set(d.x, d.y, d.z), q, s3.setScalar(fade * d.size));
        m.setMatrixAt(n, m4);
        m.setColorAt(n, d.color);
      }
      for (const k in shapes) {
        const m = shapes[k];
        m.count = counts[k];
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }

      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.t += dt;
        const u = r.t / E.ringSeconds;
        if (u >= 1) {
          markGroup.remove(r.mesh);
          r.mesh.material.dispose();
          rings.splice(i, 1);
          continue;
        }
        r.mesh.scale.setScalar(0.2 + E.ringRadius * r.size * (1 - (1 - u) ** 3));
        r.mesh.material.opacity = 0.8 * (1 - u);
      }
      for (const s of scorches) {
        s.t += dt;
        s.mesh.material.opacity = Math.min(1, s.t / 0.25);
      }
      for (const m of bloodPool) {
        if (!m.visible) continue;
        m.userData.t += dt;
        const u = m.userData.t / E.bloodSeconds;
        if (u >= 1) m.visible = false;
        else m.material.opacity = E.bloodOpacity * (u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4);
      }
    },
  };
}
