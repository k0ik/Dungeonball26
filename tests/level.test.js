import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseLevel, isSolid, isHazard, tileAt, LEGEND, coinStrips } from '../src/level.js';

const levelsDir = new URL('../src/levels/', import.meta.url);

test('every shipped level parses', () => {
  for (const file of readdirSync(levelsDir).filter((f) => f.endsWith('.txt'))) {
    const level = parseLevel(readFileSync(new URL(file, levelsDir), 'utf8'), file);
    assert.ok(level.start, `${file} has a start`);
    assert.ok(level.exits.length > 0, `${file} has an exit`);
  }
});

test('level 1 matches the design doc: 12x33, enemies of levels 1 to 3', () => {
  const level = parseLevel(readFileSync(new URL('long-hall.txt', levelsDir), 'utf8'));
  assert.equal(level.width, 12);
  assert.equal(level.height, 33);
  assert.deepEqual([...new Set(level.enemies.map((e) => e.level))].sort(), [1, 2, 3]);
});

test('One Key matches the design doc', () => {
  const k = parseLevel(readFileSync(new URL('one-key.txt', levelsDir), 'utf8'));
  assert.deepEqual([k.width, k.height], [12, 21]);
  assert.deepEqual(k.enemies.map((e) => e.level).sort(), [1, 2]);
  assert.deepEqual(k.doors.map((d) => d.color), ['red']);
  assert.deepEqual(k.keys.map((d) => d.color), ['red']);
});

test('parses the illustrative level from the design doc', () => {
  const level = parseLevel(`#########
####X####
#.......#
#.......#
###R#####
#.......#
#.O.1.O.#
#.......#
#.C.r...#
#.......#
#...S...#
#########`);
  assert.deepEqual(level.start, { col: 4, row: 10 });
  assert.deepEqual(level.doors, [{ col: 3, row: 4, color: 'red' }]);
  assert.deepEqual(level.keys, [{ col: 4, row: 8, color: 'red' }]);
  assert.equal(level.barrels.length, 2);
  assert.equal(level.chests.length, 1);
  assert.ok(isSolid(level, 3, 4), 'closed door is solid');
  assert.ok(isSolid(level, -1, 0), 'out of bounds is solid');
  assert.ok(!isSolid(level, 4, 9), 'start is floor');
});

test('legend covers every character in the design doc table', () => {
  for (const ch of '#.SXOCE12345rbyRBY*$') assert.ok(LEGEND[ch], `legend has '${ch}'`);
});

test('rejects bad levels with a useful message', () => {
  assert.throws(() => parseLevel('###\n#S#\n##'), /row 3/);
  assert.throws(() => parseLevel('###\n#Q#\n###'), /unknown tile 'Q'/);
  assert.throws(() => parseLevel('###\n#.#\n###'), /no hero start/);
});

/** Tiles reachable from the start by 4-way moves over non-solid tiles (not into pits or lava: a ball falls in). */
function reachable(level) {
  const seen = new Set();
  const queue = [[level.start.col, level.start.row]];
  while (queue.length) {
    const [c, r] = queue.pop();
    const id = `${c},${r}`;
    if (seen.has(id) || isSolid(level, c, r) || isHazard(tileAt(level, c, r))) continue;
    seen.add(id);
    queue.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
    // A portal leads to its partner.
    const p = level.portals?.find((q) => q.col === c && q.row === r);
    const twin = p && level.portals.find((q) => q !== p && q.color === p.color);
    if (twin) queue.push([twin.col, twin.row]);
  }
  return seen;
}

test('every shipped level can be finished: keys open doors, which reach more keys, and finally the exit', () => {
  for (const file of readdirSync(levelsDir).filter((f) => f.endsWith('.txt'))) {
    const level = parseLevel(readFileSync(new URL(file, levelsDir), 'utf8'), file);
    const exitReached = () => level.exits.some((e) => reachable(level).has(`${e.col},${e.row}`));
    assert.ok(!level.doors.length || !exitReached(), `${file}: the doors really guard the exit`);
    // Keep taking every key you can reach and opening its doors, until nothing changes.
    const held = new Set();
    for (let changed = true; changed; ) {
      changed = false;
      const seen = reachable(level);
      for (const k of level.keys) {
        if (held.has(k) || !seen.has(`${k.col},${k.row}`)) continue;
        held.add(k);
        changed = true;
        for (const d of level.doors) if (d.color === k.color) level.tiles[d.row][d.col] = 'floor';
      }
    }
    assert.equal(held.size, level.keys.length, `${file}: every key can be reached`);
    assert.ok(exitReached(), `${file}: exit reachable`);
  }
});

test('coins that touch side by side form one strip; diagonal or separate ones do not', () => {
  const level = parseLevel(`#######
#****.#
#.....#
#.*..*#
#..*.*#
#S...*#
#######`);
  assert.equal(level.coins.length, 9);
  assert.ok(!isSolid(level, 1, 1), 'a coin tile is floor');
  const sizes = coinStrips(level).map((s) => s.length).sort();
  // the row of 4, the column of 3, and two lone diagonal coins
  assert.deepEqual(sizes, [1, 1, 3, 4]);
});

test('species letters place typed enemies; the levels line under the grid sets their levels in reading order', () => {
  const level = parseLevel(`
#######
#i.g.h#
#.1.p.#
#..S..#
#######
levels: 3 2`);
  const types = level.enemies.map((e) => `${e.type ?? 'basic'}${e.level}`);
  // i (3), golem (no level, no entry), h (2), then p with no entry left (1).
  assert.deepEqual(types, ['ice3', 'golem1', 'ghost2', 'basic1', 'rubber1']);
  assert.throws(() => parseLevel('#####\n#iS.#\n#####\nlevels: 7'), /1 to 5/);
});

test('rounded holes: a lone lava tile on a curviness-5 level is a circle; floor fills its corners', async () => {
  const { holeAt } = await import('../src/hazardShape.js');
  const level = parseLevel(['5######', '#.....#', '#..~..#', '#.....#', '#S...X#', '#######'].join('\n'));
  assert.equal(holeAt(level, 3.5, 2.5)?.kind, 'lava', 'centre');
  assert.equal(holeAt(level, 3.05, 2.05), null, 'its corner is floor');
  assert.equal(holeAt(level, 3.1, 2.5)?.kind, 'lava', 'edge middle');
  const square = parseLevel(['1######', '#.....#', '#..~..#', '#.....#', '#S...X#', '#######'].join('\n'));
  assert.equal(holeAt(square, 3.05, 2.05)?.kind, 'lava', 'square level: the whole tile');
});

test("rounded holes: a floor tile's corner poking into lava is lava", async () => {
  const { holeAt } = await import('../src/hazardShape.js');
  // An L of lava round the floor tile at (2, 2): its bottom-right corner sticks into it.
  const level = parseLevel(['5######', '#.....#', '#.....#', '#..~~.#', '#..~~.#', '#S...X#', '#######'].join('\n').replace('#..~~.#\n#..~~.#', '#...~.#\n#..~~.#'));
  assert.equal(holeAt(level, 3.97, 3.97)?.kind, 'lava', 'the floor corner is rounded off into the lava');
  assert.equal(holeAt(level, 3.5, 3.5), null, 'the rest of the tile is floor');
});

test('a theme line under the grid picks the level theme (the dungeon without one)', () => {
  const grid = '#####\n#S.X#\n#####';
  assert.equal(parseLevel(grid).theme, 'dungeon');
  assert.equal(parseLevel(`${grid}\ntheme: meadow`).theme, 'meadow');
  assert.equal(parseLevel(`${grid}\ntheme: palace`).theme, 'palace');
  assert.equal(parseLevel(`${grid}\ntheme: caverns`).theme, 'caverns');
  const withLevels = parseLevel('######\n#Si.X#\n######\nlevels: 2\ntheme: Meadow'); // either order, any case
  assert.equal(withLevels.theme, 'meadow');
  assert.equal(withLevels.enemies[0].level, 2);
  assert.throws(() => parseLevel(`${grid}\ntheme: moon`), /unknown theme/);
});

test('e is an All-Seeing Eye, with a level from the levels line', async () => {
  const { parseLevel } = await import('../src/level.js');
  const level = parseLevel(`#####
#e.S#
#.X.#
#####
levels: 2`);
  assert.equal(level.enemies[0].type, 'eye');
  assert.equal(level.enemies[0].level, 2);
});

test('placed pickups: + is a potion, / a sword, ] a shield, on floor', () => {
  const lvl = parseLevel('#####\n#+/]#\n#.X.#\n#.S.#\n#####');
  assert.deepEqual(lvl.pickups.map((p) => [p.kind, p.col, p.row]), [['potion', 1, 1], ['sword', 2, 1], ['shield', 3, 1]]);
  assert.equal(tileAt(lvl, 2, 1), 'floor');
});
