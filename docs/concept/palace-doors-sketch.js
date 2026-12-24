// Sketches for the Palace's doors and exit (docs/concept/palace-doors.jpg, palace-exits.jpg):
// overlays on a small Palace room, drawn with the game's own materials. Not
// part of the game. Bundle it as an IIFE and call sketch() in a page.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../../src/config.js';
import { parseLevel } from '../../src/level.js';
import { buildLevelView } from '../../src/render/levelView.js';
import { createLighting } from '../../src/render/lighting.js';
import { toonMaterial, strokeParts, setStrokeView } from '../../src/render/materials.js';
import { chestTexture } from '../../src/render/textures.js';
import { plateGold } from '../../src/render/palace.js';

const KEYS = CONFIG.colors.keys;
const H = CONFIG.render.wallHeight * 0.94;
const box = (sx, sy, sz, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
const wood = (c) => toonMaterial(c, { map: chestTexture() });
const gold = () => toonMaterial(0xffffff, { map: plateGold() });
const plain = (c) => toonMaterial(c);
const add = (g, geos, m, stroke = false) => {
  const o = new THREE.Mesh(Array.isArray(geos) ? mergeGeometries(geos.map((q) => (q.index ? q.toNonIndexed() : q))) : geos, m);
  if (!stroke) o.userData.noStroke = true;
  g.add(o);
  return o;
};
const key = (s) => {
  const k = new THREE.Shape();
  k.absarc(0, 0.02 * s, 0.028 * s, -0.9, Math.PI + 0.9, false);
  k.lineTo(-0.028 * s, -0.05 * s);
  k.lineTo(0.028 * s, -0.05 * s);
  return new THREE.ShapeGeometry(k, 10);
};
const DARK = 0x160a0c;
const tone = (c, k) => new THREE.Color(c).multiplyScalar(k);
const D = 0.28;
const F = D / 2;

const DOORS = {
  'A  Panelled walnut, lacquer panels': (c) => {
    const g = new THREE.Group();
    add(g, box(0.98, H, D, 0, H / 2), wood(0x6a3d26), true);
    for (const x of [-0.235, 0.235]) {
      add(g, box(0.36, 0.33, 0.02, x, 0.27, F), gold());
      add(g, box(0.3, 0.27, 0.03, x, 0.27, F), plain(c));
    }
    add(g, [box(0.98, 0.035, D + 0.03, 0, 0.018), box(0.98, 0.02, 0.05, 0, H, F - 0.02), box(0.98, 0.02, 0.05, 0, H, -F + 0.02)], gold());
    add(g, box(0.9, 0.018, 0.13, 0, H), plain(c)); // the colour again on top, for the game's high view
    add(g, box(0.012, H, 0.02, 0, H / 2, F), plain(DARK));
    add(g, box(0.13, 0.17, 0.05, 0, 0.27, F + 0.01), gold(), true);
    add(g, key(1).translate(0, 0.27, F + 0.037), plain(DARK));
    return g;
  },
  'B  Aubergine and gold, enamel crest': (c) => {
    const g = new THREE.Group();
    add(g, box(0.98, H, D, 0, H / 2), wood(0x642079), true);
    const straps = [];
    for (const y of [0.1, 0.42]) straps.push(box(0.98, 0.05, D + 0.03, 0, y));
    for (const x of [-0.44, 0.44]) straps.push(box(0.09, H + 0.02, D + 0.035, x, H / 2));
    add(g, straps, gold());
    const s = new THREE.Shape();
    s.moveTo(-0.19, 0.19);
    s.lineTo(0.19, 0.19);
    s.lineTo(0.19, -0.03);
    s.quadraticCurveTo(0.17, -0.16, 0, -0.23);
    s.quadraticCurveTo(-0.17, -0.16, -0.19, -0.03);
    s.closePath();
    const crest = (k, d) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).scale(k, k, 1);
    add(g, crest(1, 0.05).translate(0, 0.27, F), plain(0xdda332), true);
    add(g, crest(0.83, 0.06).translate(0, 0.275, F), plain(c));
    add(g, key(1.5).translate(0, 0.28, F + 0.063), plain(DARK));
    add(g, box(0.5, 0.02, 0.15, 0, H), gold());
    add(g, box(0.44, 0.03, 0.1, 0, H), plain(c));
    return g;
  },
  'C  All lacquer, gold trim': (c) => {
    const g = new THREE.Group();
    add(g, box(0.98, H, D, 0, H / 2), wood(c), true);
    const trim = [];
    for (const x of [-0.24, 0.24]) {
      for (const [w, h, dx, dy] of [[0.36, 0.022, 0, 0.16], [0.36, 0.022, 0, -0.16], [0.022, 0.34, 0.17, 0], [0.022, 0.34, -0.17, 0]]) trim.push(box(w, h, 0.02, x + dx, 0.27 + dy, F));
      for (const [w, d, dx, dz] of [[0.36, 0.02, 0, 0.07], [0.36, 0.02, 0, -0.07], [0.02, 0.16, 0.17, 0], [0.02, 0.16, -0.17, 0]]) trim.push(box(w, 0.015, d, x + dx, H, dz));
    }
    add(g, trim, gold());
    for (const x of [-0.24, 0.24]) add(g, box(0.3, 0.27, 0.012, x, 0.27, F), plain(tone(c, 0.72)));
    add(g, box(0.014, H, 0.02, 0, H / 2, F), plain(DARK));
    const round = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 24).rotateX(Math.PI / 2).translate(0, 0.27, F + 0.02);
    add(g, round, plain(0xdda332), true);
    add(g, key(1.2).translate(0, 0.27, F + 0.047), plain(DARK));
    return g;
  },
  'D  Gilded gate, jewel lock': (c) => {
    const g = new THREE.Group();
    const bars = [box(0.98, 0.05, 0.12, 0, 0.06), box(0.98, 0.05, 0.12, 0, H - 0.05)];
    for (let i = 0; i < 9; i++) if (Math.abs(i - 4) > 0) bars.push(new THREE.CylinderGeometry(0.02, 0.02, H, 8).translate(-0.44 + i * 0.11, H / 2, 0), new THREE.ConeGeometry(0.035, 0.09, 8).translate(-0.44 + i * 0.11, H + 0.04, 0));
    add(g, bars, gold(), true);
    add(g, new THREE.CylinderGeometry(0.21, 0.21, 0.1, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8).translate(0, 0.3, 0.05), plain(0xdda332), true);
    const gem = new THREE.OctahedronGeometry(0.17, 1).scale(1, 1, 0.6).translate(0, 0.3, 0.09);
    const m = plain(c);
    m.flatShading = true;
    add(g, gem, m);
    return g;
  },
};

const STONE = 0xd3c6b5;
const ring = (inner, w, h, y) => [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([x, z]) => (x ? box(w, h, 2 * inner + 2 * w, x * (inner + w / 2), y) : box(2 * inner, h, w, 0, y, z * (inner + w / 2))));
const EXITS = {
  '1  Limestone surround, gold edge': () => {
    const g = new THREE.Group();
    add(g, ring(0.39, 0.105, 0.07, 0.035), plain(STONE), true);
    add(g, ring(0.375, 0.022, 0.085, 0.043), gold());
    return g;
  },
  '2  Trapdoor of walnut and gold': () => {
    const g = new THREE.Group();
    add(g, ring(0.39, 0.06, 0.05, 0.025), gold(), true);
    for (const x of [-1, 1]) {
      const leaf = new THREE.Group();
      add(leaf, box(0.4, 0.04, 0.8, 0.2, 0.02), wood(0x6a3d26), true);
      add(leaf, [box(0.4, 0.05, 0.06, 0.2, 0.02, 0.26), box(0.4, 0.05, 0.06, 0.2, 0.02, -0.26), box(0.05, 0.05, 0.8, 0.385, 0.02)], gold());
      leaf.rotation.z = 1.28;
      leaf.position.y = 0.03;
      const side = new THREE.Group();
      side.add(leaf);
      side.position.x = x * 0.46;
      if (x < 0) side.rotation.y = Math.PI;
      // (Both open away from the stairs, nearly upright.)
      g.add(side);
    }
    return g;
  },
  '3  Round well, gold rim': () => {
    const g = new THREE.Group();
    const s = new THREE.Shape();
    s.moveTo(-0.49, -0.49);
    s.lineTo(0.49, -0.49);
    s.lineTo(0.49, 0.49);
    s.lineTo(-0.49, 0.49);
    s.closePath();
    s.holes.push(new THREE.Path().absarc(0, 0, 0.385, 0, Math.PI * 2));
    add(g, new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2), plain(STONE), true);
    add(g, new THREE.TorusGeometry(0.39, 0.024, 8, 48).rotateX(Math.PI / 2).translate(0, 0.065, 0), gold());
    return g;
  },
};

const studio = () => {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setClearColor(0x201917);
  const shot = (grid, place, w, h, look, dist) => {
    const level = parseLevel(`${grid}\ntheme: palace`, 'sketch');
    const scene = new THREE.Scene();
    scene.add(buildLevelView(level));
    const lights = createLighting(scene);
    lights.setAmbient(0.9, [1.06, 0.98, 0.94]);
    lights.setTorch({ gain: [1.75, 1.35, 0.6], pools: 0.4, light: 0xffcf85 });
    lights.update(0, { x: look[0], z: look[2] + 1.6, vx: 0, vz: 0, radius: 0.3 }, [], [], [], []);
    place(scene);
    scene.traverse((o) => o.isGroup && o.userData.stroke && strokeParts(o));
    r.setSize(w, h, false);
    setStrokeView(w / 1.6, h / 1.6);
    const cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 100);
    const el = 0.98; // about the game's angle
    cam.position.set(look[0], dist * Math.sin(el), look[2] + dist * Math.cos(el));
    cam.lookAt(look[0], 0.2, look[2]);
    r.render(scene, cam);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(r.domElement, 0, 0);
    return c;
  };
  return shot;
};

window.sketch = () => {
  const shot = studio();
  const doorGrid = '4#########\n#.......X#\n##.#.#.###\n#........#\n#.S......#\n##########';
  const exitGrid = '4#######\n###X####\n#......#\n#.S....#\n########';
  const [W, HH] = [860, 400];
  const sheet = document.createElement('canvas');
  sheet.width = 1760;
  sheet.height = 1590;
  const g = sheet.getContext('2d');
  g.fillStyle = '#16151a';
  g.fillRect(0, 0, sheet.width, sheet.height);
  const label = (t, x, y) => {
    g.fillStyle = '#efe6d2';
    g.font = '600 26px system-ui, sans-serif';
    g.fillText(t, x, y);
  };
  Object.entries(DOORS).forEach(([name, make], i) => {
    const x = 15 + (i % 2) * (W + 10);
    const y = 45 + Math.floor(i / 2) * (HH + 55);
    const place = (scene) => ['red', 'blue', 'yellow'].forEach((k, n) => {
      const d = make(KEYS[k]);
      d.userData.stroke = true;
      d.position.set(2.5 + n * 2, 0, 2.5);
      scene.add(d);
    });
    label(name, x, y - 12);
    const c = shot(doorGrid, place, W, HH, [4.5, 0, 2.7], 6.4);
    g.drawImage(c, x, y);
    g.drawImage(c, 0, 60, W, 300, x + W - 268, y + HH - 98, 260, 91); // about phone size
    g.strokeStyle = '#efe6d2';
    g.strokeRect(x + W - 268, y + HH - 98, 260, 91);
  });
  Object.entries(EXITS).forEach(([name, make], i) => {
    const x = 15 + i * 580;
    const y = 45 + 2 * (HH + 55) + 10;
    label(name, x, y - 12);
    const c = shot(exitGrid, (scene) => {
      const e = make();
      e.userData.stroke = true;
      e.position.set(3.5, 0, 1.5);
      scene.add(e);
    }, 570, 560, [3.5, 0, 1.75], 5.2);
    g.drawImage(c, x, y);
    g.drawImage(c, 135, 60, 300, 300, x + 462, y + 452, 100, 100);
    g.strokeRect(x + 462, y + 452, 100, 100);
  });
  return sheet.toDataURL('image/jpeg', 0.92);
};

// Second round (palace-exits.jpg): gold and dark, no pale stone.
const S = CONFIG.render.stairs;
/** The steps again, over the game's own, in a colour of their own, falling into the dark; `nose` edges each. */
const steps = (g, color, nose, glow = 0) => {
  for (let i = 0; i < S.steps; i++) {
    const w = S.opening / S.steps;
    const y = -(i / S.steps) * S.depth;
    const z = S.opening / 2 - (i + 0.5) * w;
    const k = Math.max(0, 1 - (i / S.steps) * 1.25);
    const lit = new THREE.MeshBasicMaterial({ color: glow ? new THREE.Color(color).lerp(new THREE.Color(glow), i / S.steps) : tone(color, k) });
    add(g, box(S.opening, 0.004, w, 0, y + 0.004, z), lit);
    if (nose) add(g, box(S.opening, 0.012, 0.024, 0, y + 0.006, z - w / 2 + 0.012), new THREE.MeshBasicMaterial({ color: tone(nose, glow ? 1 : Math.max(0.04, k)) }));
  }
};
const bed = (g, c = 0x2c1a12) => add(g, ring(0.39, 0.108, 0.04, 0.02), wood(c), true);
const studs = (g, at, r) => add(g, [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => new THREE.SphereGeometry(r, 12, 8).scale(1, 0.7, 1).translate(x * at, 0.085, z * at)), plain(0xc98f28), true);
const EXITS2 = {
  '1  Broad gold frame': () => {
    const g = new THREE.Group();
    bed(g);
    add(g, ring(0.385, 0.085, 0.075, 0.04), gold(), true);
    add(g, ring(0.42, 0.012, 0.08, 0.042), plain(0x8a4f14));
    studs(g, 0.43, 0.04);
    steps(g, 0x7a4a2c, 0);
    return g;
  },
  '2  Walnut curb, twin gold inlay': () => {
    const g = new THREE.Group();
    add(g, ring(0.385, 0.11, 0.07, 0.035), wood(0x4a2a1a), true);
    add(g, ring(0.385, 0.02, 0.08, 0.04), gold());
    add(g, ring(0.44, 0.02, 0.08, 0.04), gold());
    steps(g, 0x7a4a2c, 0xdda332);
    return g;
  },
  '3  Aubergine lacquer, gold-edged steps': () => {
    const g = new THREE.Group();
    add(g, ring(0.385, 0.11, 0.07, 0.035), plain(0x5f1a6e), true);
    add(g, ring(0.385, 0.028, 0.085, 0.042), gold());
    studs(g, 0.445, 0.03);
    steps(g, 0x6a1f5f, 0xe6b040);
    return g;
  },
  '4  Gold frame, candlelight from below': () => {
    const g = new THREE.Group();
    bed(g);
    add(g, ring(0.385, 0.07, 0.075, 0.04), gold(), true);
    steps(g, 0x4a2816, 0xffd070, 0xc07a24);
    return g;
  },
};
window.sketchExits = () => {
  const shot = studio();
  const grid = '4#######\n###X####\n#......#\n#.S....#\n########';
  const sheet = document.createElement('canvas');
  sheet.width = 1500;
  sheet.height = 1130;
  const g = sheet.getContext('2d');
  g.fillStyle = '#16151a';
  g.fillRect(0, 0, sheet.width, sheet.height);
  g.strokeStyle = '#efe6d2';
  Object.entries(EXITS2).forEach(([name, make], i) => {
    const x = 15 + (i % 2) * 740;
    const y = 50 + Math.floor(i / 2) * 545;
    g.fillStyle = '#efe6d2';
    g.font = '600 26px system-ui, sans-serif';
    g.fillText(name, x, y - 13);
    const c = shot(grid, (scene) => {
      const e = make();
      e.userData.stroke = true;
      e.position.set(3.5, 0, 1.5);
      scene.add(e);
    }, 730, 480, [3.5, 0, 1.65], 4.3);
    g.drawImage(c, x, y);
    g.drawImage(c, 185, 30, 360, 360, x + 620, y + 370, 100, 100);
    g.strokeRect(x + 620, y + 370, 100, 100);
  });
  return sheet.toDataURL('image/jpeg', 0.92);
};
