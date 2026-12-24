// Floor pickups: coins (strip coins, and the ones kills and barrels scatter),
// barrel loot, and keys. Small bobbing, turning toon primitives so they read
// as collectable. A scattered coin flies out in an arc and bounces once
// (item.fly, advanced by the game) before it settles.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { toonMaterial, outlineHullMaterial, onOccluder, strokeParts } from './materials.js';
import { disposeTree } from './dispose.js';
import { floorShadow } from './floorShadow.js';

const C = CONFIG.colors;

// X-ray: wherever a wall stands between the camera and a pickup, the hidden
// part still shows as a flat see-through silhouette in the item's colour.
// GreaterDepth draws it only where something nearer is already drawn, and the
// stencil mask limits that to walls and doors (not a ball standing on it), so
// the visible part of the item looks the same as before.
const xrayMaterials = new Map();
function xrayMaterial(color) {
  if (!xrayMaterials.has(color)) {
    xrayMaterials.set(
      color,
      onOccluder(
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: CONFIG.render.itemXrayOpacity,
          depthFunc: THREE.GreaterDepth,
          depthWrite: false,
        }),
      ),
    );
  }
  const m = xrayMaterials.get(color);
  m.userData.keep = true; // cached and shared: never disposed (dispose.js)
  return m;
}

// A fixed spin/bob offset per kind, so different kinds don't all move alike.
const KIND_PHASE = { coin: 0, potion: 1.1, superPotion: 2.3, shield: 3.4, sword: 4.2, key: 5.1, oneUp: 0.6 };

function outlined(geo, color, scale = 1.12) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(geo, outlineHullMaterial);
  hull.scale.setScalar(scale);
  const xray = new THREE.Mesh(geo, xrayMaterial(color));
  xray.renderOrder = 10; // after the walls, so their depth is already there
  xray.userData.xray = true; // (the inspector leaves it out: no walls there)
  g.add(hull, new THREE.Mesh(geo, toonMaterial(color)), xray);
  return g;
}

// What each kind's shadow is cast by: an oval this big (half-sizes, tiles),
// floating this high.
const K = CONFIG.loot.itemScale;
const SHADOWS = {
  coin: { hx: 0.1 * K, hz: 0.045 * K, y: 0.16 * K },
  potion: { hx: 0.1 * K, hz: 0.1 * K, y: 0.12 * K },
  superPotion: { hx: 0.13 * K, hz: 0.13 * K, y: 0.15 * K },
  shield: { hx: 0.14, hz: 0.06, y: 0.2 },
  sword: { hx: 0.07, hz: 0.27, y: 0.28 },
  key: { hx: 0.12, hz: 0.06, y: 0.3 },
  oneUp: { hx: 0.12, hz: 0.12, y: 0.14 },
};

/**
 * A sword on the floor leans over (loot.swordLean), handle raised off the
 * floor and point dropped, turning about its middle. Only there: held, in the
 * shop and in the inspector it keeps its own stance.
 */
function leanSword(g) {
  const pose = new THREE.Group();
  const body = new THREE.Group();
  body.add(...g.children.filter((c) => c !== g.userData.shadow));
  body.position.y = -0.28; // its middle, from pommel to point
  pose.add(body);
  pose.rotation.x = CONFIG.loot.swordLean;
  pose.position.y = 0.28;
  g.add(pose);
}

export function itemMesh(item) {
  const { kind } = item;
  const g = new THREE.Group();
  switch (kind) {
    case 'coin': {
      // A single coin, standing on edge and spinning, like a dot to eat.
      // Sized like a game piece next to the balls, not a prop (itemScale).
      const coin = outlined(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 16), C.coin, 1.15);
      coin.rotation.x = Math.PI / 2;
      coin.scale.setScalar(CONFIG.loot.itemScale);
      coin.position.y = 0.06 + 0.1 * CONFIG.loot.itemScale;
      g.add(coin);
      break;
    }
    case 'potion':
    case 'superPotion': {
      const r = kind === 'potion' ? 0.1 : 0.13;
      const color = kind === 'potion' ? C.potion : C.superPotion;
      const flask = outlined(new THREE.SphereGeometry(r, 16, 12), color);
      flask.position.y = r;
      const neck = outlined(new THREE.CylinderGeometry(0.035, 0.04, 0.08, 10), 0xe8e8ee);
      neck.position.y = r * 2 + 0.03;
      // A cork in the neck, standing a little proud of it.
      const cork = outlined(new THREE.CylinderGeometry(0.03, 0.026, 0.05, 10), C.cork, 1.2);
      cork.position.y = r * 2 + 0.085;
      const bottle = new THREE.Group();
      bottle.add(flask, neck, cork);
      bottle.scale.setScalar(CONFIG.loot.itemScale); // a game piece, like the coins
      g.add(bottle);
      break;
    }
    case 'shield': {
      // A heater shield, as its icon beside your ball: flat-topped, sides
      // curving to a point at the bottom, a raised steel rim, and a light
      // stripe down its middle; standing on its point, leaning back a little.
      const sh = new THREE.Shape();
      const W = 0.15;
      const top = 0.18;
      sh.moveTo(-W, top);
      sh.lineTo(W, top);
      sh.lineTo(W, 0.03);
      sh.quadraticCurveTo(W, -0.12, 0, -0.2);
      sh.quadraticCurveTo(-W, -0.12, -W, 0.03);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.014, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -0.0175);
      const body = outlined(geo, C.shieldItem, 1.08);
      const rimGeo = new THREE.ShapeGeometry(sh, 10);
      const rim = new THREE.Mesh(rimGeo, toonMaterial(C.shieldRim));
      rim.userData.noStroke = true;
      rim.scale.setScalar(1.08);
      rim.position.z = -0.033; // the steel edge showing round it, behind
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.01), toonMaterial(C.shieldStripe));
      stripe.userData.noStroke = true;
      stripe.position.set(0, -0.005, 0.034);
      const plate = new THREE.Group();
      plate.add(rim, body, stripe);
      plate.position.y = 0.22;
      plate.rotation.x = -0.2;
      g.add(plate);
      break;
    }
    case 'sword': {
      // Standing on its pommel: pommel, grip, guard, then the blade, so the
      // whole hilt shows above the floor.
      const pommel = outlined(new THREE.SphereGeometry(0.035, 10, 8), C.coin, 1.2);
      pommel.position.y = 0.04;
      const grip = outlined(new THREE.BoxGeometry(0.035, 0.12, 0.035), 0x6b4423, 1.2);
      grip.position.y = 0.13;
      const guard = outlined(new THREE.BoxGeometry(0.16, 0.035, 0.04), C.coin, 1.2);
      guard.position.y = 0.205;
      const blade = outlined(new THREE.BoxGeometry(0.05, 0.34, 0.02), C.sword, 1.2);
      blade.position.y = 0.39;
      g.add(pommel, grip, guard, blade);
      break;
    }
    case 'key': {
      // Standing key: a ring bow, a shaft and two teeth, in the key's colour.
      const color = C.keys[item.color];
      const bow = outlined(new THREE.TorusGeometry(0.09, 0.03, 8, 20), color);
      bow.position.y = 0.36;
      const shaft = outlined(new THREE.BoxGeometry(0.04, 0.24, 0.04), color);
      shaft.position.y = 0.16;
      g.add(bow, shaft);
      for (const y of [0.07, 0.12]) {
        const tooth = outlined(new THREE.BoxGeometry(0.08, 0.035, 0.04), color);
        tooth.position.set(0.05, y, 0);
        g.add(tooth);
      }
      g.userData.baseScale = 1.5; // keys matter more than coins: make them easy to spot (see update)
      g.scale.setScalar(1.5);
      break;
    }
    case 'oneUp': {
      const ball = outlined(new THREE.SphereGeometry(0.12, 16, 12), C.oneUpItem);
      ball.position.y = 0.12;
      g.add(ball);
      break;
    }
  }
  strokeParts(g);
  // Its shadow on the floor, which stays there as the item bobs (see update).
  if (SHADOWS[kind]) {
    const { hx, hz, y } = SHADOWS[kind];
    const grow = CONFIG.render.floorShadow.itemGrow;
    g.userData.shadow = floorShadow('oval', { hx: hx * grow, hz: hz * grow, y });
    g.add(g.userData.shadow);
  }
  return g;
}

/** Height of a flying coin: one arc out, then a small bounce. */
function flightHeight(fly) {
  const u = Math.min(1, fly.t / fly.dur);
  const main = CONFIG.loot.scatterBounceAt;
  if (u < main) {
    const s = u / main;
    return 0.04 + fly.height * 4 * s * (1 - s);
  }
  const s = (u - main) / (1 - main);
  return 0.04 + fly.height * CONFIG.loot.scatterBounceHeight * 4 * s * (1 - s);
}

export function createItemsView(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const views = new Map(); // item -> mesh group
  const sparks = []; // chest coins: show only, not pickups
  const white = new THREE.Color(0xffffff);
  const coinColor = new THREE.Color(C.coin);
  const hurtCoinColor = new THREE.Color(C.hurtCoin);
  let t = 0;

  /** One show-only coin on an arc from `from` to `to`, starting after `delay` s (t < 0 waits). */
  function spark(from, to, height, dur, t0, drop = 0) {
    const g = itemMesh({ kind: 'coin' });
    g.remove(g.userData.shadow); // (it's in the air throughout)
    g.visible = false;
    root.add(g);
    sparks.push({ g, body: g.children[0].children[1], from, to, height, dur, t: t0, drop }); // body: the coin's toon mesh (hull, body, x-ray)
  }

  return {
    /**
     * A chest's gold as a fountain of the same spinning coins, one per gold:
     * they pop out of the open chest one after another on high arcs, and each
     * flashes white once and vanishes on the way down. Show only: the gold is
     * credited when the chest opens.
     */
    chestCoins(x, y, z, n) {
      const L = CONFIG.loot;
      const rand = (a, b) => a + Math.random() * (b - a);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = rand(L.chestCoinSpreadMin, L.chestCoinSpreadMax);
        spark({ x, y, z }, { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d }, rand(L.chestCoinHeightMin, L.chestCoinHeightMax), rand(L.chestCoinTimeMin, L.chestCoinTimeMax), -i * L.chestCoinStagger, 0.4);
      }
    },
    /** A coin you just took hops straight up, flashes white and vanishes, like the chest's. */
    popCoin(x, z) {
      spark({ x, y: 0.04, z }, { x, z }, CONFIG.loot.collectHopHeight, CONFIG.loot.collectHopTime, 0);
    },
    /** Match the scene to the current list of floor items. */
    sync(items) {
      for (const [item, g] of views) {
        if (!items.includes(item)) {
          root.remove(g);
          disposeTree(g);
          views.delete(item);
        }
      }
      for (const item of items) {
        if (views.has(item)) continue;
        const g = itemMesh(item);
        if (item.kind === 'sword') leanSword(g);
        // (Only on the floor: held, in the shop and in the inspector they keep their size.)
        if (item.kind === 'sword' || item.kind === 'shield') g.scale.setScalar(CONFIG.loot.gearScale);
        g.position.set(item.x, 0, item.z);
        root.add(g);
        views.set(item, g);
      }
    },
    /**
     * `zoom` is the view's width over its base width: keys grow with it when
     * the camera pulls out, so like the HP bars they keep their size on
     * screen and stay easy to spot.
     */
    update(dt, zoom = 1) {
      t += dt;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.t += dt;
        if (s.t < 0) continue;
        const u = Math.min(1, s.t / s.dur);
        s.g.visible = true;
        s.g.position.set(
          s.from.x + (s.to.x - s.from.x) * u,
          s.from.y + s.height * 4 * u * (1 - u) * 1.15 - s.drop * u * u, // up, then (chest coins) falling a little below where they started
          s.from.z + (s.to.z - s.from.z) * u,
        );
        s.g.rotation.y += dt * 10;
        // The last stretch: a single white flash, swelling slightly, then gone.
        const flash = Math.max(0, (u - (1 - CONFIG.loot.chestCoinFlash)) / CONFIG.loot.chestCoinFlash);
        s.body.material.color.lerpColors(coinColor, white, Math.sin(Math.PI * Math.min(1, flash * 1.4)) ** 0.5 * (flash > 0 ? 1 : 0));
        s.g.scale.setScalar(1 + 0.5 * flash);
        if (u >= 1) {
          root.remove(s.g);
          disposeTree(s.g); // (its own coin: geometry and all)
          sparks.splice(i, 1);
        }
      }
      for (const [item, g] of views) {
        // A coin knocked out of you is red, then fades softly to gold over
        // the last hurtCoinFadeSeconds of its wait, when it can be taken.
        if (item.kind === 'coin' && (item.hot || g.userData.hot)) {
          const [, body, xray] = g.children[0].children;
          if (!g.userData.hot) {
            g.userData.hot = true;
            xray.material = xray.material.clone(); // its own, to fade (the shared one stays gold)
          }
          const k = Math.min(1, (item.hot ?? 0) / CONFIG.loot.hurtCoinFadeSeconds); // 1 red .. 0 gold
          body.material.color.lerpColors(coinColor, hurtCoinColor, k);
          xray.material.color.copy(body.material.color);
          if (!item.hot) {
            g.userData.hot = false;
            xray.material.dispose();
            xray.material = xrayMaterial(C.coin);
          }
        }
        // Matching pickups on the floor move in step: every coin shares one
        // angle, every shield another, and so on (each kind with its own
        // offset), and bob together. A flying one spins fast.
        const kindPhase = KIND_PHASE[item.kind] ?? 0;
        if (item.fly) g.rotation.y += dt * 9;
        else g.rotation.y = t * (item.kind === 'coin' ? CONFIG.loot.coinSpin : CONFIG.loot.itemSpin) + kindPhase;
        g.position.x = item.x;
        g.position.z = item.z;
        g.position.y = item.fly ? flightHeight(item.fly) : 0.04 + Math.sin(t * 3 + kindPhase) * 0.03;
        if (item.kind === 'key') g.scale.setScalar(g.userData.baseScale * Math.max(1, zoom));
        // Keep the shadow on the floor (the group bobs and flies), smaller and
        // fainter the higher the item is.
        const sh = g.userData.shadow;
        if (sh) {
          const size = g.scale.y;
          const lift = Math.max(0, g.position.y - 0.04);
          // It falls away from the sun (however the item is turned), further
          // the higher the item is, and spreads and shrinks from sight as it flies.
          const { fall } = CONFIG.render.floorShadow;
          const up = (SHADOWS[item.kind].y + lift) / size;
          const cos = Math.cos(g.rotation.y);
          const sin = Math.sin(g.rotation.y);
          sh.position.set((fall[0] * cos - fall[1] * sin) * up, (0.006 - g.position.y) / size, (fall[0] * sin + fall[1] * cos) * up);
          sh.scale.setScalar(Math.max(0.5, 1 - lift * 0.8) / (item.kind === 'key' ? 1.5 : 1));
        }
      }
    },
  };
}
