// Builds the static level geometry: the floor, short extruded walls and exit
// tiles. Colours are baked per face (flat, like the mockup), then lit only by
// the light pools (lighting.js).
// Doors aren't part of it: doorsView draws them, so they can open.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { tileAt, isHazard } from '../level.js';
import { cornerFill, cornerGeometry, cornerArc, roundedTile } from '../hazardShape.js';
import { loopPolygons, insideWall } from '../wallGeometry.js';
import { outlineLineMaterial, markOccluder, seeThrough } from './materials.js';
import { litByPools } from './lighting.js';
import { stoneSurface, cornerShade, setCornerShade, setSurfaceTheme, setLevelMaps, lavaTexture } from './textures.js';
import { themeOf } from './themes.js';
import { wallOutlines } from './wallOutlines.js';
import { markGlow, GLOW_LAYER } from './bloom.js';
import portalBlueUrl from '../textures/portal-blue.jpg?inline';
import portalGreenUrl from '../textures/portal-green.jpg?inline';

// The colours of the level being built: its theme's (themes.js), set by buildLevelView.
let C = themeOf('dungeon').colors;
let sidePeriod = 0; // tiles a patterned side texture (wallpaper) repeats in, or 0 (a theme's surfaces.sidePeriod)
const W = CONFIG.walls;

function pushQuad(pos, col, a, b, c, d, color) {
  // Two triangles a-b-c, a-c-d, wound counter-clockwise seen from outside.
  for (const v of [a, b, c, a, c, d]) pos.push(v[0], v[1], v[2]);
  for (let i = 0; i < 6; i++) col.push(color.r, color.g, color.b);
}

/** Floor triangles (lists of {x, z} points), each turned to face up. */
function pushTris(pos, col, tris, color) {
  for (const tri of tris) {
    for (const v of upward(tri)) pos.push(v.x, 0, v.z);
    for (let i = 0; i < 3; i++) col.push(color.r, color.g, color.b);
  }
}

// Flagstones and corner shading (textures.js), lit by the light pools.
const flatMaterial = litByPools(stoneSurface(new THREE.MeshBasicMaterial({ vertexColors: true }), 'floor'));
// See-through where it hides the hero or the aim path. Walls then draw in the
// transparent pass: after the ground marks (aim path, rings) so those show
// through, before the pickup x-ray (renderOrder 10), which needs their depth.
const wallMaterial = litByPools(stoneSurface(seeThrough(markOccluder(new THREE.MeshBasicMaterial({ vertexColors: true }))), 'wall'));
const WALL_ORDER = 5;
// A theme's own rough rock in the walls' place (maps.rock: the Caverns).
const rockMaterial = litByPools(stoneSurface(seeThrough(markOccluder(new THREE.MeshBasicMaterial({ vertexColors: true }))), 'rock'));
// Half-walls: the same, but their sides can show another part of the side
// texture (a theme's halfOffset: the meadow's grass fringe on top).
const halfWallMaterial = litByPools(stoneSurface(seeThrough(markOccluder(new THREE.MeshBasicMaterial({ vertexColors: true }))), 'half'));

function meshFrom(pos, col, material = flatMaterial) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(geo, material);
}

/**
 * The exit (design doc: The exit): a stairway down into the dark. A square
 * opening framed in stone blocks, and steps going down the table (away from
 * the camera) into the dark, the shaft's walls fading to black.
 * Only the look: the whole tile is still the exit.
 */
function stairsExit(col, row) {
  const X = CONFIG.render.stairs;
  const pos = [];
  const cols = [];
  const lit = new THREE.Color(X.light);
  const black = new THREE.Color(0x000000);
  const shade = (k) => new THREE.Color().lerpColors(lit, black, Math.min(1, k));
  const h = X.opening / 2;
  const cx = col + 0.5;
  const cz = row + 0.5;
  const x0 = cx - h;
  const x1 = cx + h;
  const z0 = cz - h; // far (north) edge
  const z1 = cz + h; // near (south) edge
  const D = X.depth;
  const n = X.steps;
  // The steps: from the near edge at floor level, down toward the far edge.
  // Each tread is lit at its front edge (nearest you) and shaded at its back,
  // under the next riser, so the steps read as steps; deeper steps fall off
  // into black.
  const banded = (a, b, c, d, front, back) => {
    const v0 = pos.length / 3;
    pushQuad(pos, cols, a, b, c, d, front);
    // pushQuad lays a, b, c, a, c, d: the back corners (c, d) are vertices 2, 4 and 5.
    for (const k of [2, 4, 5]) cols.splice((v0 + k) * 3, 3, back.r, back.g, back.b);
  };
  for (let i = 0; i < n; i++) {
    const za = z1 - (i / n) * (z1 - z0);
    const zb = z1 - ((i + 1) / n) * (z1 - z0);
    // The first tread at floor level: the stairs must be shallower than the
    // camera looks down, or the near rim hides every step after the first.
    const y = -(i / n) * D;
    const k = (i / n) ** 0.8 * 1.15;
    const front = shade(k);
    banded([x0, y, za], [x1, y, za], [x1, y, zb], [x0, y, zb], front, front.clone().multiplyScalar(0.35)); // tread
    banded([x0, y, za], [x1, y, za], [x1, y + D / n, za], [x0, y + D / n, za], front.clone().multiplyScalar(0.3), shade(k - 0.1).multiplyScalar(0.5)); // riser
  }
  // The shaft's sides and back, darkening downward.
  const wall = (a, b) => banded([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], -D * 1.4, b[1]], [a[0], -D * 1.4, a[1]], shade(0.97).multiplyScalar(0.4), shade(1));
  wall([x0, z1], [x0, z0]);
  wall([x1, z0], [x1, z1]);
  wall([x0, z0], [x1, z0]);
  const shaft = meshFrom(pos, cols, holeMaterial);
  // The frame: four stone blocks round the opening, standing a little proud of the floor.
  const frame = [];
  const fcol = [];
  // Dark stone like the half-walls' tops, so it sits in the floor's palette.
  const stone = new THREE.Color(CONFIG.colors.halfWallTop).multiplyScalar(X.frameShade); // (the stone stairs in every theme)
  const side = new THREE.Color(CONFIG.colors.wallBack).multiplyScalar(X.frameShade * 0.8);
  const f = X.frame;
  const t = X.frameHeight;
  const block = (ax, az, bx, bz) => {
    pushQuad(frame, fcol, [ax, t, bz], [bx, t, bz], [bx, t, az], [ax, t, az], stone);
    pushQuad(frame, fcol, [ax, 0, bz], [bx, 0, bz], [bx, t, bz], [ax, t, bz], side);
    pushQuad(frame, fcol, [bx, 0, az], [ax, 0, az], [ax, t, az], [bx, t, az], side);
    pushQuad(frame, fcol, [bx, 0, bz], [bx, 0, az], [bx, t, az], [bx, t, bz], side);
    pushQuad(frame, fcol, [ax, 0, az], [ax, 0, bz], [ax, t, bz], [ax, t, az], side);
  };
  block(x0 - f, z0 - f, x1 + f, z0); // far
  block(x0 - f, z1, x1 + f, z1 + f); // near
  block(x0 - f, z0, x0, z1); // left
  block(x1, z0, x1 + f, z1); // right
  const group = new THREE.Group();
  group.add(shaft, meshFrom(frame, fcol, flatMaterial));
  return group;
}

// Holes: pits and lava, sunk below the floor. Their walls are unlit vertex
// colours fading down into the dark; lava has a glowing floor (and the
// lighting adds a glow around it).
const holeMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
holeMaterial.userData.keep = true; // shared: never disposed (dispose.js)
// Lava: crust plates and molten seams (textures.js), churning: its texture
// laid by world position, wobbled by slow waves that drift, and pulsing a
// little brighter and dimmer (tickLevelView keeps its time).
const lavaUniforms = { uLava: { value: null }, uTime: { value: 0 }, uGlow: { value: 1 }, uBloom: { value: 1 } };
const lavaMaterials = {};
function getLavaMaterial(glowOnly = false) {
  if (lavaMaterials[glowOnly]) return lavaMaterials[glowOnly];
  lavaUniforms.uLava.value = lavaTexture();
  lavaUniforms.uGlow.value = CONFIG.render.bloom.lavaGlow;
  lavaUniforms.uBloom.value = CONFIG.render.bloom.lavaBloom;
  const lavaMaterial = new THREE.ShaderMaterial({
    uniforms: lavaUniforms,
    defines: glowOnly ? { GLOW_ONLY: 1 } : {},
    vertexShader: `varying vec2 vXZ;
void main() {
  vXZ = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `uniform sampler2D uLava;
uniform float uTime;
uniform float uGlow;
uniform float uBloom;
varying vec2 vXZ;
void main() {
  vec2 uv = vXZ / 13.6; // (the texture spans 13.6 tiles, so it repeats only across big lava fields)
  // Slow drifting waves bend the plates and seams, so it churns.
  uv += 0.0025 * vec2(sin(uv.y * 20.0 + uTime * 0.7), cos(uv.x * 16.0 - uTime * 0.55)); // (gently: crust is stiff)
  uv += vec2(uTime * 0.003, uTime * 0.002);
  vec3 col = texture2D(uLava, uv).rgb;
  // A gentle pulse, out of step across the pool.
  col *= 0.92 + 0.1 * sin(uTime * 2.2 + vXZ.x * 1.3 + vXZ.y * 0.9);
  // The molten seams shine past white (the crust doesn't), so they bloom.
  float hot = smoothstep(0.35, 0.8, dot(col, vec3(0.3, 0.59, 0.11)));
  col *= 1.0 + (uGlow - 1.0) * hot;
  #ifdef GLOW_ONLY
  col *= hot * uBloom; // (how much of it feeds the bloom: render.bloom.lavaBloom)
  #endif
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
  });
  return (lavaMaterials[glowOnly] = lavaMaterial);
}
function addHoles(group, level) {
  const R = CONFIG.render;
  const pos = [];
  const col = [];
  const lava = [];
  const black = new THREE.Color(0x000000);
  const pitTop = new THREE.Color(CONFIG.colors.pitRim);
  const lavaTop = new THREE.Color(CONFIG.colors.lavaRim);
  const lavaLow = new THREE.Color(CONFIG.colors.lava).multiplyScalar(0.45);
  const look = (t) => (t === 'lava' ? { depth: R.lavaDepth, top: lavaTop, bottom: lavaLow } : { depth: R.pitDepth, top: pitTop, bottom: black });
  const wall = (a, b, depth, top, bottom) => {
    // A side from the floor's edge a-b straight down to depth: top colour at the rim.
    for (const v of [[a, 0], [b, 0], [b, -depth], [a, 0], [b, -depth], [a, -depth]]) pos.push(v[0][0], v[1], v[0][1]);
    for (const y of [0, 0, 1, 0, 1, 1]) {
      const c = y ? bottom : top;
      col.push(c.r, c.g, c.b);
    }
  };
  // The hole's floor (lava glows; a pit's is black), as a fan of triangles.
  const bottom = (t, pts, depth, from = null) => {
    const tris = from ? fanFrom(from, pts) : fanCentred(pts);
    const out = t === 'lava' ? lava : pos;
    for (const tri of tris) {
      for (const v of upward(tri)) out.push(v.x, -depth, v.z);
      if (t !== 'lava') for (let i = 0; i < 3; i++) col.push(0, 0, 0);
    }
  };
  const arcWall = (pts, l) => {
    for (let k = 0; k + 1 < pts.length; k++) wall([pts[k].x, pts[k].z], [pts[k + 1].x, pts[k + 1].z], l.depth, l.top, l.bottom);
  };
  // Edges: [neighbour step, from corner, to corner] round the tile.
  const EDGES = [[0, -1, 0, 1], [1, 0, 1, 2], [0, 1, 2, 3], [-1, 0, 3, 0]];
  const rHole = level.holeRadius ?? 0;
  for (let row = 0; row < level.height; row++) {
    for (let c = 0; c < level.width; c++) {
      const t = tileAt(level, c, row);
      if (!isHazard(t)) {
        // A floor tile's corner rounded off into a hole: the hole fills it (a fillet).
        if (!level.holeCorners) continue;
        for (let i = 0; i < 4; i++) {
          const fill = cornerFill(level, c, row, i);
          if (!fill || fill === 'floor') continue;
          const { pts, px, pz } = cornerArc(level, c, row, i, HOLE_CHORDS);
          const l = look(fill);
          bottom(fill, pts, l.depth, { x: px, z: pz });
          arcWall(pts, l);
        }
        continue;
      }
      const l = look(t);
      const floorCorner = (i) => cornerFill(level, c, row, i) === 'floor';
      // Its floor: the tile, with corners sticking out into the floor rounded off.
      bottom(t, roundedTile(level, c, row, floorCorner, HOLE_CHORDS), l.depth);
      // A side wherever the neighbour isn't the same kind of hole, trimmed
      // where a corner curves (this tile's, or a fillet in the floor tile
      // across the edge), and a curved side round each rounded corner.
      for (const [dx, dz, i, j] of EDGES) {
        if (tileAt(level, c + dx, row + dz) === t) continue;
        const a = cornerGeometry(level, c, row, i);
        const b = cornerGeometry(level, c, row, j);
        const ux = Math.sign(b.px - a.px);
        const uz = Math.sign(b.pz - a.pz);
        const trimmed = (k, g) => floorCorner(k) || filletAcross(level, c + dx, row + dz, g.px, g.pz);
        const ta = trimmed(i, a) ? rHole : 0;
        const tb = trimmed(j, b) ? rHole : 0;
        wall([a.px + ux * ta, a.pz + uz * ta], [b.px - ux * tb, b.pz - uz * tb], l.depth, l.top, l.bottom);
      }
      for (let i = 0; i < 4; i++) if (floorCorner(i)) arcWall(cornerArc(level, c, row, i, HOLE_CHORDS).pts, l);
    }
  }
  if (pos.length) group.add(meshFrom(pos, col, holeMaterial));
  if (lava.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(lava, 3));
    const pool = new THREE.Mesh(geo, getLavaMaterial());
    pool.userData.noOcclude = true; // (its glow copy lies exactly on it)
    group.add(pool);
    // Only its molten seams glow (the bloom): a copy drawn only in the glow
    // pass, the crust black. (The whole pool glowing washed the board orange.)
    const glow = new THREE.Mesh(geo, getLavaMaterial(true));
    glow.layers.set(GLOW_LAYER);
    group.add(glow);
  }
}

// Rounded holes (hazardShape.js): chords per rounded corner.
const HOLE_CHORDS = 8;

/** Is the corner of floor tile (col, row) at grid point (px, pz) a fillet (rounded off into a hole)? */
function filletAcross(level, col, row, px, pz) {
  for (let i = 0; i < 4; i++) {
    const g = cornerGeometry(level, col, row, i);
    if (g.px === px && g.pz === pz) {
      const fill = cornerFill(level, col, row, i);
      return !!fill && fill !== 'floor';
    }
  }
  return false;
}

/** Triangles fanning a convex polygon from its centre. */
function fanCentred(pts) {
  const m = { x: 0, z: 0 };
  for (const p of pts) {
    m.x += p.x / pts.length;
    m.z += p.z / pts.length;
  }
  return pts.map((p, k) => [m, p, pts[(k + 1) % pts.length]]);
}

/** Triangles fanning from point `o` along the chain `pts` (a rounded-off corner: o is the corner). */
function fanFrom(o, pts) {
  const tris = [];
  for (let k = 0; k + 1 < pts.length; k++) tris.push([o, pts[k], pts[k + 1]]);
  return tris;
}

/** A triangle's points ordered so it faces up (+y), as the floor's quads do. */
function upward([a, b, c]) {
  const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
  return ny >= 0 ? [a, b, c] : [a, c, b];
}

/**
 * Half-walls: low blocks, one course of stone high (half a wall), coloured
 * and lit like the walls. A side only where the neighbour isn't solid.
 */
// The surround's own material: the wall tops' stonework and light pools,
// without the see-through fade (it never stands between you and the camera).
const borderMaterial = litByPools(stoneSurface(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'wall'));

/**
 * The dungeon goes on past the level: rings of wall-top brickwork round its
 * outline, each a tile wide and a step darker than the one inside it
 * (render.borderRings, borderFade), so the level fades into the dark
 * instead of stopping at a hard edge over black.
 */
function addBorderRings(group, level, h, fade, end = null) {
  const R = CONFIG.render;
  const pos = [];
  const col = [];
  const top = new THREE.Color(C.wallTop);
  const c = new THREE.Color();
  const W = level.width;
  const H = level.height;
  const quad = (x0, z0, x1, z1) => pushQuad(pos, col, [x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], c);
  // Toward a theme's ringEnd (its background) the fade is smooth: each ring
  // four trapezoids, shaded from its inner edge to its outer one.
  const at = (k) => new THREE.Color().copy(top).lerp(end, 1 - fade ** k);
  const slope = (p, q, r, s, near, far) => {
    // p, q on the inner edge; r, s on the outer one.
    for (const [[x, z], c] of [[p, near], [q, near], [r, far], [p, near], [r, far], [s, far]]) {
      pos.push(x, h, z);
      col.push(c.r, c.g, c.b);
    }
  };
  for (let k = 1; k <= R.borderRings; k++) {
    const i = k - 1; // the ring inside this one reaches this far out
    if (end) {
      const inner = [[-i, -i], [W + i, -i], [W + i, H + i], [-i, H + i]];
      const outer = [[-k, -k], [W + k, -k], [W + k, H + k], [-k, H + k]];
      for (let e = 0; e < 4; e++) slope(inner[e], inner[(e + 1) % 4], outer[(e + 1) % 4], outer[e], at(i), at(k));
      continue;
    }
    c.copy(top).multiplyScalar(fade ** k);
    quad(-k, -k, W + k, -i); // north
    quad(-k, H + i, W + k, H + k); // south
    quad(-k, -i, -i, H + i); // west
    quad(W + i, -i, W + k, H + i); // east
  }
  const mesh = meshFrom(pos, col, borderMaterial);
  group.add(mesh);
}

function addHalfWalls(group, level, bed = 1) {
  const h = CONFIG.render.wallHeight * CONFIG.render.halfWallShare * bed;
  if (level.geometry) {
    // Rounded: the outline of walls and half-walls together, extruded low,
    // keeping only what's outside the full walls (so its faces don't fight
    // theirs): half-walls round where walls do and blend into the walls they join.
    if (level.solidGeometry !== level.geometry) addOutlineWalls(group, level, h, level.solidGeometry, true);
    return;
  }
  const pos = [];
  const col = [];
  const top = new THREE.Color(C.halfWallTop); // darker than a full wall's top, nearer the floor
  const front = new THREE.Color(C.wallFront);
  const side = new THREE.Color(C.wallSide);
  const back = new THREE.Color(C.wallBack);
  const open = (c, r) => !['half', 'wall'].includes(tileAt(level, c, r));
  for (let row = 0; row < level.height; row++) {
    for (let c = 0; c < level.width; c++) {
      if (tileAt(level, c, row) !== 'half') continue;
      const x0 = c, x1 = c + 1, z0 = row, z1 = row + 1;
      pushQuad(pos, col, [x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], top);
      if (open(c, row + 1)) pushQuad(pos, col, [x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1], front);
      if (open(c, row - 1)) pushQuad(pos, col, [x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0], back);
      if (open(c + 1, row)) pushQuad(pos, col, [x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1], side);
      if (open(c - 1, row)) pushQuad(pos, col, [x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0], back);
    }
  }
  if (!pos.length) return;
  const mesh = meshFrom(pos, col, halfWallMaterial);
  mesh.renderOrder = WALL_ORDER;
  group.add(mesh);
  if (CONFIG.render.wallOutlines) group.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), outlineLineMaterial));
}

/** A divot (a shaded dish) or a bump (a lit mound) drawn on its floor tile. */
let slopeTextures = null;
function slopeDecal(kind, col, row) {
  if (!slopeTextures) {
    const make = (draw) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      draw(c.getContext('2d'));
      return new THREE.CanvasTexture(c);
    };
    slopeTextures = {
      // Dark in the middle, lit on the far rim: a dip.
      divot: make((g) => {
        const grad = g.createRadialGradient(64, 58, 4, 64, 64, 62);
        grad.addColorStop(0, 'rgba(0,0,0,0.55)');
        grad.addColorStop(0.75, 'rgba(0,0,0,0.18)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
        g.strokeStyle = 'rgba(255,255,255,0.18)';
        g.lineWidth = 4;
        g.beginPath();
        g.arc(64, 64, 52, Math.PI * 0.15, Math.PI * 0.85);
        g.stroke();
      }),
      // Lit on top, shadowed round its base: a rise.
      bump: make((g) => {
        const grad = g.createRadialGradient(60, 56, 2, 64, 64, 62);
        grad.addColorStop(0, 'rgba(255,255,255,0.4)');
        grad.addColorStop(0.55, 'rgba(255,255,255,0.1)');
        grad.addColorStop(0.85, 'rgba(0,0,0,0.25)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
      }),
    };
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: slopeTextures[kind], transparent: true, depthWrite: false }),
  );
  mesh.position.set(col + 0.5, 0.004, row + 0.5);
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * An arrow tile: a dark inset plate, and over it two chevrons pointing the
 * tile's way, glowing (additive) and drifting slowly along it
 * (render.boost). Every arrow tile shares one scrolling texture, so a run
 * of them flows as one; tickLevelView moves it.
 */
let boostTextures = null;
function boostDecal(kind, col, row) {
  const B = CONFIG.render.boost;
  if (!boostTextures) {
    const make = (draw) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      draw(c.getContext('2d'));
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const plate = make((g) => {
      g.fillStyle = `rgba(0,0,0,${B.plate})`;
      g.beginPath();
      g.roundRect(7, 7, 114, 114, 18);
      g.fill();
    });
    // Two chevrons a tile, pointing to the canvas's top (north, before turning); it tiles seamlessly up and down.
    const chevrons = make((g) => {
      g.strokeStyle = `#${B.color.toString(16).padStart(6, '0')}`;
      g.lineWidth = 13;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (const y of [16, 80]) {
        g.beginPath();
        g.moveTo(30, y + 30);
        g.lineTo(64, y);
        g.lineTo(98, y + 30);
        g.stroke();
      }
    });
    chevrons.wrapT = THREE.RepeatWrapping;
    boostTextures = { plate, chevrons };
  }
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const tile = new THREE.Group();
  const plate = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: boostTextures.plate, transparent: true, depthWrite: false }));
  plate.position.y = 0.004;
  plate.renderOrder = 1;
  // (Its colour past white, so the chevrons bloom: render.bloom.chevronGlow.)
  const glow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: boostTextures.chevrons, color: new THREE.Color().setScalar(CONFIG.render.bloom.chevronGlow), transparent: true, opacity: B.opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.y = 0.006;
  glow.renderOrder = 1;
  tile.add(plate, markGlow(glow));
  tile.position.set(col + 0.5, 0, row + 0.5);
  tile.rotation.y = { boostN: 0, boostE: -Math.PI / 2, boostS: Math.PI, boostW: Math.PI / 2 }[kind];
  return tile;
}

/**
 * A portal (design doc: Portals): a swirling disc of its colour (your swirl
 * pictures), its middle turning faster than its rim so it reads as draining
 * away, a dark eye at the centre, and a glowing ring round it (which blooms).
 * Two layers of the same picture: the rim's, turning slowly, and a zoomed-in
 * one turning faster toward the middle (blended by radius), so the inside
 * outpaces the outside without the picture winding itself into a smear.
 */
let portalTextures = null;
function portalDecal(p) {
  const P = CONFIG.render.portal;
  if (!portalTextures) {
    const load = (url) => {
      const t = new THREE.TextureLoader().load(url);
      t.colorSpace = THREE.SRGBColorSpace;
      t.userData.keep = true; // shared by every level's portals: never disposed (dispose.js)
      return t;
    };
    portalTextures = { blue: load(portalBlueUrl), green: load(portalGreenUrl) };
  }
  const group = new THREE.Group();
  group.position.set(p.col + 0.5, 0.012, p.row + 0.5);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(P.radius, 48).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { uMap: { value: portalTextures[p.color] }, uTime: lavaUniforms.uTime, uSpin: { value: P.spin }, uInner: { value: P.innerSpin }, uPhase: { value: Math.random() * 10 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform sampler2D uMap; uniform float uTime, uSpin, uInner, uPhase;
        varying vec2 vUv;
        vec2 turn(vec2 q, float a) { float c = cos(a), s = sin(a); return vec2(c * q.x - s * q.y, s * q.x + c * q.y); }
        void main() {
          vec2 q = vUv - 0.5;
          float r = length(q) * 2.0; // 0 at the middle, 1 at the rim
          if (r > 1.0) discard;
          float t = uTime + uPhase;
          vec3 outer = texture2D(uMap, turn(q, -t * uSpin) + 0.5).rgb;
          vec3 inner = texture2D(uMap, turn(q * 0.55, -t * uSpin * uInner) + 0.5).rgb;
          vec3 col = mix(inner, outer, smoothstep(0.15, 0.85, r));
          col *= mix(0.15, 1.0, smoothstep(0.0, 0.45, r)); // the dark eye
          float edge = 1.0 - smoothstep(0.9, 1.0, r);
          gl_FragColor = vec4(col, edge);
          #include <colorspace_fragment>
        }`,
    }),
  );
  disc.renderOrder = 1;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(P.radius * 0.93, P.radius * 1.06, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(CONFIG.colors.portals[p.color]).multiplyScalar(P.ringGlow), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  ring.position.y = 0.002;
  ring.renderOrder = 1;
  group.add(disc, markGlow(ring));
  return group;
}

/** Per frame: the arrow tiles' chevrons drift along their arrows. */
export function tickLevelView(dt) {
  lavaUniforms.uTime.value += dt;
  if (boostTextures) boostTextures.chevrons.offset.y = (boostTextures.chevrons.offset.y - CONFIG.render.boost.scroll * dt) % 1;
}

export function buildLevelView(level) {
  const group = new THREE.Group();
  // The level's theme: its surfaces and colours.
  const theme = themeOf(level.theme);
  const h = CONFIG.render.wallHeight * (theme.bed ?? 1);
  C = theme.colors;
  sidePeriod = theme.surfaces.sidePeriod ?? 0;
  setSurfaceTheme(theme.surfaces);
  // A theme can lay this level's wall tops (and what grows by its walls) to fit its outlines.
  const lines = theme.levelMaps && wallOutlines(level);
  const maps = lines ? theme.levelMaps(level, lines.walls, lines.solids) : null;
  setLevelMaps(maps);
  if (maps?.rock) {
    const { rock, ground } = maps.rock;
    const rocks = meshFrom(rock.pos, rock.col, rockMaterial);
    rocks.geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(rock.side, 2));
    rocks.renderOrder = WALL_ORDER - 0.5; // (before the plain walls: where it hides them they aren't drawn, faded or not)
    group.add(rocks, meshFrom(ground.pos, ground.col));
  }
  addBorderRings(group, level, h, theme.borderFade, theme.ringEnd ? new THREE.Color(theme.ringEnd) : null);

  // Floor: one merged mesh, checkered by vertex colour. Walls get floor under them
  // too so there are no holes at the level edges.
  const floorPos = [];
  const floorCol = [];
  const floorA = new THREE.Color(C.floor);
  const floorB = floorA;
  for (let row = 0; row < level.height; row++) {
    for (let col = 0; col < level.width; col++) {
      const tile = tileAt(level, col, row);
      const color = (col + row) % 2 ? floorB : floorA;
      const fill = (i) => (level.holeCorners ? cornerFill(level, col, row, i) : null);
      if (isHazard(tile)) {
        // A hole (drawn by addHoles); its corners rounded off into the floor are floor.
        for (let i = 0; i < 4; i++) {
          if (fill(i) !== 'floor') continue;
          const { pts, px, pz } = cornerArc(level, col, row, i, HOLE_CHORDS);
          pushTris(floorPos, floorCol, fanFrom({ x: px, z: pz }, pts), color);
        }
        continue;
      }
      if (tile === 'exit') {
        // No floor there: the stairs go down. (A theme's own exit says where the floor stops.)
        const own = theme.props?.exit?.();
        if (own) {
          own.group.position.set(col + 0.5, 0, row + 0.5);
          group.add(own.group);
          const square = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, z]) => new THREE.Vector2(x, z));
          const hole = own.outline.map(([x, z]) => new THREE.Vector2(x, z));
          const all = [...square, ...hole];
          pushTris(floorPos, floorCol, THREE.ShapeUtils.triangulateShape(square, [hole]).map((t) => t.map((i) => ({ x: col + 0.5 + all[i].x, z: row + 0.5 + all[i].y }))), color);
        } else group.add(stairsExit(col, row));
        continue;
      }
      if ([0, 1, 2, 3].some((i) => fill(i))) {
        // A floor tile with a corner rounded off into a hole: the rest of it.
        pushTris(floorPos, floorCol, fanCentred(roundedTile(level, col, row, (i) => !!fill(i), HOLE_CHORDS)), color);
      } else {
        pushQuad(floorPos, floorCol, [col, 0, row + 1], [col + 1, 0, row + 1], [col + 1, 0, row], [col, 0, row], color);
      }
      if (tile === 'divot' || tile === 'bump') group.add(slopeDecal(tile, col, row));
      if (tile.startsWith('boost')) group.add(boostDecal(tile, col, row));
    }
  }
  group.add(meshFrom(floorPos, floorCol));
  for (const p of level.portals ?? []) group.add(portalDecal(p));
  addHoles(group, level);
  addHalfWalls(group, level, theme.bed);

  if (level.geometry) {
    const polys = addOutlineWalls(group, level, h);
    setCornerShade(cornerShade(level, lines ? (lines.solids ?? lines.walls) : polys, theme.surfaces.contact));
    return group;
  }
  setCornerShade(cornerShade(level, lines ? (lines.solids ?? lines.walls) : null, theme.surfaces.contact));

  // Walls: top face per wall tile, side faces only where the neighbour is open,
  // so the merged outline traces the wall mass instead of every tile.
  const wallPos = [];
  const wallCol = [];
  const top = new THREE.Color(C.wallTop);
  const front = new THREE.Color(C.wallFront); // +z
  const side = new THREE.Color(C.wallSide); // +x
  const back = new THREE.Color(C.wallBack); // -z and -x
  const isWall = (c, r) => tileAt(level, c, r) === 'wall';
  for (let row = 0; row < level.height; row++) {
    for (let col = 0; col < level.width; col++) {
      if (!isWall(col, row)) continue;
      const x0 = col, x1 = col + 1, z0 = row, z1 = row + 1;
      pushQuad(wallPos, wallCol, [x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], top);
      if (!isWall(col, row + 1)) pushQuad(wallPos, wallCol, [x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1], front);
      if (!isWall(col, row - 1)) pushQuad(wallPos, wallCol, [x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0], back);
      if (!isWall(col + 1, row)) pushQuad(wallPos, wallCol, [x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1], side);
      if (!isWall(col - 1, row)) pushQuad(wallPos, wallCol, [x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0], back);
    }
  }
  if (wallPos.length) {
    const walls = meshFrom(wallPos, wallCol, wallMaterial);
    walls.renderOrder = WALL_ORDER;
    group.add(walls);
    if (CONFIG.render.wallOutlines) {
      group.add(new THREE.LineSegments(new THREE.EdgesGeometry(walls.geometry, 30), outlineLineMaterial));
    }
  }

  return group;
}

/** A polygon with a point added wherever an edge crosses a tile line. */
function splitAtTileLines(poly) {
  const out = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    out.push(a);
    const ts = [];
    for (const [p, q] of [[a.x, b.x], [a.z, b.z]]) {
      for (let k = Math.floor(Math.min(p, q)) + 1; k < Math.max(p, q); k++) {
        const t = (k - p) / (q - p);
        if (t > 1e-6 && t < 1 - 1e-6) ts.push(t);
      }
    }
    ts.sort((u, v) => u - v).forEach((t) => out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }));
  });
  return out;
}

/**
 * Remove the side faces of an extruded outline that run along a full wall's
 * own face (judged once per face, from the middle of its edge, so a face is
 * never left half drawn). Caps stay: inside a full wall they're hidden.
 */
function dropInsideWalls(geo, level) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const keep = [];
  for (let i = 0; i < pos.count; i += 3) {
    const nx = nrm.getX(i);
    const nz = nrm.getZ(i);
    if (Math.abs(nrm.getY(i)) >= 0.5) {
      keep.push(i, i + 1, i + 2);
      continue;
    }
    // Both triangles of a side face span the same edge: its middle is the
    // middle of their x and z extents.
    const xs = [pos.getX(i), pos.getX(i + 1), pos.getX(i + 2)];
    const zs = [pos.getZ(i), pos.getZ(i + 1), pos.getZ(i + 2)];
    const len = Math.hypot(nx, nz) || 1;
    const x = (Math.min(...xs) + Math.max(...xs)) / 2 - (nx / len) * 0.03;
    const z = (Math.min(...zs) + Math.max(...zs)) / 2 - (nz / len) * 0.03;
    if (!insideWall(level.geometry, x, z, tileAt(level, Math.floor(x), Math.floor(z)) === 'wall')) keep.push(i, i + 1, i + 2);
  }
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.attributes[name];
    const out = new Float32Array(keep.length * a.itemSize);
    keep.forEach((v, j) => {
      for (let k = 0; k < a.itemSize; k++) out[j * a.itemSize + k] = a.array[v * a.itemSize + k];
    });
    geo.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  geo.clearGroups();
}

function signedArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a / 2;
}

function pointInPolygon(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

/** A point just inside the open side of a loop's first piece. */
function floorSample(prim) {
  if (prim.type === 'seg') return { x: (prim.ax + prim.bx) / 2 + prim.nx * 0.01, z: (prim.az + prim.bz) / 2 + prim.nz * 0.01 };
  const d = prim.r + (prim.convex ? 0.01 : -0.01);
  return { x: prim.cx + prim.mx * d, z: prim.cz + prim.mz * d };
}

/**
 * Rounded walls: the outline loops extruded to wall height. Loops that go
 * round a wall mass (positive area in x, z) are shapes; loops that go round
 * open floor are holes in the smallest wall mass around them, or in the
 * level's bounding rectangle when none is. Faces are coloured by which way
 * they face, blending on curves, like the block walls.
 */
function addOutlineWalls(group, level, h, geom = level.geometry, outsideWalls = false) {
  let polys = loopPolygons(geom, (r) => Math.max(W.minChords, Math.ceil(r * W.chordsPerTile)));
  // Half-walls: split every edge at tile lines, so each side face lies along
  // a single tile and is either all along a full wall (dropped) or not.
  if (outsideWalls) polys = polys.map(splitAtTileLines);
  // A tiny fixed wobble on every point: grid-aligned outlines have many
  // exactly collinear points, and the triangulator can leave one sitting on
  // another triangle's long edge (a T-junction), which shows as a dotted
  // crack across the wall tops.
  let seed = 1;
  const wobble = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 4e-4;
  // How far round its outline each corner of a side face is (aSide), so
  // stonework runs round curves unbroken. Starts at the far (north) side.
  const along = new Map();
  const place = (x, z) => `${Math.round(x * 1e3)},${Math.round(z * 1e3)}`;
  polys.forEach((poly, k) => {
    let first = 0;
    poly.forEach((p, i) => { if (p.z < poly[first].z) first = i; });
    let s = 0;
    const own = [];
    for (let j = 0; j < poly.length; j++) {
      const p = poly[(first + j) % poly.length];
      const q = poly[(first + j + 1) % poly.length];
      own.push([p, s]);
      s += Math.hypot(q.x - p.x, q.z - p.z);
    }
    // A repeating pattern is eased a touch wider or closer to go round a whole
    // number of times, so it meets itself with its spacing unbroken.
    const fit = sidePeriod ? (Math.max(1, Math.round(s / sidePeriod)) * sidePeriod) / s : 1;
    for (const [p, d] of own) along.set(place(p.x, p.z), { d: d * fit, round: s * fit, from: sidePeriod ? 0 : k * 2.7 });
  });
  const toPath = (poly, path) => {
    // Shape space (x, -z), so rotating -90° about x stands it on the ground.
    poly.forEach((p, i) => {
      const x = p.x + wobble();
      const y = -p.z + wobble();
      if (i) path.lineTo(x, y);
      else path.moveTo(x, y);
    });
    path.closePath();
    return path;
  };
  const islands = [];
  const floors = [];
  polys.forEach((poly, i) => (signedArea(poly) > 0 ? islands : floors).push({ poly, area: Math.abs(signedArea(poly)), prims: geom.loops[i] }));
  const outer = new THREE.Shape();
  toPath(
    [
      { x: 0, z: 0 },
      { x: level.width, z: 0 },
      { x: level.width, z: level.height },
      { x: 0, z: level.height },
    ],
    outer,
  );
  const shapes = islands.map((isl) => ({ ...isl, shape: toPath(isl.poly, new THREE.Shape()) }));
  for (const f of floors) {
    const p = floorSample(f.prims[0]);
    let host = null;
    for (const s of shapes) if (pointInPolygon(s.poly, p.x, p.z) && (!host || s.area < host.area)) host = s;
    (host ? host.shape : outer).holes.push(toPath(f.poly, new THREE.Path()));
  }
  const geo = new THREE.ExtrudeGeometry([outer, ...shapes.map((s) => s.shape)], { depth: h, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  if (outsideWalls) dropInsideWalls(geo, level);

  const top = new THREE.Color(outsideWalls ? C.halfWallTop : C.wallTop); // half-walls' tops are darker
  const front = new THREE.Color(C.wallFront); // +z
  const side = new THREE.Color(C.wallSide); // +x
  const back = new THREE.Color(C.wallBack); // -z and -x
  const n = geo.attributes.normal;
  const colors = new Float32Array(n.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n.count; i++) {
    const nx = n.getX(i);
    const ny = n.getY(i);
    const nz = n.getZ(i);
    if (Math.abs(ny) > 0.5) {
      c.copy(top);
    } else {
      const wf = Math.max(0, nz);
      const ws = Math.max(0, nx);
      const wb = Math.max(0, -nz) + Math.max(0, -nx);
      const sum = wf + ws + wb || 1;
      c.setRGB((front.r * wf + side.r * ws + back.r * wb) / sum, (front.g * wf + side.g * ws + back.g * wb) / sum, (front.b * wf + side.b * ws + back.b * wb) / sum);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.deleteAttribute('uv');
  const pos = geo.attributes.position;
  const sides = new Float32Array(n.count * 2);
  const find = (x, z) => {
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const hit = along.get(place(x + i * 1e-3, z + j * 1e-3));
      if (hit) return hit;
    }
    return null;
  };
  for (let i = 0; i < n.count; i += 3) {
    if (Math.abs(n.getY(i)) > 0.5) continue;
    const at = [0, 1, 2].map((k) => find(pos.getX(i + k), pos.getZ(i + k)));
    if (at.some((a) => !a)) continue; // (falls back to world x or z)
    const most = Math.max(...at.map((a) => a.d));
    at.forEach((a, k) => {
      const d = most - a.d > a.round / 2 ? a.d + a.round : a.d; // the last piece closes the ring
      sides[(i + k) * 2] = -(a.from + d); // (outlines run right to left, seen from the floor)
      sides[(i + k) * 2 + 1] = 1;
    });
  }
  geo.setAttribute('aSide', new THREE.BufferAttribute(sides, 2));
  const walls = new THREE.Mesh(geo, outsideWalls ? halfWallMaterial : wallMaterial);
  walls.renderOrder = WALL_ORDER;
  group.add(walls);
  if (CONFIG.render.wallOutlines) {
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), outlineLineMaterial));
  }
  return polys;
}
