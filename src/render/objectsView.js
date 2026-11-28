// Barrels, red barrels and chests (static bumpers), plus the red barrel's
// blast. Procedural toon primitives with outlines, coloured like the mockup.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { toonMaterial, outlineHullMaterial, outlineLineMaterial } from './materials.js';
import { staveTexture, bombPlateTexture, chestTexture } from './textures.js';

const C = CONFIG.colors;
const O = CONFIG.objects;
const BARREL_HEIGHT = 0.66;
const CHEST_HEIGHT = 0.4;
const LID_HEIGHT = 0.2;

// A barrel: bulging staves (a lathe) with two raised iron hoops and an inset
// plank lid. A red barrel has two planks nailed in an X across its lid and a
// gold shield plate with a bomb on its front (toward the camera, which never
// turns). A barrel breaks on its second hit, so there's one cracked look:
// split, chipped staves, darker, the lid knocked askew and the barrel leaning.
const BARREL_END = 0.84; // the ends' radius, as a share of the bulge's

function barrelProfile(R, H) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push(new THREE.Vector2(R * (BARREL_END + (1 - BARREL_END) * Math.sin(Math.PI * t)), -H / 2 + H * t));
  }
  return pts;
}

function barrelMesh(side, top, explosive = false) {
  const group = new THREE.Group();
  const R = O.barrelRadius;
  const H = BARREL_HEIGHT;
  const geo = new THREE.LatheGeometry(barrelProfile(R, H), 28);
  const sideMat = toonMaterial(side, { map: staveTexture() });
  const body = new THREE.Mesh(geo, sideMat);
  body.position.y = H / 2;
  const hull = new THREE.Mesh(geo, outlineHullMaterial);
  hull.scale.setScalar(1.06);
  hull.position.y = H / 2;
  group.add(hull, body);
  // Iron hoops, standing proud of the staves.
  const iron = toonMaterial(C.barrelIron);
  for (const t of [0.24, 0.76]) {
    const r = R * (BARREL_END + (1 - BARREL_END) * Math.sin(Math.PI * t));
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r + 0.004, 0.022, 6, 28).rotateX(Math.PI / 2), iron);
    hoop.position.y = H * t;
    group.add(hoop);
  }
  // The lid, a little below the rim.
  const lidMat = toonMaterial(top, { map: chestTexture() });
  const lid = new THREE.Mesh(new THREE.CircleGeometry(R * BARREL_END * 0.97, 24).rotateX(-Math.PI / 2), lidMat);
  lid.position.y = H - 0.02;
  group.add(lid);
  if (explosive) {
    // Two planks nailed in an X across the lid...
    const plankMat = toonMaterial(new THREE.Color(side).multiplyScalar(0.85), { map: chestTexture() });
    const nail = toonMaterial(C.barrelIron);
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(R * BARREL_END * 1.9, 0.026, 0.085), plankMat);
      plank.rotation.y = a;
      plank.position.y = 0.013;
      lid.add(plank);
      for (const e of [-1, 1]) {
        const n = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 6), nail);
        n.position.set(Math.cos(a) * e * R * BARREL_END * 0.78, 0.03, -Math.sin(a) * e * R * BARREL_END * 0.78);
        lid.add(n);
      }
    }
    // ...and the bomb plate on the front, curved to the bulge.
    const len = 1.25;
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(R + 0.008, R + 0.008, H * 0.6, 12, 1, true, -len / 2, len),
      toonMaterial(0xffffff, { map: bombPlateTexture(), transparent: true, alphaTest: 0.5 }),
    );
    plate.position.y = H * 0.52;
    group.add(plate);
  }
  // After the walls, like a chest (below): a faded barrel writes no depth.
  group.traverse((o) => (o.renderOrder = 6));
  const fadeMaterials = [];
  group.traverse((o) => o.material && o !== hull && !fadeMaterials.includes(o.material) && fadeMaterials.push(o.material));
  return { group, body, hull, lid, fadeMaterials, opacity: 1 };
}

function chestMesh() {
  const group = new THREE.Group();
  const w = O.chestHalfX * 2;
  const d = O.chestHalfZ * 2;
  const mat = toonMaterial(C.chest, { map: chestTexture() }); // planks
  const band = toonMaterial(C.chestBand);
  // Its own outline material, so the whole chest can fade on its own.
  const lines = outlineLineMaterial.clone();

  // A hollow box, so an open chest shows its inside: four walls and a
  // floor, lined with darker wood. The outline traces the outer box.
  const T = 0.045; // wall thickness
  const base = new THREE.Group();
  const walls = [
    [w, CHEST_HEIGHT, T, 0, (d - T) / 2],
    [w, CHEST_HEIGHT, T, 0, -(d - T) / 2],
    [T, CHEST_HEIGHT, d - 2 * T, (w - T) / 2, 0],
    [T, CHEST_HEIGHT, d - 2 * T, -(w - T) / 2, 0],
  ];
  for (const [sx, sy, sz, x, z] of walls) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    wall.position.set(x, CHEST_HEIGHT / 2, z);
    base.add(wall);
  }
  // Inside: a box's back faces, so from above you see the far inner walls
  // and the floor, in a darker wood, and never its (missing) top.
  const inner = toonMaterial(new THREE.Color(C.chest).multiplyScalar(0.45), { side: THREE.BackSide });
  const lining = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * T - 0.002, CHEST_HEIGHT - 0.02, d - 2 * T - 0.002), inner);
  lining.position.y = CHEST_HEIGHT / 2 + 0.01;
  base.add(lining);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, CHEST_HEIGHT, d)), lines);
  outline.position.y = CHEST_HEIGHT / 2;
  base.add(outline);

  // The lid pivots on its back edge (-z, away from the camera).
  const hinge = new THREE.Group();
  hinge.position.set(0, CHEST_HEIGHT, -d / 2);
  const lidGeo = new THREE.BoxGeometry(w, LID_HEIGHT, d);
  const lid = new THREE.Mesh(lidGeo, mat);
  lid.position.set(0, LID_HEIGHT / 2, d / 2);
  lid.add(new THREE.LineSegments(new THREE.EdgesGeometry(lidGeo), lines));
  // The band wraps the lid just above its bottom edge. It must not share a
  // plane with any lid face, or the open lid's underside flickers (z-fighting).
  const strap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.06, d + 0.02), band);
  strap.position.y = -LID_HEIGHT / 2 + 0.03 + 0.012;
  lid.add(strap);
  hinge.add(lid);

  group.add(base, hinge);
  // After the walls (renderOrder 5, see-through while aiming, see levelView):
  // a faded chest doesn't write depth, so a wall drawn after it would paint
  // over the parts of it that stand in front of that wall.
  group.traverse((o) => (o.renderOrder = 6));
  return { group, hinge, fadeMaterials: [mat, band, lines, inner], opacity: 1 };
}

export function createObjectsView(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const views = new Map(); // static -> view state
  const blasts = [];
  const blastGeo = new THREE.SphereGeometry(1, 20, 14);

  return {
    /** Build meshes for a level's statics (replacing any previous level's). */
    build(statics) {
      for (const v of views.values()) root.remove(v.group);
      views.clear();
      for (const s of statics) {
        let v;
        if (s.kind === 'barrel') v = { ...barrelMesh(C.barrel, C.barrelTop), kind: s.kind };
        else if (s.kind === 'explosive') v = { ...barrelMesh(C.explosive, C.explosiveTop, true), kind: s.kind };
        else v = { ...chestMesh(), kind: s.kind };
        v.group.position.set(s.x, 0, s.z);
        v.shake = 0;
        v.pop = -1;
        v.open = 0;
        root.add(v.group);
        views.set(s, v);
      }
    },
    /** A barrel cracked: shake it and show its cracked look (split staves, darker, lid askew, leaning). */
    crack(s) {
      const v = views.get(s);
      if (!v || v.cracked) return;
      v.cracked = true;
      v.shake = 0.25;
      v.body.material.map = staveTexture(true);
      v.body.material.color.multiplyScalar(0.78);
      v.body.material.needsUpdate = true;
      // The lid knocked half off: tipped steeply, slid toward one side and
      // hanging over the rim, so a cracked barrel reads from above.
      v.lid.material.color.multiplyScalar(0.7);
      const t = Math.random() * Math.PI * 2;
      v.lid.rotation.set(Math.cos(t) * 0.55, Math.random() * Math.PI, Math.sin(t) * 0.55);
      v.lid.position.x += Math.sin(t) * 0.1;
      v.lid.position.z -= Math.cos(t) * 0.1;
      v.lid.position.y += 0.03;
      // Lean in a random direction, pivoting at the base.
      const a = Math.random() * Math.PI * 2;
      v.group.rotation.set(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1);
    },
    /** A barrel broke or a red barrel went off: pop it out of the scene. */
    remove(s) {
      const v = views.get(s);
      if (v && v.pop < 0) v.pop = 0;
    },
    openChest(s) {
      const v = views.get(s);
      if (v) v.opening = true;
    },
    /** An expanding, fading fireball where a red barrel went off. */
    /** A fireball; `size` scales it (a bomb's blast is bigger than a red barrel's). */
    blast(x, z, size = 1) {
      const mesh = new THREE.Mesh(
        blastGeo,
        new THREE.MeshBasicMaterial({ color: C.explosion, transparent: true, opacity: 0.85, depthWrite: false }),
      );
      mesh.position.set(x, 0.35, z);
      mesh.scale.setScalar(0.3 * size);
      root.add(mesh);
      blasts.push({ mesh, t: 0, size });
    },
    /**
     * Fade objects that would hide `ball` to see-through (and back after):
     * while aiming, chests near it; with `skull` (your knocked-out skull's
     * close-up), any barrel or chest just in front of it, on the camera's
     * side (south, within frontFadeDepth tiles).
     */
    fadeObjects(ball, { aiming = false, skull = false }, dt) {
      const k = 1 - Math.exp(-10 * dt);
      for (const [s, v] of views) {
        const reach = (s.shape === 'circle' ? s.radius : Math.max(s.halfX ?? 0, s.halfZ ?? 0)) + ball.radius + 0.05;
        const inFront = skull && s.z > ball.z && s.z - ball.z < O.frontFadeDepth + reach && Math.abs(s.x - ball.x) < reach;
        const near = (aiming && s.kind === 'chest' && Math.hypot(s.x - ball.x, s.z - ball.z) < O.chestFadeRadius) || inFront;
        if (!near && v.opacity >= 1) continue;
        v.opacity = Math.min(1, v.opacity + ((near ? O.chestFadeOpacity : 1) - v.opacity) * k);
        if (!near && v.opacity > 0.995) v.opacity = 1;
        const see = v.opacity < 1;
        if (v.hull) v.hull.visible = !see; // a barrel's dark outline shell would show through as a blob
        for (const m of v.fadeMaterials) {
          if (m.transparent !== see) {
            m.transparent = see;
            m.depthWrite = !see;
            m.needsUpdate = true;
          }
          m.opacity = see ? v.opacity : 1;
        }
      }
    },
    update(dt) {
      for (const [s, v] of views) {
        if (v.shake > 0) {
          v.shake = Math.max(0, v.shake - dt);
          v.group.position.x = s.x + Math.sin(v.shake * 90) * 0.04 * (v.shake / 0.25);
        }
        if (v.opening && v.open < 1) {
          v.open = Math.min(1, v.open + dt / O.chestOpenSeconds);
          v.hinge.rotation.x = -1.9 * (1 - (1 - v.open) ** 3);
        }
        if (v.pop >= 0) {
          v.pop += dt;
          const t = v.pop / 0.22;
          v.group.scale.setScalar(t < 0.3 ? 1 + t * 0.6 : Math.max(0, 1.18 * (1 - (t - 0.3) / 0.7)));
          if (t >= 1) {
            root.remove(v.group);
            views.delete(s);
          }
        }
      }
      for (let i = blasts.length - 1; i >= 0; i--) {
        const b = blasts[i];
        b.t += dt;
        const t = b.t / 0.4;
        b.mesh.scale.setScalar((0.3 + 1.1 * Math.min(1, t) ** 0.5) * b.size);
        b.mesh.material.opacity = 0.85 * Math.max(0, 1 - t);
        if (t >= 1) {
          root.remove(b.mesh);
          b.mesh.material.dispose();
          blasts.splice(i, 1);
        }
      }
    },
  };
}
