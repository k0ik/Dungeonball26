import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sightReach, canSee } from '../src/sight.js';
import { parseLevel } from '../src/level.js';
import { createBall, createStaticCircle } from '../src/physics.js';
import { CONFIG } from '../src/config.js';

const R = CONFIG.ball.diameter / 2;
const range = CONFIG.enemy.sightRange;

test('in an open room the sight area is a full disc of sight range', () => {
  const rows = ['#'.repeat(21)];
  for (let i = 0; i < 19; i++) rows.push(`#${'.'.repeat(19)}#`);
  rows.push('#'.repeat(21));
  rows[19] = `#S${'.'.repeat(18)}#`;
  const level = parseLevel(rows.join('\n'));
  const enemy = createBall({ x: 10.5, z: 10.5, kind: 'enemy', id: 'e' });
  const reach = sightReach(level, enemy, [enemy], [], R, range, 32);
  assert.ok(reach.every((d) => Math.abs(d - range) < 1e-9));
});

test('walls and barrels cut the sight area short, matching canSee', () => {
  const level = parseLevel(['###########', '#.........#', '#....#....#', '#.........#', '#S........#', '###########'].join('\n'));
  const enemy = createBall({ x: 2.5, z: 2.5, kind: 'enemy', id: 'e' });
  const barrel = createStaticCircle({ x: 2.5, z: 4.2, radius: 0.34, kind: 'barrel', id: 'b' });
  const rays = 64;
  const reach = sightReach(level, enemy, [enemy], [barrel], R, range, rays);
  // East runs into the wall block at column 5; south into the barrel.
  assert.ok(reach[0] < 2.2, `east ${reach[0]}`);
  assert.ok(reach[rays / 4] < 1.5, `south ${reach[rays / 4]}`);
  // Spot checks against canSee: just inside a ray's reach is seen, just past it isn't.
  for (let i = 0; i < rays; i += 4) {
    const a = (i / rays) * Math.PI * 2;
    for (const [d, seen] of [[reach[i] - 0.1, true], [reach[i] + 0.15, false]]) {
      if (d <= 0.1 || d >= range) continue;
      const hero = { x: enemy.x + Math.cos(a) * d, z: enemy.z + Math.sin(a) * d, radius: R };
      if (hero.x < 1 + R || hero.x > 10 - R || hero.z < 1 + R || hero.z > 5 - R) continue; // stay on the floor
      assert.equal(canSee(level, enemy, hero, [enemy], [barrel]), seen, `ray ${i} at ${d.toFixed(2)}`);
    }
  }
});
