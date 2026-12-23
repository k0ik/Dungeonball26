// Custom 2D circle solver on the ground plane (x, z), fixed timestep.
// Walls are the level's solid tiles, treated as axis-aligned unit boxes, or,
// on a level with rounded walls, its outline of segments and arcs
// (wallGeometry.js); doors stay boxes either way.
// Statics are immovable bumpers inside the room (barrels, chests): circles or
// boxes that keep `bumperRestitution` of a ball's speed.

import { CONFIG } from './config.js';
import { isSolid, tileAt, boostDir } from './level.js';
import { holeAt } from './hazardShape.js';
import { wallContacts, insideWall } from './wallGeometry.js';

const P = CONFIG.physics;

export function createBall({ x, z, radius = CONFIG.ball.diameter / 2, kind = 'ball', id }) {
  return { id, kind, x, z, vx: 0, vz: 0, radius };
}

export function createWorld(level) {
  return { level, balls: [], statics: [], events: [], time: 0 };
}

/** An immovable round bumper (a barrel). */
export function createStaticCircle({ x, z, radius, kind, id }) {
  return { id, kind, shape: 'circle', x, z, radius };
}

/** An immovable box bumper (a chest), `halfX` by `halfZ` around (x, z). */
export function createStaticBox({ x, z, halfX, halfZ, kind, id }) {
  return { id, kind, shape: 'box', x, z, halfX, halfZ };
}

export function speedOf(ball) {
  return Math.hypot(ball.vx, ball.vz);
}

export function isAtRest(world) {
  return world.balls.every((b) => b.vx === 0 && b.vz === 0);
}

/** Advance the world one fixed step. Collision events are appended to world.events. */
export function stepWorld(world, dt = P.step) {
  const { balls } = world;
  world.time += dt;

  // Slopes: divots pull a ball toward their centre, bumps push it away.
  for (const b of balls) if (!b.fallen) applySlope(world, b, dt);
  // Arrow tiles: a nudge for each one a ball rolls onto.
  for (const b of balls) if (!b.fallen && !b.crawl) applyBoost(world, b);
  // Portals: rolling into one, out of its partner.
  if (world.level.portals?.length) for (const b of balls) if (!b.fallen && !b.inert) applyPortal(world, b, dt);
  // A ball that fell in slides on into the middle of the hole as it drops,
  // so it goes down clear of the rim instead of through it.
  for (const b of balls) {
    if (!b.fallen || !b.fallTo) continue;
    const k = 1 - Math.exp(-P.fallSlide * dt);
    b.x += (b.fallTo.x - b.x) * k;
    b.z += (b.fallTo.z - b.z) * k;
  }

  const eventsBefore = world.events.length;
  for (const b of balls) {
    if (b.fallen) continue;
    if (b.crawl && crawl(b, dt)) continue;
    const speed = speedOf(b);
    if (speed === 0) continue;
    // A ball can carry its own friction scale (the Athletic card lowers the hero's).
    const next = speed - P.friction * (b.friction ?? 1) * dt;
    if (next < P.stopThreshold) {
      b.vx = 0;
      b.vz = 0;
      // Coming to rest on an arrow tile: it pushes the ball off (once per visit).
      restOnBoost(world, b);
      continue;
    }
    const k = next / speed;
    b.vx *= k;
    b.vz *= k;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
  }

  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) resolveBallPair(world, balls[i], balls[j]);
  }

  for (const b of balls) {
    if (b.fallen) continue;
    for (const s of world.statics) resolveStatic(world, b, s);
    resolveWalls(world, b);
    // Into a pit or lava: once its centre is over the hole (rounded corners
    // and all, see hazardShape.js), it falls in.
    const hole = holeAt(world.level, b.x, b.z);
    if (hole) {
      b.fallen = hole.kind;
      b.vx = b.vz = 0;
      b.fallTo = { x: hole.x, z: hole.z };
      world.events.push({ type: 'fall', ball: b, kind: hole.kind });
    }
  }
  // A creeping ball that touched anything this step is just a ball again.
  for (let i = eventsBefore; i < world.events.length; i++) {
    const ev = world.events[i];
    for (const b of [ev.ball, ev.a, ev.b]) if (b?.crawl) b.crawl = null;
  }
}

/**
 * A ball creeping under its own power (a Sticky Icky's move): it heads
 * straight for `crawl.x, crawl.z` at a pulsing pace, friction aside, and
 * stops when it gets there (or runs out of time). Returns true while it's
 * still creeping.
 */
function crawl(b, dt) {
  const c = b.crawl;
  c.t += dt;
  const dx = c.x - b.x;
  const dz = c.z - b.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.03 || c.t > c.maxT) {
    b.crawl = null;
    b.vx = b.vz = 0;
    return true;
  }
  const pace = c.speed * (1 + c.pulse * Math.sin(c.t * c.hz * Math.PI * 2));
  const step = Math.min(d, Math.max(0.05, pace) * dt);
  b.vx = (dx / d) * (step / dt);
  b.vz = (dz / d) * (step / dt);
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  return true;
}

/**
 * Portals (design doc: Portals): a ball whose centre rolls into a portal's
 * disc (P.portalRadius round its tile's middle) pops out of the middle of the
 * other portal of its colour, keeping its speed and direction. It then
 * ignores that exit portal until its centre has left it, so it never bounces
 * straight back. A ball at rest is left alone, and a ball first seen on a
 * portal (set down there, or a copy for the aim preview) takes it as one it
 * has just come out of. A ball already sitting on the exit is knocked aside
 * by the arrival (the usual collision). Pushes { type: 'portal', ball, from, to, color }.
 */
function applyPortal(world, b, dt) {
  const ports = world.level.portals;
  const R = P.portalRadius;
  // A gentle well round each portal (gentler than the exit's capture, and
  // than a divot): a rolling ball passing close is drawn in toward its
  // middle, strongest near it and nothing at portalPullRadius. A ball at
  // rest isn't pulled, nor one by the portal it has just come out of.
  if ((b.vx !== 0 || b.vz !== 0) && b.portalSkip !== undefined) {
    for (const p of ports) {
      if (p === b.portalSkip) continue;
      const dx = p.col + 0.5 - b.x;
      const dz = p.row + 0.5 - b.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-4 || d >= P.portalPullRadius) continue;
      const k = 1 - d / P.portalPullRadius; // 1 at the middle, 0 at the edge of its pull
      const ux = dx / d;
      const uz = dz / d;
      b.vx += ux * P.portalPull * k * dt;
      b.vz += uz * P.portalPull * k * dt;
    }
  }
  const centre = (p) => ({ x: p.col + 0.5, z: p.row + 0.5 });
  const under = ports.find((p) => Math.hypot(b.x - p.col - 0.5, b.z - p.row - 0.5) < R) ?? null;
  if (b.portalSkip === undefined) {
    b.portalSkip = under; // (first seen: whatever it's on is the one it came out of)
    return;
  }
  if (b.portalSkip && under !== b.portalSkip) b.portalSkip = null; // rolled off its exit
  if (!under || under === b.portalSkip || (b.vx === 0 && b.vz === 0)) return;
  const exit = ports.find((p) => p !== under && p.color === under.color);
  if (!exit) return;
  const from = { x: b.x, z: b.z };
  const to = centre(exit);
  b.x = to.x;
  b.z = to.z;
  b.portalSkip = exit;
  b.boostKey = undefined; // (it lands on its tile as if set there: no arrow kick for the jump itself)
  world.events.push({ type: 'portal', ball: b, from, to, color: under.color });
}

/**
 * Arrow tile under `b`'s centre: on rolling onto one (a tile other than the
 * last one it was on), its velocity gets `boostShare` of the max launch
 * speed added along the arrows (up to boostMaxSpeed). A ball first seen (just
 * placed, or a copy for the aim preview) takes its tile as already entered,
 * so nothing set down on an arrow is kicked by it.
 */
const boostKick = () => P.boostShare * CONFIG.aim.maxLaunchSpeed;
function applyBoost(world, b) {
  const col = Math.floor(b.x);
  const row = Math.floor(b.z);
  const key = col * 4096 + row;
  if (b.boostKey === undefined || b.boostKey === key) {
    b.boostKey = key;
    return;
  }
  b.boostKey = key;
  b.boostRested = false;
  const dir = boostDir(tileAt(world.level, col, row));
  if (dir) kick(b, dir);
}
/** Came to rest on an arrow tile: pushed off it, once (aimed into a wall, it may stop there again and stays). */
function restOnBoost(world, b) {
  if (b.boostRested) return;
  const dir = boostDir(tileAt(world.level, Math.floor(b.x), Math.floor(b.z)));
  if (!dir) return;
  b.boostRested = true;
  kick(b, dir);
}
function kick(b, dir) {
  b.vx += dir.x * boostKick();
  b.vz += dir.z * boostKick();
  const s = Math.hypot(b.vx, b.vz);
  if (s > P.boostMaxSpeed) {
    b.vx *= P.boostMaxSpeed / s;
    b.vz *= P.boostMaxSpeed / s;
  }
}

/**
 * Divot or bump under `b`: an acceleration toward (divot) or away from
 * (bump) the tile's centre, strongest at the rim of its round dish and
 * nothing at the very centre or past the rim. A ball at rest only starts
 * moving if the slope beats friction there.
 */
function applySlope(world, b, dt) {
  const col = Math.floor(b.x);
  const row = Math.floor(b.z);
  const t = tileAt(world.level, col, row);
  if (t !== 'divot' && t !== 'bump') return;
  const dx = b.x - (col + 0.5);
  const dz = b.z - (row + 0.5);
  const d = Math.hypot(dx, dz);
  if (d < 1e-4 || d > 0.5) return;
  const a = (t === 'divot' ? -P.divotPull : P.bumpPush) * (d / 0.5) * Math.sin(Math.PI * Math.min(1, d / 0.5));
  if (b.vx === 0 && b.vz === 0 && Math.abs(a) <= P.friction * (b.friction ?? 1)) return;
  b.vx += (dx / d) * a * dt;
  b.vz += (dz / d) * a * dt;
}

/**
 * Pinball kick (the Elasticity card): if `ball` bounced off a barrel, chest or
 * enemy in this step's events (walls don't count), add `kick` to its speed
 * along its new direction, up to `maxSpeed`. At most once per step, and each
 * bumper kicks at most `perBumper` times per shot: `kicked` (a Map from
 * bumper to kicks given, fresh each shot) keeps count, so a ball caught
 * between a bumper and a wall can't be kicked forever.
 */
export function applyBumperKick(world, ball, kick, maxSpeed, kicked = new Map(), perBumper = 1, accepts = () => true) {
  let bumper = null;
  for (const ev of world.events) {
    if (ev.type === 'static' && ev.ball === ball) bumper = ev.obj;
    else if (ev.type === 'ball' && (ev.a === ball || ev.b === ball) && (ev.a.kind === 'enemy' || ev.b.kind === 'enemy')) bumper = ev.a === ball ? ev.b : ev.a;
    else continue;
    if (!accepts(bumper)) {
      bumper = null;
      continue;
    }
    if ((kicked.get(bumper) ?? 0) < perBumper) break;
    bumper = null;
  }
  const speed = speedOf(ball);
  if (!bumper || speed === 0) return false;
  kicked.set(bumper, (kicked.get(bumper) ?? 0) + 1);
  const k = Math.min(maxSpeed, speed + kick) / speed;
  ball.vx *= k;
  ball.vz *= k;
  return true;
}

/**
 * Bumper kicks for every ball this step: barrels kick any ball
 * (physics.barrelKick); the ball holding Elasticity (`elastic`: { ball,
 * kick, perBumper }) is kicked instead by barrels, chests and enemies, at
 * the card's strength. `kicks` (Map ball -> Map bumper -> count, fresh each
 * move) keeps the per-bumper counts.
 */
export function applyBumperKicks(world, kicks, maxSpeed, elastic = null) {
  let elasticKicked = false; // (returned: the Elasticity ball got its kick this step)
  for (const b of world.balls) {
    if (!kicks.has(b)) kicks.set(b, new Map());
    if (elastic && b === elastic.ball) elasticKicked = applyBumperKick(world, b, elastic.kick, maxSpeed, kicks.get(b), elastic.perBumper) || elasticKicked;
    else applyBumperKick(world, b, P.barrelKick, maxSpeed, kicks.get(b), P.barrelKicksPerBumper, (o) => o.kind === 'barrel');
  }
  return elasticKicked;
}

/**
 * Rubber enemies: if `ball` bounced off a Rubber enemy in this step's events,
 * multiply its speed by `factor` (along its new direction), up to `maxSpeed`,
 * and the Rubber's too, so it springs away the other way just as hard.
 * At most once per step for each ball.
 */
export function applyRubberRebound(world, ball, factor, maxSpeed) {
  const rubbers = new Set();
  for (const ev of world.events) {
    if (ev.type !== 'ball' || (ev.a !== ball && ev.b !== ball)) continue;
    const other = ev.a === ball ? ev.b : ev.a;
    if (other.type === 'rubber') rubbers.add(other);
  }
  if (!rubbers.size) return false;
  let sped = false;
  for (const b of [ball, ...rubbers]) {
    const speed = speedOf(b);
    if (speed === 0) continue;
    const k = Math.min(maxSpeed, speed * factor) / speed;
    if (k <= 1) continue;
    b.vx *= k;
    b.vz *= k;
    sped ||= b === ball;
  }
  return sped;
}

/** Contact normal and depth of a ball against a static, or null. */
export function staticContact(b, s, r = b.radius) {
  let cx = s.x;
  let cz = s.z;
  let reach = r;
  if (s.shape === 'circle') {
    reach = r + s.radius;
  } else {
    cx = Math.min(Math.max(b.x, s.x - s.halfX), s.x + s.halfX);
    cz = Math.min(Math.max(b.z, s.z - s.halfZ), s.z + s.halfZ);
  }
  const dx = b.x - cx;
  const dz = b.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= reach * reach) return null;
  const d = Math.sqrt(d2);
  if (d < 1e-9) return { nx: 1, nz: 0, depth: reach }; // centre inside: push out along +x
  return { nx: dx / d, nz: dz / d, depth: reach - d };
}

/**
 * A ball whose centre has got inside a box (squeezed in against a wall, say):
 * the way out, by the nearest side whose far edge is clear of walls. (Pushed
 * out the same way every time, +x, it could be shoved back in by the wall
 * there each step, stuck in the chest for good.)
 */
function boxEscape(level, b, s) {
  const r = b.radius;
  const sides = [
    { nx: -1, nz: 0, depth: b.x - (s.x - s.halfX) + r },
    { nx: 1, nz: 0, depth: s.x + s.halfX - b.x + r },
    { nx: 0, nz: -1, depth: b.z - (s.z - s.halfZ) + r },
    { nx: 0, nz: 1, depth: s.z + s.halfZ - b.z + r },
  ].sort((p, q) => p.depth - q.depth);
  return sides.find((o) => !overlapsSolid(level, b.x + o.nx * o.depth, b.z + o.nz * o.depth, r - 1e-3)) ?? sides[0];
}

function resolveStatic(world, b, s) {
  const inside = s.shape === 'box' && Math.abs(b.x - s.x) <= s.halfX && Math.abs(b.z - s.z) <= s.halfZ;
  const c = inside ? boxEscape(world.level, b, s) : staticContact(b, s);
  if (!c) return;
  b.x += c.nx * c.depth;
  b.z += c.nz * c.depth;
  const vn = b.vx * c.nx + b.vz * c.nz;
  if (vn >= 0) return;
  // Reflect, then keep a fraction of the total speed, like walls.
  b.vx = (b.vx - 2 * vn * c.nx) * P.bumperRestitution;
  b.vz = (b.vz - 2 * vn * c.nz) * P.bumperRestitution;
  if (b.inert) return; // your skull after a knockout: it bounces, but cracks, opens and sets off nothing
  world.events.push({ type: 'static', ball: b, obj: s, speed: -vn, nx: c.nx, nz: c.nz });
}

/**
 * Redo one side of a ball-ball impact as if the other ball had been a solid,
 * fixed bumper: `ball` (ev.a or ev.b) bounces off with its velocity from just
 * before the impact. Used when the impact kills the other ball, so a killing
 * blow ricochets instead of handing all its speed to a ball that then vanishes.
 */
export function bounceOffFixed(ev, ball) {
  const isA = ball === ev.a;
  const vx = isA ? ev.before.avx : ev.before.bvx;
  const vz = isA ? ev.before.avz : ev.before.bvz;
  // Normal pointing from `ball` into the other one.
  const nx = isA ? ev.nx : -ev.nx;
  const nz = isA ? ev.nz : -ev.nz;
  const vn = vx * nx + vz * nz;
  if (vn <= 0) return; // it wasn't moving into the other ball
  ball.vx = vx - (1 + P.ballRestitution) * vn * nx;
  ball.vz = vz - (1 + P.ballRestitution) * vn * nz;
}

function resolveBallPair(world, a, b) {
  if (a.phased || b.phased) return; // a faded Ghost: balls pass straight through
  if (a.fallen || b.fallen) return; // gone down a pit
  if (a.passThrough?.has(b) || b.passThrough?.has(a)) return; // a dodge (Tap Shoes): it passes straight through you
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const minDist = a.radius + b.radius;
  const d2 = dx * dx + dz * dz;
  if (d2 >= minDist * minDist) return;

  const d = Math.sqrt(d2) || 1e-6;
  const nx = d2 > 0 ? dx / d : 1;
  const nz = d2 > 0 ? dz / d : 0;

  // Split the positional correction by mass: a heavy ball (a Brute) gives
  // way less. Balls are mass 1 unless they carry their own.
  // An inert ball (your skull after a knockout) bounces off the other as if
  // it were fixed, and never moves it.
  const ia = b.inert && !a.inert ? 0 : 1 / (a.mass ?? 1);
  const ib = a.inert && !b.inert ? 0 : 1 / (b.mass ?? 1);
  const push = (minDist - d) / (ia + ib);
  a.x -= nx * push * ia;
  a.z -= nz * push * ia;
  b.x += nx * push * ib;
  b.z += nz * push * ib;

  const approach = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (approach <= 0) return;
  // Velocities just before the impact, kept on the event (see bounceOffFixed).
  const before = { avx: a.vx, avz: a.vz, bvx: b.vx, bvz: b.vz };
  const j = ((1 + P.ballRestitution) * approach) / (ia + ib);
  a.vx -= j * ia * nx;
  a.vz -= j * ia * nz;
  b.vx += j * ib * nx;
  b.vz += j * ib * nz;
  if (a.inert || b.inert) return; // no hit: no damage, no combo, no sound
  world.events.push({ type: 'ball', a, b, speed: approach, nx, nz, before });
}

/** A solid tile's box: the whole tile, or a closed door's slab across the middle of it. */
function tileBox(level, col, row) {
  const d = level.doorShapes?.get(row * level.width + col);
  if (d && tileAt(level, col, row) === 'door') return { x0: col + 0.5 - d.halfX, x1: col + 0.5 + d.halfX, z0: row + 0.5 - d.halfZ, z1: row + 0.5 + d.halfZ };
  return { x0: col, x1: col + 1, z0: row, z1: row + 1 };
}

/** Closest-point test of a circle against one solid tile. Returns contact or null. */
function tileContact(level, x, z, r, col, row) {
  const { x0, x1, z0, z1 } = tileBox(level, col, row);
  const cx = Math.min(Math.max(x, x0), x1);
  const cz = Math.min(Math.max(z, z0), z1);
  const dx = x - cx;
  const dz = z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, nz: dz / d, depth: r - d, d2 };
  }
  // Center inside the tile (shouldn't happen at our speeds): push out the nearest face.
  const faces = [
    { nx: -1, nz: 0, depth: x - x0 + r },
    { nx: 1, nz: 0, depth: x1 - x + r },
    { nx: 0, nz: -1, depth: z - z0 + r },
    { nx: 0, nz: 1, depth: z1 - z + r },
  ];
  faces.sort((p, q) => p.depth - q.depth);
  return { ...faces[0], d2: 0 };
}

/**
 * Solid tiles a circle could touch: every wall, door and half-wall tile, or
 * only doors when the level has a rounded outline (its walls and half-walls
 * are the outline). `ignoreHalf` leaves half-walls out (sight).
 */
function nearbySolidTiles(level, x, z, r, ignoreHalf = false) {
  const tiles = [];
  for (let row = Math.floor(z - r); row <= Math.floor(z + r); row++) {
    for (let col = Math.floor(x - r); col <= Math.floor(x + r); col++) {
      const t = tileAt(level, col, row);
      const solid = level.geometry ? t === 'door' : isSolid(level, col, row, ignoreHalf);
      if (solid) tiles.push({ col, row });
    }
  }
  return tiles;
}

/** A rounded level's outline: walls and half-walls for movement, walls alone for sight (`ignoreHalf`). */
const outline = (level, ignoreHalf = false) => (ignoreHalf ? level.geometry : level.solidGeometry ?? level.geometry);

function bounceOffWall(world, b, nx, nz, depth, col, row) {
  b.x += nx * depth;
  b.z += nz * depth;
  const vn = b.vx * nx + b.vz * nz;
  if (vn >= 0) return;
  // Reflect, then keep a fraction of the total speed ("keeps 90% of speed").
  b.vx = (b.vx - 2 * vn * nx) * P.wallRestitution;
  b.vz = (b.vz - 2 * vn * nz) * P.wallRestitution;
  world.events.push({ type: 'wall', ball: b, speed: -vn, col, row, nx, nz });
}

/** Rounded walls: push out of (and bounce off) each overlapped piece, deepest first, re-testing after each push. */
function resolveOutline(world, b) {
  const geom = outline(world.level);
  const first = wallContacts(geom, b.x, b.z, b.radius);
  if (!first.length) return;
  first.sort((p, q) => q.depth - p.depth);
  for (const { prim } of first) {
    const c = wallContacts({ near: () => [prim] }, b.x, b.z, b.radius)[0];
    if (c) bounceOffWall(world, b, c.nx, c.nz, c.depth, Math.floor(b.x), Math.floor(b.z));
  }
}

function resolveWalls(world, b) {
  if (world.level.geometry) resolveOutline(world, b);
  const tiles = nearbySolidTiles(world.level, b.x, b.z, b.radius);
  if (!tiles.length) return;
  // Resolve nearest tiles first so a ball sliding along a flat wall is pushed off
  // the face before the neighbouring tile's corner can give it a bogus normal.
  const dist2 = ({ col, row }) => {
    const { x0, x1, z0, z1 } = tileBox(world.level, col, row);
    const cx = Math.min(Math.max(b.x, x0), x1);
    const cz = Math.min(Math.max(b.z, z0), z1);
    return (b.x - cx) ** 2 + (b.z - cz) ** 2;
  };
  tiles.sort((p, q) => dist2(p) - dist2(q));

  for (const { col, row } of tiles) {
    const c = tileContact(world.level, b.x, b.z, b.radius, col, row);
    if (c) bounceOffWall(world, b, c.nx, c.nz, c.depth, col, row);
  }
}

/** No wall between two points (a thin sweep, like sight's): what a blast can reach. Half-walls are low: it passes over them. */
export function lineClear(level, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.ceil(d / 0.1);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (overlapsSolid(level, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 0.05, true)) return false;
  }
  return true;
}

/** True if a circle at (x, z) overlaps any solid tile (or rounded wall). `ignoreHalf`: half-walls don't count (sight passes over them). */
export function overlapsSolid(level, x, z, r, ignoreHalf = false) {
  if (level.geometry) {
    const geom = outline(level, ignoreHalf);
    const t = tileAt(level, Math.floor(x), Math.floor(z));
    if (insideWall(geom, x, z, t === 'wall' || (t === 'half' && !ignoreHalf))) return true;
    if (wallContacts(geom, x, z, r).length) return true;
  }
  return nearbySolidTiles(level, x, z, r, ignoreHalf).some(({ col, row }) => tileContact(level, x, z, r, col, row));
}

/**
 * Sweep a circle from (x, z) along unit direction (dx, dz) until it touches a
 * solid tile or travels maxDist. Returns the resting contact position and the
 * surface normal there (normal is null when nothing was hit).
 */
export function castCircle(level, x, z, dx, dz, r, maxDist, step = CONFIG.aim.castStep) {
  let travelled = 0;
  while (travelled < maxDist) {
    const next = Math.min(travelled + step, maxDist);
    if (overlapsSolid(level, x + dx * next, z + dz * next, r)) {
      // Binary-search the exact touching distance between travelled and next.
      let lo = travelled;
      let hi = next;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (overlapsSolid(level, x + dx * mid, z + dz * mid, r)) hi = mid;
        else lo = mid;
      }
      const px = x + dx * lo;
      const pz = z + dz * lo;
      return { x: px, z: pz, dist: lo, normal: contactNormal(level, px, pz, r, dx, dz, hi - lo) };
    }
    travelled = next;
  }
  return { x: x + dx * maxDist, z: z + dz * maxDist, dist: maxDist, normal: null };
}

function contactNormal(level, x, z, r, dx, dz, eps) {
  // Nudge into contact and average the normals of every tile touched, so a
  // shot straight into a concave corner reflects back out of it.
  const px = x + dx * (eps + 1e-4);
  const pz = z + dz * (eps + 1e-4);
  let nx = 0;
  let nz = 0;
  if (level.geometry) {
    for (const c of wallContacts(outline(level), px, pz, r)) {
      nx += c.nx * c.depth;
      nz += c.nz * c.depth;
    }
  }
  for (const { col, row } of nearbySolidTiles(level, px, pz, r)) {
    const c = tileContact(level, px, pz, r, col, row);
    if (c) {
      // Depth-weighted, so a neighbouring tile's corner barely grazed at a
      // seam doesn't tilt a flat wall's normal.
      nx += c.nx * c.depth;
      nz += c.nz * c.depth;
    }
  }
  const len = Math.hypot(nx, nz);
  return len ? { x: nx / len, z: nz / len } : { x: -dx, z: -dz };
}
