// Barrels, red barrels and chests (static bumpers), plus the red barrel's
// blast. Procedural toon primitives with outlines, coloured like the mockup.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { toonMaterial, outlineHullMaterial, outlineLineMaterial, fadeMaterial, strokeParts } from './materials.js';
import { staveTexture, bombPlateTexture, chestTexture } from './textures.js';
import { disposeTree } from './dispose.js';
import { floorShadow } from './floorShadow.js';

const C = CONFIG.colors;
const O = CONFIG.objects;
export const BARREL_HEIGHT = 0.66;
const CHEST_HEIGHT = 0.4;

// A barrel: bulging staves (a lathe) with two raised iron hoops and an inset
// plank lid. A red barrel has two planks nailed in an X across its lid and a
// gold shield plate with a bomb on its front (toward the camera, which never
// turns). A barrel breaks on its second hit, so there's one cracked look:
// split, chipped staves, darker, the lid knocked askew and the barrel leaning.
const BARREL_END = 0.84; // the ends' radius, as a share of the bulge's

export function barrelProfile(R, H, end = BARREL_END) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push(new THREE.Vector2(R * (end + (1 - end) * Math.sin(Math.PI * t)), -H / 2 + H * t));
  }
  return pts;
}

export function barrelMesh(side, top, explosive = false) {
  const group = new THREE.Group();
  const R = O.barrelRadius;
  const H = BARREL_HEIGHT;
  const geo = new THREE.LatheGeometry(barrelProfile(R, H), 28);
  const sideMat = toonMaterial(side, { map: staveTexture() });
  const body = new THREE.Mesh(geo, sideMat);
  body.position.y = H / 2;
  const hull = new THREE.Mesh(geo, outlineHullMaterial);
  hull.scale.setScalar(1.025);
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

// A chest (your mockup): a box of rust-orange planks with a thick, flat
// plank lid (its front corners clipped), bound in pale steel: two wide
// straps over the lid and down its front and back, riveted, and wide
// brackets on the base's front and back corners, riveted; a gold lock plate
// with a keyhole on the base's front, toward the camera. It's hollow, so an
// open chest (the lid swung up and back on two hinges) shows its inside.
export function chestMesh() {
  const group = new THREE.Group();
  const w = O.chestHalfX * 2;
  const d = O.chestHalfZ * 2;
  const mat = toonMaterial(C.chest, { map: chestTexture() }); // planks, running along it
  const iron = toonMaterial(C.chestIron);
  const gold = toonMaterial(C.chestGold);
  const keyhole = new THREE.MeshBasicMaterial({ color: 0x1a1008 });
  // Its own outline material, so the whole chest can fade on its own.
  const lines = outlineLineMaterial.clone();
  const box = (parent, material, sx, sy, sz, x, y, z, outlined = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
    m.position.set(x, y, z);
    if (outlined) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), lines));
    parent.add(m);
    return m;
  };
  const rivetGeo = new THREE.SphereGeometry(0.014, 8, 6);
  const rivet = (parent, x, y, z) => {
    const m = new THREE.Mesh(rivetGeo, iron);
    m.position.set(x, y, z);
    m.scale.set(1, 1, 0.6);
    parent.add(m);
  };

  // The base: a hollow box, lined with darker wood.
  const T = 0.045; // wall thickness
  const H = CHEST_HEIGHT * 0.8; // (the lid is thick: together about the old height)
  const base = new THREE.Group();
  box(base, mat, w, H, T, 0, H / 2, (d - T) / 2);
  box(base, mat, w, H, T, 0, H / 2, -(d - T) / 2);
  box(base, mat, T, H, d - 2 * T, (w - T) / 2, H / 2, 0);
  box(base, mat, T, H, d - 2 * T, -(w - T) / 2, H / 2, 0);
  const inner = toonMaterial(new THREE.Color(C.chest).multiplyScalar(0.45), { side: THREE.BackSide });
  box(base, inner, w - 2 * T - 0.002, H - 0.02, d - 2 * T - 0.002, 0, H / 2 + 0.01, 0);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, H, d)), lines);
  outline.position.y = H / 2;
  base.add(outline);
  // Steel brackets on its corners, front and back, wrapping round the sides, each with a rivet low down.
  const P = 0.014; // how far steel stands proud
  const B = 0.085; // a bracket's width
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      box(base, iron, B, H, P, x * (w / 2 - B / 2 + P), H / 2, z * (d / 2 + P / 2), true);
      box(base, iron, P, H, B, x * (w / 2 + P / 2), H / 2, z * (d / 2 - B / 2 + P), true);
      rivet(base, x * (w / 2 - B / 2 + P), H * 0.22, z * (d / 2 + P * 1.4));
    }
  }
  // The lock: a gold plate in the middle of the front, near the top, with a keyhole.
  box(base, gold, 0.13, 0.1, P * 1.6, 0, H - 0.075, d / 2 + P * 0.8, true);
  box(base, keyhole, 0.022, 0.04, 0.004, 0, H - 0.08, d / 2 + P * 1.6 + 0.002);

  // The lid pivots on its back edge (-z, away from the camera), on two hinges:
  // a thick flat slab of planks, its front corners clipped.
  const hinge = new THREE.Group();
  hinge.position.set(0, H, -d / 2);
  const lid = new THREE.Group();
  lid.position.set(0, 0, d / 2);
  const LH = 0.12; // the lid's thickness
  const OV = 0.018; // it overhangs the base a little
  const lidMat = toonMaterial(C.chest, { map: chestTexture().clone() });
  const cut = 0.06; // the clipped corners
  const shape = new THREE.Shape();
  const hw = w / 2 + OV;
  const hd = d / 2 + OV;
  shape.moveTo(-hw, -hd);
  shape.lineTo(hw, -hd);
  shape.lineTo(hw, hd - cut);
  shape.lineTo(hw - cut, hd);
  shape.lineTo(-hw + cut, hd);
  shape.lineTo(-hw, hd - cut);
  shape.closePath();
  const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: LH, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, LH, 0);
  // (rotated about x: the shape's y runs along +z, so its clipped corners face the camera)
  const slab = new THREE.Mesh(slabGeo, lidMat);
  slab.add(new THREE.LineSegments(new THREE.EdgesGeometry(slabGeo), lines));
  lid.add(slab);
  // Plank seams across the top.
  const seam = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.chest).multiplyScalar(0.55) });
  for (const z of [-hd / 3, hd / 3]) box(lid, seam, w + 2 * OV - 0.01, 0.003, 0.008, 0, LH + 0.0015, z);
  // Two wide steel straps over it, front to back, down its front and back edges, riveted.
  const S = 0.085;
  const sx = w * 0.3;
  for (const x of [-sx, sx]) {
    box(lid, iron, S, P, 2 * hd + 2 * P, x, LH + P / 2, 0, true);
    box(lid, iron, S, LH + P, P, x, (LH + P) / 2, hd + P / 2, true);
    box(lid, iron, S, LH + P, P, x, (LH + P) / 2, -hd - P / 2, true);
    for (const z of [-hd * 0.75, 0, hd * 0.75]) rivet(lid, x, LH + P + 0.004, z);
    rivet(lid, x, LH / 2, hd + P * 1.4);
  }
  // The hinges, at the back, under the lid's straps.
  for (const x of [-sx, sx]) box(lid, iron, 0.05, 0.05, 0.05, x, -0.01, -hd + 0.01, true);
  hinge.add(lid);

  group.add(base, hinge);
  // Its stroke: the base and the lid as plain shapes (the lines above only draw their edges).
  const strokes = [new THREE.Mesh(new THREE.BoxGeometry(w + 2 * P, H, d + 2 * P), mat), new THREE.Mesh(slabGeo, mat)];
  strokes[0].position.y = H / 2;
  base.add(strokes[0]);
  lid.add(strokes[1]);
  strokeParts(strokes[0]);
  strokeParts(strokes[1]);
  const hulls = strokes.map((o) => {
    // (Only their hulls are wanted.)
    const hull = o.children[0];
    hull.position.copy(o.position);
    o.parent.add(hull);
    o.parent.remove(o);
    return hull;
  });
  // After the walls (renderOrder 5, see-through while aiming, see levelView):
  // a faded chest doesn't write depth, so a wall drawn after it would paint
  // over the parts of it that stand in front of that wall.
  group.traverse((o) => (o.renderOrder = 6));
  return { group, hinge, hulls, fadeMaterials: [mat, lidMat, iron, gold, keyhole, lines, inner, seam], opacity: 1 };
}

/** A barrel, red barrel or chest, in its theme's own look (`props`, render/themes.js) or the usual one. */
export function propMesh(kind, props = null) {
  if (props?.[kind]) return props[kind]();
  if (kind === 'chest') return chestMesh();
  return kind === 'explosive' ? barrelMesh(C.explosive, C.explosiveTop, true) : barrelMesh(C.barrel, C.barrelTop);
}

export function createObjectsView(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const views = new Map(); // static -> view state
  const blasts = [];
  const blastGeo = new THREE.SphereGeometry(1, 20, 14);

  return {
    /** Build meshes for a level's statics (replacing any previous level's), as its theme draws them. */
    build(statics, props = null) {
      for (const v of views.values()) {
        root.remove(v.group, v.shadow);
        disposeTree(v.group);
        disposeTree(v.shadow);
      }
      views.clear();
      for (const s of statics) {
        const v = { ...propMesh(s.kind, props), kind: s.kind };
        v.group.position.set(s.x, 0, s.z);
        v.shake = 0;
        v.pop = -1;
        v.open = 0;
        // (Its own mesh, flat on the floor: a cracked barrel leans.)
        v.shadow = s.kind === 'chest' ? floorShadow('box', { hx: O.chestHalfX, hz: O.chestHalfZ, h: CHEST_HEIGHT }) : floorShadow('drum', { r: O.barrelRadius * 0.94, h: BARREL_HEIGHT });
        v.shadow.position.x = s.x;
        v.shadow.position.z = s.z;
        root.add(v.shadow, v.group);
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
        for (const h of v.hulls ?? []) h.visible = !see;
        if (v.hull) v.hull.visible = !see; // a barrel's dark outline shell would show through as a blob
        for (const m of v.fadeMaterials) fadeMaterial(m, see ? v.opacity : 1, see);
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
          v.shadow.scale.setScalar(Math.max(0.001, 1 - t));
          if (t >= 1) {
            root.remove(v.group, v.shadow);
            disposeTree(v.group);
            disposeTree(v.shadow);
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
