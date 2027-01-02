// Slingshot aim: press on the hero, drag away from the target, release to fire
// the opposite way. Everything is measured on the ground plane, in tiles.

import { CONFIG } from './config.js';
import { createWorld, createBall, stepWorld, applyBumperKicks, applyRubberRebound } from './physics.js';
import { createIce, copyIce, meltIce, stepIce } from './ice.js';
import { createCombat } from './combat.js';
import { resolveObjects, blastObjects } from './objects.js';
import { tileAt } from './level.js';
import { openDoors } from './doors.js';
import { canCollect, collect } from './loot.js';

const A = CONFIG.aim;
const RUBBER = CONFIG.enemy.types.rubber;
const BOMB = CONFIG.enemy.types.bomb;

/**
 * Turn a drag point into a shot. `fill` is 0..1 of full power;
 * `cancel` is true while the pointer is inside the cancel radius.
 */
export function shotFromDrag(hero, pointer, dragDist = null) {
  const dx = hero.x - pointer.x;
  const dz = hero.z - pointer.z;
  const dist = Math.hypot(dx, dz);
  // Cancel by the drag's length (at the resting scale) when given, so the
  // cancel ring is the same size on screen at any zoom.
  if ((dragDist ?? dist) < A.cancelRadius) return { cancel: true, fill: 0, speed: 0, dirX: 0, dirZ: 0 };
  // Power comes from `dragDist` when given: the drag's length on screen in
  // tiles at the resting scale, the same in every direction (on the ground,
  // an up-or-down drag covers more tiles than a sideways one, foreshortened).
  const t = Math.max(0, Math.min(1, ((dragDist ?? dist) - A.cancelRadius) / (A.fullPowerDrag - A.cancelRadius)));
  const fill = t ** A.powerCurve; // gentle near the ball, steeper further out
  return { cancel: false, fill, speed: fill * A.maxLaunchSpeed, dirX: dx / dist, dirZ: dz / dist };
}

export function canGrab(hero, pointer) {
  return Math.hypot(pointer.x - hero.x, pointer.z - hero.z) <= A.grabRadius;
}

/**
 * Aim preview: run the shot through the real rules on a ghost ball, so the
 * path ends where the ball would stop, with the same friction and bounce
 * losses. Everything else is copied in, not shared: enemies (with their HP)
 * and barrels and chests (with their cracks), and the real combat and object
 * rules run on the copies, so a killing blow ricochets, a barrel on its
 * second crack breaks and gets out of the way, and a red barrel goes off,
 * exactly as in the real shot. `hero` supplies position, ATK, HP and friction;
 * `kick` and `barrelHits` carry card effects (Bouncy Britches, Cooper's Hammer: the hero's barrel hits);
 * `ice` (the board's puddles) and `move` (the shot's move number) make the
 * path speed up over ice, with Ice balls icing the floor as they go.
 * `items` (the floor pickups), `keys` (the key colours held) and `noKeys`
 * (the Locksmith) play pickups and doors as the real shot does: the ghost
 * takes a sword (its +ATK counts for the hits after it), a shield, a potion
 * or a key it rolls over, and a door opens as it comes up to it holding the
 * key, on a copy of the level's tiles. Red barrels hurt the ball they go off
 * on, and a lit bomb that comes to rest goes off (pushing, hurting, and
 * setting off barrels), as in the real shot.
 *
 * The path (design doc: Aiming rework): one wall bounce (walls, barrels,
 * chests, doors; a barrel with its kick), then the second wall ends it, as do
 * the ball stopping, a pit, and the first contact with a ball that can move
 * (an enemy, a Bomb, the Gold ball). That contact also gives the split: the
 * same collision played on, so each ball's line follows what the game does
 * (weight, a Rubber's spring, ice), each ending where that ball stops or at
 * its first wall, object or ball, with no bounce. A ball the hit killed gets
 * no line.
 *
 * Returns { points: [start, bend?, end], bends, stopped, fell, end, split }:
 * `end` is { x, z, kind: 'stop' | 'wall' | 'ball' | 'fall' | 'exit', arrival } (an exit end also has its col, row;
 * a wall end has `out`, the unit direction and speed it leaves that wall at) with
 * the ghost's speed as it got there; `split` (after a ball contact) is
 * { hero: line, other: line | null }, a line being { points, speed, fell }
 * with the speed just after the hit.
 */
export function previewPath(level, hero, dirX, dirZ, speed, others = [], statics = [], { kick = 0, barrelHits, ice, move = 0, items = [], keys = [], noKeys = false } = {}) {
  // Doors open in the preview on a copy of the tiles, never the real board's.
  const hasDoors = level.doors?.some((d) => !d.open);
  if (hasDoors) level = { ...level, tiles: level.tiles.map((r) => [...r]), doors: level.doors.map((d) => ({ ...d })) };
  const world = createWorld(level);
  const ghost = Object.assign(createBall({ x: hero.x, z: hero.z, radius: hero.radius, kind: 'hero', id: 'ghost' }), {
    atk: hero.atk ?? 1,
    hp: hero.hp ?? 1,
    maxHp: hero.maxHp ?? 1,
    shield: hero.shield ?? false,
    sword: hero.sword ?? 0,
    potionScale: hero.potionScale,
    blastproof: hero.blastproof,
    friction: hero.friction, // the Athletic card
  });
  const floor = items.filter((it) => !it.fly && !it.hot && it.kind !== 'coin').map((it) => ({ ...it }));
  const run = { gold: 0, lives: 0, keys: [...keys] };
  const reach = ghost.radius + CONFIG.objects.itemRadius;
  ghost.vx = dirX * speed;
  ghost.vz = dirZ * speed;
  world.balls.push(ghost);
  for (const o of others) {
    const copy = createBall({ x: o.x, z: o.z, radius: o.radius, kind: o.kind, id: o.id });
    if (o.kind === 'enemy') Object.assign(copy, { hp: o.hp, maxHp: o.maxHp, level: o.level, type: o.type, stage: o.stage, fuse: o.fuse, phased: o.phased, friction: o.friction, mass: o.mass, lastHit: -Infinity });
    world.balls.push(copy);
  }
  // Copies, so cracking or breaking one here never touches the real board.
  world.statics = statics.map((s) => ({ ...s, lastHit: -Infinity }));
  const combat = createCombat();
  combat.beginShot();
  const kicked = new Map(); // bumper kicks given this shot: ball -> (bumper -> count)
  const puddles = ice ? copyIce(ice) : createIce();
  meltIce(puddles, move);
  const speedOf = (b) => Math.hypot(b.vx, b.vz);
  const involves = (ev, b) => ev.ball === b || ev.a === b || ev.b === b;

  // One step of the real rules. Returns this step's events (before they're cleared).
  function step() {
    stepWorld(world);
    stepIce(world, level, puddles, move);
    tickBombs();
    const events = world.events.slice();
    world.balls = world.balls.filter((b) => !b.fallen); // balls that fell in are gone
    world.events = world.events.filter((ev) => ev.type !== 'fall');
    combat.resolve(world, ghost);
    blasts(resolveObjects(world, ghost, () => 0.5, { heroBarrelHits: barrelHits }));
    applyRubberRebound(world, ghost, RUBBER.rebound, RUBBER.maxRebound); // Rubber enemies
    applyBumperKicks(world, kicked, CONFIG.aim.maxLaunchSpeed, kick ? { ball: ghost, kick, perBumper: CONFIG.cards.elasticityKicksPerBumper } : null); // barrels; the Elasticity card
    world.events.length = 0;
    // Pickups and doors (the real shot's checkPickups and checkDoors).
    for (const it of [...floor]) {
      if (Math.hypot(it.x - ghost.x, it.z - ghost.z) > reach || !canCollect(it, ghost)) continue;
      floor.splice(floor.indexOf(it), 1);
      collect(it, ghost, run);
    }
    if (hasDoors) openDoors(level, ghost, run.keys, { noKeys });
    return events;
  }

  // Red barrels going off: the ball that set one off takes its damage.
  function blasts(outcomes) {
    for (const o of outcomes) if (o.type === 'explode' && o.victim && world.balls.includes(o.victim)) combat.explosion(world, o.victim, ghost);
  }
  // A lit bomb at rest goes off after its delay, as tickBombs does in the game.
  function tickBombs() {
    for (const bomb of [...world.balls]) {
      if (bomb.type !== 'bomb' || bomb.fuse == null || !world.balls.includes(bomb)) continue;
      if (bomb.vx !== 0 || bomb.vz !== 0) {
        bomb.restT = 0;
        continue;
      }
      bomb.fuse = 0;
      bomb.restT = (bomb.restT ?? 0) + CONFIG.physics.step;
      if (bomb.restT < BOMB.restDelay) continue;
      combat.bombBlast(world, bomb, ghost); // bombs caught in it are lit, and go off in turn
      blasts(blastObjects(world, bomb.x, bomb.z, BOMB.blastRadius));
    }
  }

  const points = [{ x: hero.x, z: hero.z }];
  let bends = 0;
  const maxSteps = Math.ceil(A.previewMaxTime / CONFIG.physics.step);
  const done = (kind, arrival, extra = {}) => {
    points.push({ x: ghost.x, z: ghost.z });
    return { points, bends, stopped: kind === 'stop', fell: kind === 'fall', end: { x: ghost.x, z: ghost.z, kind, arrival }, split: null, ...extra };
  };
  for (let i = 0; i < maxSteps; i++) {
    if (ghost.vx === 0 && ghost.vz === 0) return done('stop', 0);
    const before = speedOf(ghost);
    const events = step();
    // Onto the exit: the shot ends the level there.
    if (tileAt(level, Math.floor(ghost.x), Math.floor(ghost.z)) === 'exit') {
      const res = done('exit', speedOf(ghost));
      res.end.col = Math.floor(ghost.x);
      res.end.row = Math.floor(ghost.z);
      return res;
    }
    const all = events.filter((ev) => involves(ev, ghost));
    // Through a portal: the line breaks at the entry and goes on from the exit.
    for (const ev of all) {
      if (ev.type !== 'portal') continue;
      points.push({ x: ev.from.x, z: ev.from.z }, { x: ev.to.x, z: ev.to.z, gap: true });
    }
    const mine = all.filter((ev) => ev.type !== 'portal');
    // Into a pit or lava: the path ends there, marked as a fall.
    if (mine.some((ev) => ev.type === 'fall')) return done('fall', before);
    const hit = mine.find((ev) => ev.type === 'ball');
    if (hit) {
      const other = hit.a === ghost ? hit.b : hit.a;
      const v = hit.before ? Math.hypot(hit.a === ghost ? hit.before.avx : hit.before.bvx, hit.a === ghost ? hit.before.avz : hit.before.bvz) : before;
      const result = done('ball', v); // where it met the ball, before the split plays on
      result.split = playSplit(other);
      return result;
    }
    if (mine.length) {
      // A wall or fixed object: the first is the bounce, the second ends it.
      if (bends >= A.previewBounces) {
        // Cut short: the ball carries on, off this wall (the way it leaves).
        const res = done('wall', before);
        const v = speedOf(ghost);
        if (v > 0) res.end.out = { x: ghost.vx / v, z: ghost.vz / v, speed: v };
        return res;
      }
      bends++;
      points.push({ x: ghost.x, z: ghost.z });
    }
  }
  return done('stop', speedOf(ghost));

  // After the ghost's first ball contact: play the collision on, following
  // the ghost and the ball it hit until each stops or meets anything.
  function playSplit(other) {
    const alive = (b) => world.balls.includes(b) && !(b.kind === 'enemy' && b.hp <= 0);
    const line = (b) => ({ ball: b, points: [{ x: b.x, z: b.z }], speed: speedOf(b), fell: false, done: false });
    const lines = [line(ghost)];
    if (alive(other)) lines.push(line(other));
    const finish = (l) => {
      l.points.push({ x: l.ball.x, z: l.ball.z });
      l.done = true;
    };
    for (let i = 0; i < maxSteps && lines.some((l) => !l.done); i++) {
      for (const l of lines) if (!l.done && l.ball.vx === 0 && l.ball.vz === 0) finish(l);
      if (lines.every((l) => l.done)) break;
      const events = step();
      for (const l of lines) {
        if (l.done) continue;
        if (i % 6 === 5) l.points.push({ x: l.ball.x, z: l.ball.z }); // samples, so a line bends over divots and ice
        const mine = events.filter((ev) => involves(ev, l.ball));
        if (mine.some((ev) => ev.type === 'fall')) l.fell = true;
        if (mine.length || !world.balls.includes(l.ball)) finish(l);
      }
    }
    for (const l of lines) if (!l.done) finish(l);
    const out = (l) => l && { points: l.points, speed: l.speed, fell: l.fell };
    return { hero: out(lines[0]), other: out(lines[1]) ?? null };
  }
}

/**
 * The end of a drag, for a bug report (your request: see what the player was
 * looking at): from the same frames as heldShot, oldest first, and the
 * release { now, x, y } on the screen.
 * `frames` has a row a frame: [ms before release, drag x, drag y, finger x,
 * finger y (screen pixels), aim in degrees (0 right, 90 down the board),
 * speed, where its preview ended x, z (tiles)], null where it was cancelling.
 * `slipPx` and `turnDeg` are how far the drag and the aim moved between the
 * newest frame at least liftGuardMs old and the last one shown.
 */
export function aimTrail(frames, release, { liftGuardMs }) {
  const r = (v, d = 1) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
  const deg = (s) => (s && !s.cancel ? (Math.atan2(s.dirZ, s.dirX) * 180) / Math.PI : null);
  const last = frames[frames.length - 1];
  if (!last) return null;
  const then = frames.findLast((f) => release.now - f.t >= liftGuardMs);
  let turn = then && deg(then.shot) != null && deg(last.shot) != null ? deg(last.shot) - deg(then.shot) : null;
  if (turn != null) turn = ((((turn + 180) % 360) + 360) % 360) - 180;
  const line = (l) => l?.points.length && [l.points[0], l.points[l.points.length - 1]].map((p) => [r(p.x, 3), r(p.z, 3)]);
  return {
    release: [r(release.x), r(release.y)],
    slipPx: then ? r(Math.hypot(last.x - then.x, last.y - then.y)) : null,
    turnDeg: r(turn, 2),
    // The last line on screen: its points, and where the split's dots ran from and to.
    shown: last.preview && {
      end: last.preview.end.kind,
      points: last.preview.points.map((p) => [r(p.x, 3), r(p.z, 3)]),
      hero: line(last.preview.split?.hero) ?? null,
      other: line(last.preview.split?.other) ?? null,
    },
    frames: frames.map((f) => [Math.round(release.now - f.t), r(f.x), r(f.y), r(f.fx), r(f.fy), r(deg(f.shot), 2), r(f.shot?.cancel ? null : f.shot?.speed, 2), r(f.preview?.end.x, 2), r(f.preview?.end.z, 2)]),
  };
}

/**
 * The lift-off guard's pick (game.js liftGuard): from a drag's frames,
 * oldest first ({ t, x, y, shot, preview }, t in ms and x, y in screen
 * pixels), the frame to fire on release at `now`. That's the newest frame at
 * least liftGuardMs old, if the pointer moved no more than liftGuardPx from
 * it to the newest frame; otherwise null (fire the newest as it stands).
 * The result carries how far back it reached (ms) and how far the pointer
 * had moved since (px).
 */
export function heldShot(frames, now, { liftGuardMs, liftGuardPx }) {
  if (!liftGuardMs || frames.length < 2) return null;
  const last = frames[frames.length - 1];
  let then = null;
  for (let i = frames.length - 1; i >= 0; i--) {
    if (now - frames[i].t >= liftGuardMs) {
      then = frames[i];
      break;
    }
  }
  if (!then || then === last || !then.shot || then.shot.cancel) return null;
  const moved = Math.hypot(last.x - then.x, last.y - then.y);
  if (moved > liftGuardPx) return null;
  return { ...then, ms: Math.round(now - then.t), px: Math.round(moved * 10) / 10 };
}
