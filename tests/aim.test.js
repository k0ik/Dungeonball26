import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shotFromDrag, canGrab, previewPath, heldShot } from '../src/aim.js';
import { parseLevel } from '../src/level.js';
import { createWorld, createBall, stepWorld, isAtRest, applyBumperKick, applyBumperKicks } from '../src/physics.js';
import { CONFIG } from '../src/config.js';

const A = CONFIG.aim;
const hero = { x: 5, z: 5, radius: CONFIG.ball.diameter / 2 };

test('releasing inside the cancel radius cancels', () => {
  assert.equal(shotFromDrag(hero, { x: 5.3, z: 5 }).cancel, true);
});

test('pull-back fires the opposite way, power rises along the curve with drag distance', () => {
  const half = shotFromDrag(hero, { x: 5, z: 5 + (A.cancelRadius + A.fullPowerDrag) / 2 });
  assert.equal(half.cancel, false);
  assert.ok(Math.abs(half.fill - 0.5 ** A.powerCurve) < 1e-9, 'half the drag range gives less than half power');
  assert.ok(Math.abs(half.speed - A.maxLaunchSpeed * 0.5 ** A.powerCurve) < 1e-9);
  assert.ok(half.dirZ < -0.999, 'dragging toward +z launches toward -z');
  assert.equal(shotFromDrag(hero, { x: 1, z: 5 }).speed, A.maxLaunchSpeed, 'clamped at full');
});

test('grab only near the hero', () => {
  assert.ok(canGrab(hero, { x: 5.5, z: 5.5 }));
  assert.ok(!canGrab(hero, { x: 7, z: 5 }));
});

const hall = parseLevel(['#'.repeat(40), '#S' + '.'.repeat(37) + '#', '#'.repeat(40)].join('\n'));

test('preview length follows shot power and ends where the ball stops', () => {
  const start = { x: 1.5, z: 1.5, radius: hero.radius };
  for (const speed of [2, 5, 8]) {
    const p = previewPath(hall, start, 1, 0, speed);
    assert.equal(p.stopped, true);
    assert.equal(p.bends, 0);
    // The real shot, for comparison.
    const world = createWorld(hall);
    const ball = createBall({ x: 1.5, z: 1.5 });
    ball.vx = speed;
    world.balls.push(ball);
    while (!isAtRest(world)) stepWorld(world);
    const end = p.points.at(-1);
    assert.ok(Math.abs(end.x - ball.x) < 1e-9, `speed ${speed}: preview ${end.x} vs shot ${ball.x}`);
  }
  const soft = previewPath(hall, start, 1, 0, 2).points.at(-1).x;
  const hard = previewPath(hall, start, 1, 0, 8).points.at(-1).x;
  assert.ok(hard > soft + 3);
});

test('preview shows one bounce, then stops at the next contact', () => {
  const box = parseLevel('#####\n#...#\n#.S.#\n#...#\n#####');
  const p = previewPath(box, { x: 2.5, z: 2.5, radius: hero.radius }, Math.SQRT1_2, -Math.SQRT1_2, A.maxLaunchSpeed);
  assert.equal(p.bends, 1);
  assert.equal(p.stopped, false);
  assert.equal(p.points.length, 3);
});

test('a preview cut short at its second wall says which way the ball carries on', () => {
  const box = parseLevel('#####\n#...#\n#.S.#\n#...#\n#####');
  const p = previewPath(box, { x: 2.5, z: 2.5, radius: hero.radius }, Math.SQRT1_2, -Math.SQRT1_2, A.maxLaunchSpeed);
  assert.equal(p.end.kind, 'wall');
  assert.ok(p.end.out && p.end.out.speed > 0, 'it still has speed');
  assert.ok(Math.abs(Math.hypot(p.end.out.x, p.end.out.z) - 1) < 1e-9, 'a unit direction');
  // It leaves the wall it ended at: back toward the box's middle.
  const mid = { x: 2.5 - p.end.x, z: 2.5 - p.end.z };
  assert.ok(p.end.out.x * mid.x + p.end.out.z * mid.z > 0);
});

test('lift-off guard: a small last-moment wobble fires the shot shown a moment earlier', () => {
  const G = { liftGuardMs: 90, liftGuardPx: 10 };
  const shot = (dirX) => ({ dirX, dirZ: 0, speed: 5, cancel: false });
  const frames = [
    { t: 0, x: 100, y: 100, shot: shot(1) },
    { t: 50, x: 100, y: 100, shot: shot(1) },
    { t: 100, x: 100, y: 100, shot: shot(1) }, // settled, the player looking at this
    { t: 183, x: 104, y: 103, shot: shot(0.9) }, // the finger rolls as it lifts
  ];
  const held = heldShot(frames, 200, G);
  assert.equal(held.shot.dirX, 1, 'the settled shot fires');
  assert.equal(held.ms, 100);
  assert.equal(held.px, 5);
  // A real move (a flick) fires as it stands.
  const flick = [...frames.slice(0, 3), { t: 183, x: 130, y: 140, shot: shot(0.5) }];
  assert.equal(heldShot(flick, 200, G), null);
  // Nothing old enough yet, or the guard off: nothing held.
  assert.equal(heldShot(frames, 60, G), null);
  assert.equal(heldShot(frames, 200, { ...G, liftGuardMs: 0 }), null);
  // Held still all along: the newest frame is old enough itself, so it fires.
  assert.equal(heldShot(frames.slice(0, 3), 300, G), null);
});

test('an enemy in the way ends the preview at the contact, with a split for both balls', () => {
  const start = { x: 1.5, z: 1.5, radius: hero.radius };
  const clear = previewPath(hall, start, 1, 0, 8);
  const blocked = previewPath(hall, start, 1, 0, 8, [{ x: 5, z: 1.5, radius: hero.radius, kind: 'enemy', hp: 5, maxHp: 5, level: 1 }]);
  assert.equal(clear.end.kind, 'stop');
  assert.equal(blocked.end.kind, 'ball');
  assert.equal(blocked.points.length, 2, 'start and the contact');
  assert.ok(blocked.points[1].x < 5 - hero.radius, 'ends at the enemy, not past it');
  assert.ok(blocked.end.arrival > 0 && blocked.end.arrival <= 8);
  // Head-on with an equal weight: the enemy rolls on, the hero nearly stops.
  const { hero: h, other: o } = blocked.split;
  assert.ok(o.speed > h.speed * 5, `enemy ${o.speed} vs hero ${h.speed}`);
  assert.ok(o.points.at(-1).x > 5, 'the enemy line runs on down the hall');
});

test('the split follows weight: a heavy enemy sends you back', () => {
  const start = { x: 1.5, z: 1.5, radius: hero.radius };
  const brute = previewPath(hall, start, 1, 0, 8, [{ x: 5, z: 1.5, radius: hero.radius, kind: 'enemy', hp: 9, maxHp: 9, level: 1, mass: 3 }]);
  const { hero: h, other: o } = brute.split;
  assert.ok(h.points.at(-1).x < h.points[0].x, 'the hero comes back the way it came');
  assert.ok(o.speed < 8 / 2, 'the Brute barely moves');
});

test('a killing blow leaves no enemy line', () => {
  const start = { x: 1.5, z: 1.5, radius: hero.radius };
  const p = previewPath(hall, start, 1, 0, 8, [{ x: 5, z: 1.5, radius: hero.radius, kind: 'enemy', hp: 1, maxHp: 1, level: 1 }]);
  assert.equal(p.end.kind, 'ball');
  assert.equal(p.split.other, null);
  assert.ok(p.split.hero.points.length >= 2);
});

import { createStaticCircle } from '../src/physics.js';

test('a barrel in the way bends the preview', () => {
  const start = { x: 1.5, z: 1.5, radius: hero.radius };
  const barrel = createStaticCircle({ x: 5, z: 1.5, radius: 0.34, kind: 'barrel', id: 'b' });
  const p = previewPath(hall, start, 1, 0, 8, [], [barrel]);
  assert.equal(p.bends, 1);
  assert.ok(p.points[1].x < 5 - 0.34, 'bends at the barrel');
});

test('the preview matches the real shot, kills and barrels included', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseLevel: parse, tileCenter } = await import('../src/level.js');
  const { createObjects, resolveObjects } = await import('../src/objects.js');
  const { createCombat, createEnemy } = await import('../src/combat.js');
  const text = readFileSync(new URL('../src/levels/long-hall.txt', import.meta.url), 'utf8');
  for (let i = 0; i < 80; i++) {
    const level = parse(text);
    const world = createWorld(level);
    const hero = Object.assign(createBall({ ...tileCenter(level.start), kind: 'hero', id: 'hero' }), { hp: 10, maxHp: 10, atk: 1, shield: false });
    world.balls.push(hero);
    world.statics = createObjects(level);
    // Every other enemy dies in one hit, so killing blows (which ricochet) come up.
    level.enemies.forEach((e, n) => world.balls.push(Object.assign(createEnemy({ ...tileCenter(e), level: e.level, id: `e${n}` }), n % 2 ? {} : { hp: 1 })));
    const a = (i / 80) * Math.PI * 2;
    const speed = 3 + (i % 7);
    // Every third shot with Athletic and Elasticity, which the preview must include too.
    const cards = i % 3 === 0;
    if (cards) hero.friction = CONFIG.cards.athleticFriction;
    const kick = cards ? CONFIG.cards.elasticityKick : 0;
    const prev = previewPath(level, hero, Math.cos(a), Math.sin(a), speed, world.balls.filter((b) => b !== hero), world.statics, { kick });
    const combat = createCombat();
    combat.beginShot();
    hero.vx = Math.cos(a) * speed;
    hero.vz = Math.sin(a) * speed;
    const contacts = [{ x: hero.x, z: hero.z }];
    const kicks = new Map();
    for (let s = 0; s < 2000 && contacts.length < prev.points.length; s++) {
      stepWorld(world);
      const touched = world.events.some((ev) => ev.ball === hero || ev.a === hero || ev.b === hero);
      combat.resolve(world, hero);
      resolveObjects(world, hero);
      applyBumperKicks(world, kicks, CONFIG.aim.maxLaunchSpeed, kick ? { ball: hero, kick, perBumper: CONFIG.cards.elasticityKicksPerBumper } : null);
      world.events.length = 0;
      if (touched) contacts.push({ x: hero.x, z: hero.z });
      if (hero.vx === 0 && hero.vz === 0) contacts.push({ x: hero.x, z: hero.z });
    }
    const k = Math.min(contacts.length, prev.points.length) - 1;
    const err = Math.hypot(contacts[k].x - prev.points[k].x, contacts[k].z - prev.points[k].z);
    assert.ok(err < 0.01, `shot ${i} (angle ${a.toFixed(2)}, speed ${speed}) ends ${err.toFixed(2)} tiles from its preview`);
  }
});

test('with a drag length, cancelling and power go by the drag, not the pointer on the ground', () => {
  const hero = { x: 5, z: 5 };
  // Pointer far away on the ground, but a short drag on screen: cancelled.
  assert.equal(shotFromDrag(hero, { x: 5, z: 9 }, A.cancelRadius * 0.5).cancel, true);
  // Pointer close on the ground, but a full-length drag: full power.
  assert.equal(shotFromDrag(hero, { x: 5, z: 5.3 }, A.fullPowerDrag).speed, A.maxLaunchSpeed);
});

test('a preview that rolls onto the exit ends there', () => {
  const lvl = parseLevel(['#########', '#S.....X#', '#########'].join('\n'));
  const p = previewPath(lvl, { x: 1.5, z: 1.5, radius: hero.radius }, 1, 0, 8);
  assert.equal(p.end.kind, 'exit');
  assert.equal(p.end.col, 7);
  assert.ok(p.points.at(-1).x >= 7 && p.points.at(-1).x < 8, 'ends on the exit tile, no bounce off the wall past it');
});

test('the preview passes through a door you hold the key for (or pick up on the way), and stops at one you don\'t', () => {
  const lvl = parseLevel(['#'.repeat(20), '#S.......B.........#', '#'.repeat(20)].join('\n'));
  const start = { x: 1.5, z: 1.5, radius: hero.radius };
  const shut = previewPath(lvl, start, 1, 0, 8);
  assert.equal(shut.end.kind, 'wall', 'without the key the door is a wall');
  const held = previewPath(lvl, start, 1, 0, 8, [], [], { keys: ['blue'] });
  assert.ok(held.points.at(-1).x > 10, 'with the key the line runs on through');
  const found = previewPath(lvl, start, 1, 0, 8, [], [], { items: [{ kind: 'key', color: 'blue', x: 4.5, z: 1.5 }] });
  assert.ok(found.points.at(-1).x > 10, 'a key picked up on the way opens it too');
  const wrong = previewPath(lvl, start, 1, 0, 8, [], [], { keys: ['red'] });
  assert.equal(wrong.end.kind, 'wall', 'the wrong key does nothing');
  assert.equal(lvl.tiles[1][9], 'door', 'the real level is untouched');
  assert.ok(!lvl.doors[0].open);
});

test('a sword picked up on the way counts for the hit in the preview', () => {
  const start = { x: 1.5, z: 1.5, radius: hero.radius, atk: CONFIG.hero.atk };
  const enemy = () => [{ x: 8.5, z: 1.5, radius: hero.radius, kind: 'enemy', hp: 3, maxHp: 3, level: 1 }];
  const bare = previewPath(hall, start, 1, 0, 8, enemy());
  assert.ok(bare.split.other, 'without the sword it survives and rolls on');
  const armed = previewPath(hall, start, 1, 0, 8, enemy(), [], { items: [{ kind: 'sword', x: 4.5, z: 1.5 }] });
  assert.equal(armed.split.other, null, 'with the sword picked up first, the hit kills it');
});
