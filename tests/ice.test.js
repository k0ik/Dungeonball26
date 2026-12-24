import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/level.js';
import { createWorld, createBall, stepWorld, speedOf } from '../src/physics.js';
import { createEnemy } from '../src/combat.js';
import { createIce, meltIce, stepIce } from '../src/ice.js';
import { CONFIG } from '../src/config.js';

const room = parseLevel(`
############
#..........#
#..........#
#S.........#
############`);

const roll = (world, ice, move, steps = 120) => {
  for (let i = 0; i < steps; i++) {
    stepWorld(world);
    stepIce(world, room, ice, move);
    world.events.length = 0;
  }
};

test('a moving Ice ball ices every floor tile it crosses', () => {
  const world = createWorld(room);
  const e = createEnemy({ x: 1.5, z: 1.5, level: 1, id: 'i', type: 'ice' });
  e.vx = 6;
  world.balls.push(e);
  const ice = createIce();
  roll(world, ice, 1);
  assert.ok(ice.size >= 5, `${ice.size} puddles`);
  for (const p of ice.values()) assert.equal(p.row, 1);
  assert.ok(ice.has('1,1'));
});

test('a ball rolling onto a puddle is kicked once per puddle per move', () => {
  const ice = createIce();
  ice.set('3,2', { col: 3, row: 2, move: 1, boosted: new Set() });
  const run = (withIce) => {
    const world = createWorld(room);
    const b = createBall({ x: 1.5, z: 2.5, kind: 'hero', id: 'h' });
    b.vx = 4;
    world.balls.push(b);
    roll(world, withIce, 1, 60);
    return { b, speed: speedOf(b) };
  };
  const plain = run(createIce());
  const iced = run(ice);
  assert.ok(iced.speed > plain.speed + CONFIG.enemy.types.ice.puddleKick * 0.9);
  assert.ok(ice.get('3,2').boosted.has(iced.b));
});

test('puddles last out their move and the next, then melt', () => {
  const ice = createIce();
  ice.set('1,1', { col: 1, row: 1, move: 1, boosted: new Set(['x']) });
  meltIce(ice, 2);
  assert.ok(ice.has('1,1'));
  assert.equal(ice.get('1,1').boosted.size, 0);
  meltIce(ice, 3);
  assert.equal(ice.size, 0);
});

test('goop from a Sticky Icky drags a ball rolling over it', () => {
  const run = (withGoop) => {
    const world = createWorld(room);
    const b = createBall({ x: 1.5, z: 2.5, kind: 'hero', id: 'h' });
    b.vx = 4;
    world.balls.push(b);
    const ice = createIce();
    if (withGoop) for (let c = 2; c <= 6; c++) ice.set(`${c},2`, { col: c, row: 2, move: 1, kind: 'goop', boosted: new Set() });
    roll(world, ice, 1, 120);
    return b.x;
  };
  assert.ok(run(true) < run(false) - 1, 'it stops well short');
});

test('a moving Sticky Icky lays goop, replacing ice', () => {
  const world = createWorld(room);
  const e = createEnemy({ x: 1.5, z: 1.5, level: 1, id: 's', type: 'sticky' });
  e.vx = 6;
  world.balls.push(e);
  const ice = createIce();
  ice.set('2,1', { col: 2, row: 1, move: 1, kind: 'ice', boosted: new Set() });
  roll(world, ice, 1);
  assert.equal(ice.get('2,1').kind, 'goop');
  assert.ok([...ice.values()].every((p) => p.kind === 'goop'));
});

test('no ice or goop is laid on lava or a pit, only on the floor beside them', () => {
  const level = parseLevel('########\n#S~_..X#\n########');
  for (const type of ['ice', 'sticky']) {
    const world = createWorld(level);
    const ball = createEnemy({ x: 0, z: 0, level: 1, type });
    world.balls.push(ball);
    const ice = createIce();
    ball.vx = 1;
    // (Carried across tile by tile, as over a hole's rounded corner.)
    for (const col of [2, 3, 4]) {
      ball.x = col + 0.5;
      ball.z = 1.5;
      stepIce(world, level, ice, 1);
    }
    assert.deepEqual([...ice.keys()], ['4,1'], type);
  }
});
