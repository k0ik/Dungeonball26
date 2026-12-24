import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/level.js';
import { createWorld, createBall, stepWorld, isAtRest, speedOf, overlapsSolid, castCircle } from '../src/physics.js';
import { CONFIG } from '../src/config.js';

const room = parseLevel(`
###########
#.........#
#.........#
#.........#
#.........#
#....S....#
#.........#
#.........#
#.........#
###########`);

function run(world, seconds) {
  for (let t = 0; t < seconds; t += CONFIG.physics.step) stepWorld(world);
}

test('friction stops a full-power ball at the time and distance constant deceleration predicts', () => {
  const huge = parseLevel('#'.repeat(50) + '\n#S' + '.'.repeat(47) + '#\n' + '#'.repeat(50));
  const world = createWorld(huge);
  const b = createBall({ x: 1.5, z: 1.5 });
  b.vx = CONFIG.aim.maxLaunchSpeed;
  world.balls.push(b);
  let t = 0;
  while (!isAtRest(world) && t < 10) {
    stepWorld(world);
    t += CONFIG.physics.step;
  }
  // It counts as stopped once it drops below the stop threshold.
  const v = CONFIG.aim.maxLaunchSpeed;
  const a = CONFIG.physics.friction;
  const s = CONFIG.physics.stopThreshold;
  assert.ok(Math.abs(t - (v - s) / a) < 0.05, `stopped after ${t.toFixed(2)} s`);
  assert.ok(Math.abs(b.x - 1.5 - (v * v - s * s) / (2 * a)) < 0.2, `travelled ${(b.x - 1.5).toFixed(2)}`);
});

test('wall bounce reflects and keeps 90% of speed', () => {
  const world = createWorld(room);
  const b = createBall({ x: 5.5, z: 5.5 });
  b.vx = 8;
  world.balls.push(b);
  let bounced = null;
  for (let i = 0; i < 1000 && !bounced; i++) {
    const before = speedOf(b);
    stepWorld(world);
    const ev = world.events.find((e) => e.type === 'wall');
    if (ev) bounced = { before, after: speedOf(b), vx: b.vx };
  }
  assert.ok(bounced.vx < 0, 'moving back left');
  assert.ok(Math.abs(bounced.after / bounced.before - 0.9) < 0.02);
});

test('balls never end up inside walls, even at max speed into corners', () => {
  for (let a = 0; a < 360; a += 7) {
    const world = createWorld(room);
    const b = createBall({ x: 5.5, z: 5.5 });
    const rad = (a * Math.PI) / 180;
    b.vx = Math.cos(rad) * CONFIG.aim.maxLaunchSpeed;
    b.vz = Math.sin(rad) * CONFIG.aim.maxLaunchSpeed;
    world.balls.push(b);
    for (let i = 0; i < 400; i++) {
      stepWorld(world);
      assert.ok(!overlapsSolid(room, b.x, b.z, b.radius - 1e-6), `angle ${a} step ${i}`);
    }
  }
});

test('equal-mass head-on hit transfers momentum pool-style', () => {
  const world = createWorld(room);
  const a = createBall({ x: 3, z: 5.5 });
  const b = createBall({ x: 5, z: 5.5 });
  a.vx = 4;
  world.balls.push(a, b);
  for (let i = 0; i < 1000 && !world.events.some((e) => e.type === 'ball'); i++) stepWorld(world);
  // With restitution 0.9 the object ball takes 95% of the impact speed, the cue ball keeps 5%.
  assert.ok(Math.abs(a.vx / b.vx - 0.05 / 0.95) < 0.01, `a=${a.vx.toFixed(2)} b=${b.vx.toFixed(2)}`);
});

test('castCircle stops at the wall and reports its normal', () => {
  const r = CONFIG.ball.diameter / 2;
  const hit = castCircle(room, 5.5, 5.5, 1, 0, r, 40);
  assert.ok(Math.abs(hit.x - (10 - r)) < 0.01, `stopped at x=${hit.x}`);
  assert.deepEqual({ x: Math.round(hit.normal.x), z: Math.round(hit.normal.z) }, { x: -1, z: 0 });
});

import { createStaticCircle, createStaticBox, staticContact } from '../src/physics.js';

test('a ball bounces off a round bumper keeping 70% of its speed', () => {
  const world = createWorld(room);
  const b = createBall({ x: 3, z: 5.5 });
  b.vx = 5;
  world.balls.push(b);
  const barrel = createStaticCircle({ x: 5.5, z: 5.5, radius: 0.34, kind: 'barrel', id: 'b0' });
  world.statics.push(barrel);
  let ev = null;
  let before = 0;
  for (let i = 0; i < 400 && !ev; i++) {
    before = speedOf(b);
    stepWorld(world);
    ev = world.events.find((e) => e.type === 'static');
  }
  assert.ok(ev, 'hit the barrel');
  assert.equal(ev.obj, barrel);
  assert.ok(b.vx < 0, 'bounced back');
  assert.ok(Math.abs(speedOf(b) / before - CONFIG.physics.bumperRestitution) < 0.03);
  assert.equal(staticContact(b, barrel), null, 'pushed clear of it');
});

test('a ball bounces off a box bumper on the face it hits', () => {
  const world = createWorld(room);
  const b = createBall({ x: 5.5, z: 2 });
  b.vz = 5;
  world.balls.push(b);
  world.statics.push(createStaticBox({ x: 5.5, z: 5.5, halfX: 0.35, halfZ: 0.25, kind: 'chest', id: 'c0' }));
  for (let i = 0; i < 400 && !world.events.some((e) => e.type === 'static'); i++) stepWorld(world);
  assert.ok(b.vz < 0 && Math.abs(b.vx) < 1e-9, 'straight back off the flat face');
  assert.ok(b.z <= 5.5 - 0.25 - b.radius + 1e-9);
});

test('Elasticity: a ball pinned between a bumper and a wall is kicked three times, not forever', async () => {
  const { applyBumperKick, createStaticBox } = await import('../src/physics.js');
  const level = parseLevel('1######\n#S....#\n#######');
  const world = createWorld(level);
  // A chest just far enough from the right wall for the ball to rattle between them.
  world.statics.push(createStaticBox({ x: 4.3, z: 1.5, halfX: 0.36, halfZ: 0.28, kind: 'chest' }));
  const b = createBall({ x: 5.35, z: 1.5 });
  b.friction = CONFIG.cards.athleticFriction; // the Athletic card
  b.vx = 6;
  world.balls.push(b);
  const kicked = new Map();
  let kicks = 0;
  let t = 0;
  while (!isAtRest(world) && t < 30) {
    stepWorld(world);
    if (applyBumperKick(world, b, CONFIG.cards.elasticityKick, CONFIG.aim.maxLaunchSpeed, kicked, CONFIG.cards.elasticityKicksPerBumper)) kicks++;
    world.events.length = 0;
    t += CONFIG.physics.step;
  }
  assert.equal(kicks, CONFIG.cards.elasticityKicksPerBumper);
  assert.ok(isAtRest(world), `still bouncing after ${t.toFixed(1)} s`);
});

test('Rubber: your ball comes off a Rubber enemy at double the rebound speed (capped)', async () => {
  const { applyRubberRebound } = await import('../src/physics.js');
  const { createEnemy } = await import('../src/combat.js');
  const R = CONFIG.enemy.types.rubber;
  const rebound = (type) => {
    const world = createWorld(room);
    const hero = createBall({ x: 3, z: 5.5, kind: 'hero', id: 'h' });
    hero.vx = 3;
    const e = createEnemy({ x: 4.5, z: 5.3, level: 1, id: 'e', type });
    world.balls.push(hero, e);
    for (let i = 0; i < 120; i++) {
      stepWorld(world);
      if (world.events.some((ev) => ev.type === 'ball')) {
        applyRubberRebound(world, hero, R.rebound, R.maxRebound);
        return speedOf(hero);
      }
      world.events.length = 0;
    }
    throw new Error('no hit');
  };
  const plain = rebound(null);
  assert.ok(Math.abs(rebound('rubber') - Math.min(R.maxRebound, plain * R.rebound)) < 1e-9);
  // A full-power hit is capped.
  const world = createWorld(room);
  const hero = createBall({ x: 3, z: 5.5, kind: 'hero', id: 'h' });
  hero.vx = 12;
  world.events.push({ type: 'ball', a: hero, b: createEnemy({ x: 4, z: 5.5, level: 1, id: 'e', type: 'rubber' }) });
  applyRubberRebound(world, hero, R.rebound, R.maxRebound);
  assert.equal(speedOf(hero), R.maxRebound);
});

test('Rubber: the Rubber enemy springs off your ball the other way, also at double speed', async () => {
  const { applyRubberRebound } = await import('../src/physics.js');
  const { createEnemy } = await import('../src/combat.js');
  const R = CONFIG.enemy.types.rubber;
  const hit = (type) => {
    const world = createWorld(room);
    const hero = createBall({ x: 3, z: 5.5, kind: 'hero', id: 'h' });
    hero.vx = 3;
    const e = createEnemy({ x: 4.5, z: 5.3, level: 1, id: 'e', type });
    world.balls.push(hero, e);
    for (let i = 0; i < 120; i++) {
      stepWorld(world);
      if (world.events.some((ev) => ev.type === 'ball')) {
        applyRubberRebound(world, hero, R.rebound, R.maxRebound);
        return { hero, e };
      }
      world.events.length = 0;
    }
    throw new Error('no hit');
  };
  const plain = hit(null).e;
  const { hero, e } = hit('rubber');
  assert.ok(Math.abs(speedOf(e) - Math.min(R.maxRebound, speedOf(plain) * R.rebound)) < 1e-9);
  assert.ok(e.vx > 0 && hero.vx < e.vx, 'it heads away from you');
});

test('Brute: heavy, so it barely moves when you hit it and knocks you further than you knock it', async () => {
  const { createEnemy } = await import('../src/combat.js');
  const { heroDamage, lungeVelocity } = await import('../src/turns.js');
  const B = CONFIG.enemy.types.brute;
  const brute = createEnemy({ x: 5, z: 5.5, level: 2, id: 'b', type: 'brute' });
  assert.equal(brute.radius, B.radius);
  assert.equal(brute.mass, B.mass);
  assert.equal(brute.maxHp, Math.min(CONFIG.enemy.maxHp, CONFIG.enemy.hpPerLevel * 2 * B.hpScale));
  assert.equal(heroDamage(brute), B.damageToHero);
  assert.ok(Math.abs(Math.hypot(...Object.values(lungeVelocity(brute, { x: 1, z: 5.5 }))) - B.lungeSpeed) < 1e-9);
  // Head-on: the hero at 4 tiles/s into a resting brute.
  const world = createWorld(room);
  const hero = createBall({ x: 3, z: 5.5, kind: 'hero', id: 'h' });
  hero.vx = 4;
  world.balls.push(hero, brute);
  let ev;
  while (!(ev = world.events.find((e) => e.type === 'ball'))) stepWorld(world);
  const v = ev.before.avx; // the hero's speed at impact
  // Momentum is conserved, and the brute takes far less speed than an equal ball would (v · 0.95).
  assert.ok(Math.abs(hero.vx + B.mass * brute.vx - v) < 1e-6);
  assert.ok(brute.vx < v * 0.95 * 0.6);
  assert.ok(hero.vx < 0, 'you bounce back off it');
});

test('Ghost: while faded, balls pass straight through it', async () => {
  const { createEnemy } = await import('../src/combat.js');
  const run = (phased) => {
    const world = createWorld(room);
    const hero = createBall({ x: 2, z: 5.5, kind: 'hero', id: 'h' });
    hero.vx = 4;
    const g = createEnemy({ x: 4.5, z: 5.5, level: 1, id: 'g', type: 'ghost' });
    g.phased = phased;
    world.balls.push(hero, g);
    let hits = 0;
    for (let i = 0; i < 240; i++) {
      stepWorld(world);
      hits += world.events.filter((e) => e.type === 'ball').length;
      world.events.length = 0;
    }
    return { hits, heroX: hero.x, ghostX: g.x };
  };
  const solid = run(false);
  const faded = run(true);
  assert.ok(solid.hits > 0);
  assert.equal(faded.hits, 0);
  assert.ok(faded.heroX > 4.5 + 0.5, 'rolled right through');
  assert.equal(faded.ghostX, 4.5, 'and the ghost never moved');
});

test('an inert ball (your skull) bounces off balls and bumpers without moving or hitting them', () => {
  const world = createWorld(room);
  const skull = createBall({ x: 3, z: 5.5 });
  skull.inert = true;
  skull.vx = 4;
  const other = createBall({ x: 5, z: 5.5 });
  world.balls.push(skull, other);
  let events = 0;
  for (let i = 0; i < 300; i++) {
    stepWorld(world);
    events += world.events.filter((e) => e.type === 'ball').length;
    world.events.length = 0;
  }
  assert.equal(events, 0, 'no hit event');
  assert.equal(other.x, 5, 'the other ball never moves');
  assert.equal(other.vx, 0);
  assert.ok(skull.vx < 0 || skull.x < 4.5, 'the skull bounced back');

  const w2 = createWorld(room);
  const s2 = createBall({ x: 3, z: 5.5 });
  s2.inert = true;
  s2.vx = 5;
  w2.balls.push(s2);
  w2.statics.push(createStaticCircle({ x: 5.5, z: 5.5, radius: 0.34, kind: 'barrel', id: 'b0' }));
  let hit = false;
  for (let i = 0; i < 400; i++) {
    stepWorld(w2);
    hit ||= w2.events.some((e) => e.type === 'static');
    w2.events.length = 0;
  }
  assert.equal(hit, false, 'no bumper event: nothing cracks, opens or goes off');
  assert.ok(s2.vx <= 0, 'bounced off the barrel');
});

const holes = parseLevel(`
#########
#.......#
#.._....#
#.......#
#....u..#
#.......#
#..n....#
#S..~...#
#########`);

test('a ball whose centre rolls over a pit falls in (one fall event, then it stays put)', () => {
  const world = createWorld(holes);
  const b = createBall({ x: 1.5, z: 2.5 });
  b.vx = 3;
  world.balls.push(b);
  const falls = [];
  for (let i = 0; i < 240; i++) {
    stepWorld(world);
    falls.push(...world.events.filter((e) => e.type === 'fall'));
    world.events.length = 0;
  }
  assert.equal(falls.length, 1);
  assert.equal(falls[0].kind, 'pit');
  assert.ok(b.fallen && b.vx === 0 && Math.floor(b.x) === 3, 'it stopped in the pit');
});

test('lava swallows a ball too', () => {
  const world = createWorld(holes);
  const b = createBall({ x: 2.5, z: 7.5 });
  b.vx = 3;
  world.balls.push(b);
  let kind = null;
  for (let i = 0; i < 240 && !kind; i++) {
    stepWorld(world);
    kind = world.events.find((e) => e.type === 'fall')?.kind ?? null;
    world.events.length = 0;
  }
  assert.equal(kind, 'lava');
});

test('a divot bends a passing ball toward its centre; a bump bends it away', () => {
  const pass = (z) => {
    const world = createWorld(holes);
    const b = createBall({ x: 4.6, z });
    b.vx = 2;
    world.balls.push(b);
    for (let i = 0; i < 120; i++) stepWorld(world);
    return b.vz;
  };
  // The divot (5, 4) is centred on z = 4.5: a ball passing just above it (z 4.3) is pulled down (+z).
  assert.ok(pass(4.3) > 0.02, 'pulled toward the divot centre');
  // The bump (3, 6) is centred on z = 6.5: a ball passing just above it (z 6.3), starting on it, is pushed up (-z).
  const world = createWorld(holes);
  const b = createBall({ x: 3.2, z: 6.3 });
  b.vx = 1.5;
  world.balls.push(b);
  for (let i = 0; i < 60; i++) stepWorld(world);
  assert.ok(b.vz < -0.02, 'pushed away from the bump centre');
});

test('a ball at rest near a divot centre stays put (the slope there is weaker than friction)', () => {
  const world = createWorld(holes);
  const b = createBall({ x: 5.52, z: 4.5 });
  world.balls.push(b);
  for (let i = 0; i < 120; i++) stepWorld(world);
  assert.equal(b.x, 5.52);
});

test('half-walls on a rounded level: balls bounce off their rounded outline, sight passes over', () => {
  const level = parseLevel(`
5#########
#........#
#........#
#..====..#
#..====..#
#........#
#...S....#
##########`);
  assert.notEqual(level.solidGeometry, level.geometry);
  // Rounded like walls: a convex corner of the block is cut away.
  assert.ok(!overlapsSolid(level, 3.02, 3.02, 0.01));
  assert.ok(overlapsSolid(level, 4.5, 3.5, 0.01));
  // Sight (ignoring half-walls) sees straight through the block.
  assert.ok(!overlapsSolid(level, 4.5, 3.5, 0.01, true));
  const world = createWorld(level);
  const ball = createBall({ x: 4.5, z: 6.5 });
  ball.vz = -4;
  world.balls.push(ball);
  run(world, 1.5);
  assert.ok(ball.z > 5, `bounced back off the half-wall, z=${ball.z}`);
});

test('a creeping ball heads for its spot friction aside, and is just a (draggy) ball again once it touches something', () => {
  const world = createWorld(room);
  const blob = createBall({ x: 2.5, z: 2.5 });
  blob.friction = 3;
  blob.crawl = { x: 6.5, z: 2.5, speed: 1.6, pulse: 0.6, hz: 2.2, t: 0, maxT: 5 };
  world.balls.push(blob);
  run(world, 4);
  assert.ok(Math.abs(blob.x - 6.5) < 0.05 && blob.crawl === null && blob.vx === 0, `crept to its spot and stopped, x=${blob.x}`);

  const world2 = createWorld(room);
  const blob2 = createBall({ x: 2.5, z: 2.5 });
  blob2.friction = 3;
  blob2.crawl = { x: 7.5, z: 2.5, speed: 1.6, pulse: 0.6, hz: 2.2, t: 0, maxT: 5 };
  const other = createBall({ x: 4.5, z: 2.5 });
  world2.balls.push(blob2, other);
  run(world2, 4);
  assert.equal(blob2.crawl, null, 'the bump ended its creep');
  assert.ok(blob2.x < 4.5, `it stopped short instead of creeping on, x=${blob2.x}`);
  assert.ok(other.x > 4.5, 'and it nudged the other ball');
});

test('Tap Shoes: a ball in passThrough rolls straight through you', () => {
  const world = createWorld(room);
  const hero = createBall({ x: 3, z: 5.5, kind: 'hero', id: 'h' });
  const e = createBall({ x: 4.5, z: 5.5, kind: 'enemy', id: 'e' });
  e.vx = -4;
  hero.passThrough = new Set([e]);
  world.balls.push(hero, e);
  for (let i = 0; i < 60; i++) stepWorld(world);
  assert.equal(hero.vx, 0, 'you are not knocked');
  assert.ok(e.x < hero.x, 'it went through');
  assert.ok(!world.events.some((ev) => ev.type === 'ball'));
});

// Arrow tiles (boosters): a fixed nudge along the arrows per tile rolled onto.
const kickSize = CONFIG.physics.boostShare * CONFIG.aim.maxLaunchSpeed;
/** A ball rolling along a long east-west hall of `cells` (one character a tile, after a plain floor run-up). */
function arrowHall(cells, vx, x = 2.5) {
  const row = `#S...${cells}${'.'.repeat(40 - cells.length)}#`;
  const level = parseLevel(`${'#'.repeat(row.length)}\n${row}\n${'#'.repeat(row.length)}`);
  const world = createWorld(level);
  const b = createBall({ x, z: 1.5 });
  b.vx = vx;
  world.balls.push(b);
  return { world, b, startCol: 5 };
}

test('an arrow with the grain adds boostShare of full power at once', () => {
  const { world, b } = arrowHall('>', CONFIG.aim.maxLaunchSpeed);
  let before = 0;
  while (b.x < 5) stepWorld(world);
  before = b.vx;
  stepWorld(world); // (the kick comes with the first step that starts on the tile)
  assert.ok(Math.abs(b.vx - (before + kickSize)) < 0.05, `${before.toFixed(2)} -> ${b.vx.toFixed(2)}`);
});

test('a run of arrows against the grain stops a full-power shot sooner than bare floor', () => {
  const stopX = (cells) => {
    const { world, b } = arrowHall(cells, CONFIG.aim.maxLaunchSpeed);
    for (let t = 0; t < 15 && (b.vx > 0 || b.vz !== 0); t += CONFIG.physics.step) stepWorld(world);
    return b.x;
  };
  const bare = stopX('');
  const against = stopX('<'.repeat(30));
  assert.ok(against < bare - 1, `stopped at ${against.toFixed(2)} against the arrows, ${bare.toFixed(2)} on bare floor`);
});

test('an arrow across the path nudges the ball sideways', () => {
  const { world, b } = arrowHall('v', 6);
  while (b.x < 5) stepWorld(world);
  stepWorld(world);
  assert.ok(Math.abs(b.vz - kickSize) < 0.05, `vz ${b.vz.toFixed(2)}`);
});

test('a ball set down on an arrow is left alone; one that stops on it is pushed off once', () => {
  const level = parseLevel('#######\n#S.>..#\n#######');
  const world = createWorld(level);
  const placed = createBall({ x: 3.5, z: 1.5 });
  world.balls.push(placed);
  run(world, 0.5);
  assert.equal(placed.x, 3.5, 'not kicked where it was placed');
  // One rolling slowly onto it, then stopping there, is pushed on east.
  const w2 = createWorld(parseLevel('##########\n#S.^.....#\n##########'));
  const b = createBall({ x: 2.6, z: 1.5 });
  b.vx = 1.6; // reaches the arrow tile (it nudges north into the wall), stops there...
  w2.balls.push(b);
  run(w2, 4);
  assert.ok(isAtRest(w2), 'it settles in the end (no endless kicks against the wall)');
});

test('a ball squeezed inside a chest against a wall gets out on the open side, not stuck', async () => {
  const { createStaticBox, staticContact } = await import('../src/physics.js');
  // A chest in a rounded top-right corner: the wall is right beside it.
  const level = parseLevel(`5######
#X...C#
#.....#
#.....#
#..S..#
#######`);
  const O = CONFIG.objects;
  for (const [dx, dz] of [[0.25, 0], [0.2, -0.1]]) {
    const world = createWorld(level);
    world.statics.push(createStaticBox({ x: 5.5, z: 1.5, halfX: O.chestHalfX, halfZ: O.chestHalfZ, kind: 'chest', id: 'c' }));
    const b = createBall({ x: 5.5 + dx, z: 1.5 + dz });
    world.balls.push(b);
    run(world, 5);
    const c = staticContact(b, world.statics[0]);
    assert.ok(!c || c.depth < 0.02, `still in the chest at ${b.x.toFixed(2)}, ${b.z.toFixed(2)}`);
    assert.ok(!overlapsSolid(level, b.x, b.z, b.radius - 0.02), 'and not in the wall');
  }
});

test('portals: rolling into one, out of its partner with the same speed and direction, and not straight back', () => {
  const level = parseLevel('###########\n#S.@...@..#\n#.........#\n###########');
  const world = createWorld(level);
  const b = createBall({ x: 2.5, z: 1.5 });
  b.vx = 3;
  world.balls.push(b);
  let jump = null;
  for (let t = 0; t < 2 && !jump; t += CONFIG.physics.step) {
    stepWorld(world);
    jump = world.events.find((e) => e.type === 'portal');
    if (!jump) world.events.length = 0;
  }
  assert.ok(jump, 'it went through');
  assert.equal(jump.color, 'blue');
  assert.deepEqual(jump.to, { x: 7.5, z: 1.5 });
  assert.ok(b.vx > 2.5 && b.vz === 0, 'same direction, about the same speed');
  // It rolls on east off the exit without jumping back.
  world.events.length = 0;
  for (let t = 0; t < 0.5; t += CONFIG.physics.step) stepWorld(world);
  assert.ok(!world.events.some((e) => e.type === 'portal'), 'no bounce back');
  assert.ok(b.x > 7.5);
});

test('portals: a ball at rest on one, or set down on one, is left alone', () => {
  const level = parseLevel('#########\n#S.@..@.#\n#########');
  const world = createWorld(level);
  const b = createBall({ x: 3.5, z: 1.5 });
  world.balls.push(b);
  for (let t = 0; t < 0.5; t += CONFIG.physics.step) stepWorld(world);
  assert.equal(b.x, 3.5);
});

test('portals come in pairs: a lone portal is an error', () => {
  assert.throws(() => parseLevel('#######\n#S.@.X#\n#######'), /blue portals/);
  assert.throws(() => parseLevel('#######\n#S&&&X#\n#######'), /green portals/);
  assert.equal(parseLevel('#######\n#S@.@X#\n#######').portals.length, 2);
});

test('portals pull gently: a ball rolling past just outside one is drawn in; one well clear is not', () => {
  const run = (z, speed) => {
    const level = parseLevel('#############\n#S..........#\n#...........#\n#.....@....@#\n#...........#\n#...........#\n#############');
    const world = createWorld(level);
    const b = createBall({ x: 1.5, z });
    b.vx = speed;
    world.balls.push(b);
    let jumped = false;
    for (let t = 0; t < 4 && !jumped; t += CONFIG.physics.step) {
      stepWorld(world);
      jumped = world.events.some((e) => e.type === 'portal');
      world.events.length = 0;
    }
    return { jumped, b };
  };
  // The blue portal's middle is at z 3.5; a ball goes in from 0.5 off it, and is drawn in from further.
  assert.ok(!run(3.5 + 0.4, 0).jumped, '(a ball at rest is never pulled)');
  for (const speed of [5, 8, 10]) assert.ok(run(3.5 + 0.7, speed).jumped, `0.7 off its middle at ${speed} tiles/s: drawn in`);
  const clear = run(3.5 + 1.1, 8);
  assert.ok(!clear.jumped, 'well clear: no');
});

test('a fast ball that rolls visibly over a portal goes in; one that clears it does not', () => {
  const level = parseLevel('1##########\n#.........#\n#.........#\n#....&....#\n#.........#\n#.........#\n#S......&.#\n###########');
  const goesIn = (off, speed) => {
    const world = createWorld(level);
    const b = createBall({ x: 1.6, z: 3.5 + off, kind: 'hero' });
    b.vx = speed;
    world.balls.push(b);
    for (let i = 0; i < 200 && b.x < 7; i++) {
      stepWorld(world);
      if (world.events.some((e) => e.type === 'portal')) return true;
    }
    return false;
  };
  for (const speed of [4, 7, 10]) {
    assert.ok(goesIn(0.52, speed), `half a tile off, at ${speed}`);
    assert.ok(!goesIn(0.77, speed), `clear of the disc, at ${speed}`); // (disc 0.44 + ball 0.325)
  }
});
