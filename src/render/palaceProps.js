// The Palace's barrels, treasure chest and gates (design doc: Themes, Palace), after
// your mockup: purple-stained wood bound in antique gold. They stand in for
// objectsView's barrelMesh and chestMesh, with the same parts to move and
// fade, and the same footprints. Parts of one material are merged into one
// mesh, so each costs only a few draws.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { toonMaterial, outlineHullMaterial, outlineLineMaterial, strokeParts, markOccluder, seeThrough } from './materials.js';
import { staveTexture, bombPlateTexture, chestTexture } from './textures.js';
import { hoopGold, plateGold } from './palace.js';
import { BARREL_HEIGHT, barrelProfile } from './objectsView.js';

const O = CONFIG.objects;
const P = CONFIG.textures.palace.props;

/** One geometry of several (each may be placed first with .translate and so on). */
const merged = (geos) => mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)));
const box = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);

/** A ring turned from [radius, height] points, hard-edged between them. */
const turned = (pts) => pts.slice(1).map((p, i) => new THREE.LatheGeometry([new THREE.Vector2(...pts[i]), new THREE.Vector2(...p)], 32));

/**
 * A barrel with a broad gold hoop round each end, riveted, and nothing in
 * between; the red one has its X and bomb plate too.
 */
export function royalBarrel(explosive = false) {
  const group = new THREE.Group();
  const R = O.barrelRadius;
  const H = BARREL_HEIGHT;
  const profile = barrelProfile(R, H, 0.76).map((p) => new THREE.Vector2(p.x, p.y + H / 2));
  const at = (y) => {
    const i = Math.min(profile.length - 2, Math.floor((y / H) * (profile.length - 1)));
    const f = (y / H) * (profile.length - 1) - i;
    return profile[i].x + (profile[i + 1].x - profile[i].x) * f;
  };
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), toonMaterial(explosive ? P.red : P.purple, { map: staveTexture() }));
  // The hoops: at the very top (its flat rim holding the lid) and the very bottom.
  const B = 0.105; // how tall
  const D = 0.016; // how far they stand proud
  const rim = at(H) + D;
  const lidR = at(H) * 0.88;
  const gold = new THREE.Mesh(
    merged([
      ...turned([[at(H - B), H - B], [at(H - B) + D, H - B], [rim, H - 0.012], [rim - 0.012, H], [lidR, H], [lidR, H - 0.04]]),
      ...turned([[at(0), 0], [at(0) + D, 0.004], [at(B) + D, B - 0.008], [at(B) + D - 0.008, B], [at(B) - 0.004, B]]),
    ]),
    toonMaterial(0xffffff, { map: hoopGold() }),
  );
  // A dark line where the wood meets them.
  const line = new THREE.Mesh(
    merged([...turned([[at(H - B - 0.014) + 0.004, H - B - 0.014], [at(H - B) + 0.004, H - B]]), ...turned([[at(B) + 0.004, B], [at(B + 0.014) + 0.004, B + 0.014]])]),
    new THREE.MeshBasicMaterial({ color: P.line }),
  );
  // Rivets, evenly round both hoops, each on a dark spot of its own.
  const N = 10;
  const heads = [];
  const spots = [];
  for (const y of [B * 0.5, H - B * 0.52]) {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const put = (r, flat) => new THREE.SphereGeometry(r, 8, 6).scale(1, 1, flat).translate(0, y, at(y) + D).rotateY(a);
      heads.push(put(0.021, 0.8));
      spots.push(put(0.025, 0.3));
    }
  }
  const rivets = new THREE.Mesh(merged(heads), toonMaterial(P.rivet));
  const sunk = new THREE.Mesh(merged(spots), line.material);
  // The stroke round it: one plain shape, hoops and all.
  const hull = new THREE.Mesh(
    new THREE.LatheGeometry([[0, 0], [at(0) + D, 0], [at(B) + D, B], ...profile.filter((p) => p.y > B * 1.2 && p.y < H - B * 1.2).map((p) => [p.x, p.y]), [at(H - B) + D, H - B], [rim, H], [0, H]].map(([x, y]) => new THREE.Vector2(x, y)), 32),
    outlineHullMaterial,
  );
  group.add(hull, body, line, gold, sunk, rivets);
  // The lid, sunk in the rim.
  const lid = new THREE.Mesh(new THREE.CircleGeometry(lidR * 1.01, 32).rotateX(-Math.PI / 2), toonMaterial(explosive ? P.redTop : P.purpleTop, { map: chestTexture() }));
  lid.position.y = H - 0.022;
  group.add(lid);
  if (explosive) {
    const cross = new THREE.Mesh(merged([1, -1].map((k) => box(lidR * 1.86, 0.02, 0.1, 0, 0.012, 0).rotateY((k * Math.PI) / 4))), toonMaterial(P.cross));
    lid.add(cross);
    const len = 1.2;
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(R + 0.01, R + 0.01, H * 0.6, 12, 1, true, -len / 2, len),
      toonMaterial(0xffffff, { map: bombPlateTexture(), transparent: true, alphaTest: 0.5 }),
    );
    plate.position.y = H * 0.5;
    group.add(plate);
  } else lid.rotation.y = 0.45;
  group.traverse((o) => (o.renderOrder = 6)); // (after the walls: see barrelMesh)
  const fadeMaterials = [...new Set([body, gold, line, rivets, lid, ...lid.children, ...group.children.slice(-1)].map((o) => o.material))];
  return { group, body, hull, lid, fadeMaterials, opacity: 1 };
}

/**
 * Half a drum lying along x: `w` long, `rz` deep and `ry` high at its crown,
 * standing on y = 0, with its ends closed. v runs over it, front to back.
 */
function vault(w, rz, ry, segs = 12) {
  const pos = [];
  const nrm = [];
  const uv = [];
  const pt = (i) => {
    const a = (i / segs) * Math.PI;
    const c = Math.cos(a);
    const s = Math.sin(a) ** 0.8; // (fuller than an ellipse at the shoulders)
    const l = Math.hypot(c / rz, s / ry);
    return { z: c * rz, y: s * ry, nz: c / rz / l, ny: s / ry / l, v: i / segs };
  };
  const push = (x, p, n, u, v) => {
    pos.push(x, p.y, p.z);
    nrm.push(...n);
    uv.push(u, v);
  };
  for (let i = 0; i < segs; i++) {
    const p = pt(i);
    const q = pt(i + 1);
    for (const [x, e, u] of [[-w / 2, p, 0], [w / 2, p, 1], [w / 2, q, 1], [-w / 2, p, 0], [w / 2, q, 1], [-w / 2, q, 0]]) push(x, e, [0, e.ny, e.nz], u, e.v);
    const mid = { y: 0, z: 0 };
    for (const [x, e] of [[w / 2, mid], [w / 2, q], [w / 2, p]]) push(x, e, [1, 0, 0], 0.5, 0.1);
    for (const [x, e] of [[-w / 2, mid], [-w / 2, p], [-w / 2, q]]) push(x, e, [-1, 0, 0], 0.5, 0.1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * The royal chest: purple planks under a domed lid, bound in gold: a broad
 * band round each end of the lid, a riveted strap over its middle ending in
 * the lock plate, posts at the corners, a rail round the top and a footing.
 * Hollow, so an open one shows its dark inside within the gold rail.
 */
export function royalChest() {
  const group = new THREE.Group();
  const w = O.chestHalfX * 2;
  const d = O.chestHalfZ * 2;
  const H = 0.29; // the base
  const DOME = 0.2; // the lid's rise
  const G = 0.018; // how far gold stands proud
  const T = 0.045; // the walls' thickness
  const wood = toonMaterial(P.purple, { map: chestTexture() });
  const lidWood = toonMaterial(P.purpleTop, { map: chestTexture() });
  const gold = toonMaterial(0xffffff, { map: plateGold() });
  const rivet = toonMaterial(P.rivet);
  const inner = toonMaterial(P.inside, { side: THREE.BackSide });
  const lining = toonMaterial(P.lining);
  const dark = new THREE.MeshBasicMaterial({ color: P.line });
  const lines = outlineLineMaterial.clone(); // (its own, so the whole chest can fade)
  const add = (parent, geos, material, edged = 0) => {
    const m = new THREE.Mesh(Array.isArray(geos) ? merged(geos) : geos, material);
    parent.add(m);
    for (const g of edged ? [geos].flat() : []) parent.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, edged), lines));
    return m;
  };

  const base = new THREE.Group();
  add(base, [box(w, H, T, 0, H / 2, (d - T) / 2), box(w, H, T, 0, H / 2, -(d - T) / 2), box(T, H, d - 2 * T, (w - T) / 2, H / 2, 0), box(T, H, d - 2 * T, -(w - T) / 2, H / 2, 0)], wood);
  add(base, box(w - 2 * T - 0.01, H - 0.02, d - 2 * T - 0.01, 0, H / 2 + 0.011, 0), inner);
  const post = 0.1;
  const rail = 0.07;
  const foot = 0.05;
  const [X, Z] = [w / 2 + G, d / 2 + G];
  const fittings = [];
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      fittings.push(box(post, H, G, x * (X - post / 2), H / 2, z * (Z - G / 2)), box(G, H, post, x * (X - G / 2), H / 2, z * (Z - post / 2)));
      fittings.push(box(post + 0.024, foot + 0.018, 0.05, x * (X + 0.012 - (post + 0.024) / 2), (foot + 0.018) / 2, z * (Z - 0.012))); // its feet
    }
    fittings.push(box(G * 1.3, rail, 2 * Z, x * (X - G * 0.4), H - rail / 2, 0), box(G, foot, d, x * (X - G / 2), foot / 2, 0));
  }
  for (const z of [-1, 1]) fittings.push(box(2 * X, rail, G * 1.3, 0, H - rail / 2, z * (Z - G * 0.4)), box(w, foot, G, 0, foot / 2, z * (Z - G / 2)));
  // The rail's top, all round the opening.
  for (const z of [-1, 1]) fittings.push(box(w, 0.006, T, 0, H + 0.002, z * ((d - T) / 2)));
  for (const x of [-1, 1]) fittings.push(box(T, 0.006, d, x * ((w - T) / 2), H + 0.002, 0));
  add(base, fittings, gold, 30);

  // The lid, on its back edge (away from the camera).
  const hinge = new THREE.Group();
  hinge.position.set(0, H + 0.006, -d / 2);
  const lid = new THREE.Group();
  lid.position.set(0, 0, d / 2);
  hinge.add(lid);
  const domeGeo = vault(w, d / 2, DOME);
  add(lid, domeGeo, lidWood);
  // Plank seams along it.
  const seams = [];
  for (const a of [0.2, 0.36, 0.52, 0.68]) {
    const t = a * Math.PI;
    seams.push(box(w, 0.007, 0.009, 0, 0, 0).rotateX(Math.PI / 2 - t).translate(0, Math.sin(t) ** 0.8 * DOME + 0.001, (Math.cos(t) * d) / 2));
  }
  add(lid, seams, dark);
  add(lid, box(w - 0.02, 0.022, d - 0.02, 0, -0.006, 0), lining); // its underside, seen once it's open
  const end = 0.11;
  const strap = 0.12;
  add(
    lid,
    [-1, 1].map((x) => vault(end, d / 2 + G, DOME + G).translate(x * (w / 2 + G - end / 2), 0, 0)).concat(vault(strap, d / 2 + G * 0.8, DOME + G * 0.8)),
    gold,
    40,
  );
  const on = (t, r = 0.017) => new THREE.SphereGeometry(r, 8, 6).translate(0, Math.sin(t) ** 0.8 * (DOME + G), Math.cos(t) * (d / 2 + G));
  add(lid, [0.3, 0.5, 0.7].map((a) => on(a * Math.PI * 0.95)), rivet);
  // The lock plate, hanging from the strap over the rail, with a big black keyhole.
  const plate = new THREE.Shape();
  [[-0.085, 0.085], [-0.065, 0.1], [0.065, 0.1], [0.085, 0.085], [0.085, -0.055], [0.05, -0.1], [-0.05, -0.1], [-0.085, -0.055]].forEach(([x, y], i) => (i ? plate.lineTo(x, y) : plate.moveTo(x, y)));
  plate.closePath();
  const front = d / 2 + G * 1.2;
  add(lid, new THREE.ExtrudeGeometry(plate, { depth: 0.028, bevelEnabled: false }).translate(0, -0.03, front), gold, 30);
  const key = new THREE.Shape();
  key.absarc(0, 0.02, 0.03, -0.9, Math.PI + 0.9, false);
  key.lineTo(-0.03, -0.055);
  key.lineTo(0.03, -0.055);
  key.closePath();
  add(lid, new THREE.ShapeGeometry(key, 12).translate(0, -0.025, front + 0.031), dark);

  group.add(base, hinge);
  // Its stroke: the base and the lid as plain shapes.
  const hulls = [[base, box(2 * X, H, 2 * Z, 0, H / 2, 0)], [lid, vault(w + 2 * G, d / 2 + G, DOME + G)]].map(([parent, geo]) => {
    const m = new THREE.Mesh(geo, wood);
    strokeParts(m);
    const hull = m.children[0];
    parent.add(hull);
    return hull;
  });
  group.traverse((o) => (o.renderOrder = 6)); // (after the walls: see chestMesh)
  return { group, hinge, hulls, fadeMaterials: [wood, lidWood, gold, rivet, inner, lining, dark, lines], opacity: 1 };
}

/**
 * A locked door in the Palace: a gilded gate of spiked bars between two
 * posts, with an enamel crest in the key's colour for its lock, on both
 * sides and leaning back to face the game's high view, and an inlay of the
 * same colour along the top rail (so a gate seen edge-on shows it too).
 * Its middle is at the origin, `h` its height; it runs along x.
 */
export function royalGate(color, h, halfDepth) {
  const group = new THREE.Group();
  const gold = toonMaterial(0xffffff, { map: plateGold() });
  const rim = toonMaterial(P.gold);
  const enamel = toonMaterial(color);
  const dark = new THREE.MeshBasicMaterial({ color: P.line });
  const y0 = -h / 2;
  const add = (geos, material, parent = group) => {
    const m = new THREE.Mesh(Array.isArray(geos) ? merged(geos) : geos, material);
    parent.add(m);
    return m;
  };
  const top = y0 + h * 0.86; // the top rail
  const depth = halfDepth * 1.1;
  add([box(0.98, 0.055, depth, 0, y0 + 0.04, 0), box(0.98, 0.055, depth, 0, top, 0)], gold);
  const bars = [];
  for (let i = 0; i < 8; i++) {
    const x = -0.35 + i * 0.1;
    bars.push(new THREE.CylinderGeometry(0.021, 0.021, h * 0.86, 8).translate(x, y0 + h * 0.43, 0));
    bars.push(new THREE.ConeGeometry(0.034, 0.1, 8).translate(x, top + 0.075, 0));
  }
  add(bars, gold);
  // Posts, each with a ball on top.
  add([-1, 1].flatMap((s) => [box(0.075, h, halfDepth * 1.6, s * 0.45, 0, 0), new THREE.SphereGeometry(0.045, 12, 8).translate(s * 0.45, h / 2 + 0.03, 0)]), gold);
  add(box(0.6, 0.012, depth * 0.45, 0, top + 0.03, 0), enamel).userData.noStroke = true;
  // The crest: gold, a dark line, then enamel with its keyhole.
  const s = new THREE.Shape();
  s.moveTo(-0.19, 0.18);
  s.lineTo(0.19, 0.18);
  s.lineTo(0.19, -0.03);
  s.quadraticCurveTo(0.17, -0.15, 0, -0.22);
  s.quadraticCurveTo(-0.17, -0.15, -0.19, -0.03);
  s.closePath();
  const crest = (k, d) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).scale(k, k, 1);
  const hole = new THREE.Shape();
  hole.absarc(0, 0.035, 0.044, -0.9, Math.PI + 0.9, false);
  hole.lineTo(-0.046, -0.08);
  hole.lineTo(0.046, -0.08);
  hole.closePath();
  for (const side of [0, Math.PI]) {
    const turn = new THREE.Group();
    const lock = new THREE.Group();
    lock.position.set(0, y0 + h * 0.5, depth / 2 + 0.035);
    lock.rotation.x = -0.32;
    turn.rotation.y = side;
    turn.add(lock);
    group.add(turn);
    add(crest(1.12, 0.045), rim, lock);
    add(crest(0.94, 0.05), dark, lock).userData.noStroke = true;
    add(crest(0.82, 0.058), enamel, lock).userData.noStroke = true;
    add(new THREE.ShapeGeometry(hole, 12).translate(0, 0, 0.0595), dark, lock);
  }
  strokeParts(group);
  // Like any door: it hides pickups behind it, and turns see-through over your ball and aim.
  for (const m of [gold, rim, enamel, dark]) seeThrough(markOccluder(m));
  // Its stroke fades with it, or it would show black through the faded crest.
  const stroke = seeThrough(outlineHullMaterial.clone());
  const fade = stroke.onBeforeCompile;
  stroke.onBeforeCompile = (shader) => {
    fade(shader);
    outlineHullMaterial.onBeforeCompile(shader);
  };
  stroke.customProgramCacheKey = () => 'gate-stroke';
  stroke.userData = {}; // (its own: disposed with the gate)
  group.traverse((o) => { if (o.material === outlineHullMaterial) o.material = stroke; });
  return group;
}

/** A square with round corners, `half` across each way and corner radius `r`, as [x, z] points. */
function roundSquare(half, r, n = 10) {
  const pts = [];
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= n; i++) {
      const a = (a0 + i / n) * (Math.PI / 2);
      pts.push([sx * (half - r) + Math.cos(a) * r, sz * (half - r) + Math.sin(a) * r]);
    }
  }
  return pts;
}

/**
 * The way out of the Palace: gold-edged steps going down (away from the
 * camera) into the dark, in a round-cornered frame of aubergine lacquer with
 * a gold lip and four studs. Centred on its tile. `outline` is where the
 * frame ends: the floor runs up to it (levelView).
 */
export function royalExit() {
  const X = CONFIG.render.stairs;
  const E = CONFIG.textures.palace.exit;
  const group = new THREE.Group();
  const outer = roundSquare(E.half, E.corner);
  const ring = (a, ra, b, rb, h) => {
    const shape = new THREE.Shape(roundSquare(a, ra).map(([x, z]) => new THREE.Vector2(x, z)));
    shape.holes.push(new THREE.Path(roundSquare(b, rb).reverse().map(([x, z]) => new THREE.Vector2(x, z))));
    // (Turned to lie flat, its thickness upward.)
    return new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);
  };
  const add = (geo, material) => {
    const m = new THREE.Mesh(geo, material);
    group.add(m);
    return m;
  };
  const r = (half) => Math.max(0.02, E.corner - (E.half - half)); // corners all round one centre
  const inner = E.half - E.width;
  const lip = inner + E.lip;
  add(ring(E.half, r(E.half), lip - 0.004, r(lip - 0.004), E.height), toonMaterial(E.lacquer));
  add(ring(lip, r(lip), inner, r(inner), E.height + 0.012), toonMaterial(P.gold));
  add(ring(lip - 0.007, r(lip - 0.007), inner + 0.007, r(inner + 0.007), E.height + 0.016), toonMaterial(P.goldLight)).userData.noStroke = true; // the light along it
  const at = E.half - E.corner * (1 - Math.SQRT1_2) - (E.width - E.lip) * 0.5 * Math.SQRT1_2;
  add(merged([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => new THREE.SphereGeometry(0.026, 12, 8).scale(1, 0.7, 1).translate(x * at, E.height, z * at))), toonMaterial(P.gold));
  strokeParts(group, 0.02);

  // The steps and the shaft, unlit, falling off into black (as levelView's stairs).
  const pos = [];
  const col = [];
  const quad = (a, b, c, d, near, far) => {
    for (const [p, k] of [[a, near], [b, near], [c, far], [a, near], [c, far], [d, far]]) {
      pos.push(...p);
      col.push(k.r, k.g, k.b);
    }
  };
  const tone = (hex, k) => new THREE.Color(hex).multiplyScalar(Math.max(0, k));
  const n = X.steps;
  const w = (2 * inner) / n;
  for (let i = 0; i < n; i++) {
    const y = -(i / n) * X.depth;
    const z = inner - i * w;
    const k = 1 - (i / n) * 1.2;
    const nose = z - w + E.nose; // each step's gold edge is its far one: that's the one you see
    quad([-inner, y, z], [inner, y, z], [inner, y, nose], [-inner, y, nose], tone(E.step, k * 0.45), tone(E.step, k));
    quad([-inner, y, nose], [inner, y, nose], [inner, y, z - w], [-inner, y, z - w], tone(P.gold, k), tone(P.goldLight, k));
  }
  const wall = roundSquare(inner, r(inner));
  wall.forEach(([x, z], i) => {
    const [x2, z2] = wall[(i + 1) % wall.length];
    quad([x, 0, z], [x2, 0, z2], [x2, -X.depth * 1.4, z2], [x, -X.depth * 1.4, z], tone(E.step, 0.3), tone(E.step, 0));
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  add(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  return { group, outline: outer };
}
