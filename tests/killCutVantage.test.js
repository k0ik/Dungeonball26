import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseVantage } from '../src/killCutVantage.js';
import { parseLevel } from '../src/level.js';

// An open 20×20 room, seen from the usual camera's direction (yaw 30°).
const rows = ['#'.repeat(20)];
for (let i = 0; i < 18; i++) rows.push(`#${'.'.repeat(18)}#`);
rows.push('#'.repeat(20));
rows[10] = `#........S.........#`;
const level = parseLevel(rows.join('\n'));
const toward = { x: Math.sin(Math.PI / 6), z: Math.cos(Math.PI / 6) };
const side = (line, x, z) => line.x * z - line.z * x;
const sameSide = (hero, impact, spot) => {
  const line = { x: impact.x - hero.x, z: impact.z - hero.z };
  const usual = side(line, toward.x, toward.z) / Math.hypot(line.x, line.z);
  return Math.abs(usual) <= 0.1 || side(line, spot.x - impact.x, spot.z - impact.z) * usual >= 0;
};

test('balls blocking the near side no longer push the kill cam across the line of action', () => {
  // A case the old choice got wrong: it cut to (9.5, 14), across the line.
  const hero = { x: 9.5016, z: 7.5502 };
  const impact = { x: 10, z: 10 };
  const balls = [
    { x: 13.159, z: 13.271 },
    { x: 12.545, z: 11.546 },
    { x: 8.396, z: 12.166 },
    { x: 11.707, z: 14.124 },
  ];
  const line = { x: impact.x - hero.x, z: impact.z - hero.z };
  const spot = chooseVantage(level, balls, hero, impact, line, toward);
  assert.ok(!spot || sameSide(hero, impact, spot), `cut to ${JSON.stringify(spot)}, across the line`);
});

test('across many random setups, every cut stays on the usual camera side', () => {
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let cuts = 0;
  for (let k = 0; k < 2000; k++) {
    const r = rnd() * Math.PI * 2;
    const hero = { x: 10 - Math.cos(r) * 2.5, z: 10 - Math.sin(r) * 2.5 };
    const impact = { x: 10, z: 10 };
    const balls = Array.from({ length: 4 }, () => ({ x: 6 + rnd() * 8, z: 10 + rnd() * 5 }));
    const spot = chooseVantage(level, balls, hero, impact, { x: impact.x - hero.x, z: impact.z - hero.z }, toward);
    if (!spot) continue;
    cuts++;
    assert.ok(sameSide(hero, impact, spot), `setup ${k}: across the line`);
  }
  assert.ok(cuts > 1000, `most setups still get a cut (${cuts})`);
});
