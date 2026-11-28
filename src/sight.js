// Line of sight (design doc: "Combat rules and formulas"). An enemy sees the
// hero when the hero is within sight range and a hero-width sweep from the
// enemy to the hero touches no wall, no other ball and no barrel or chest, so
// anything it can see it could really reach with a lunge.

import { CONFIG } from './config.js';
import { overlapsSolid } from './physics.js';

const SWEEP_STEP = 0.05; // tiles between wall checks along the sweep

/** Distance from point (px, pz) to segment a-b. */
function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** Rough radius of a static bumper for sight and path checks. */
function staticRadius(s) {
  return s.shape === 'circle' ? s.radius : Math.hypot(s.halfX, s.halfZ);
}

/**
 * Does `enemy` see `hero`? `balls` is every ball on the board; any ball other
 * than these two that the sweep would hit blocks sight, as do `statics`.
 */
export function canSee(level, enemy, hero, balls, statics = []) {
  const dx = hero.x - enemy.x;
  const dz = hero.z - enemy.z;
  const dist = Math.hypot(dx, dz);
  if (dist > CONFIG.enemy.sightRange * (hero.sightScale ?? 1)) return false; // sightScale: the Ninja artifact

  // Hero-width sweep against walls (slightly shrunk so resting against a
  // wall doesn't count as a hit at the very start).
  const r = hero.radius - 1e-3;
  const steps = Math.ceil(dist / SWEEP_STEP);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (overlapsSolid(level, enemy.x + dx * t, enemy.z + dz * t, r, true)) return false; // it sees over half-walls
  }

  // ...and against other balls: blocked if the sweep's circle would touch one.
  for (const b of balls) {
    if (b === enemy || b === hero || b.phased) continue; // a faded Ghost doesn't block the view
    if (distToSegment(b.x, b.z, enemy.x, enemy.z, hero.x, hero.z) < b.radius + hero.radius) return false;
  }
  for (const s of statics) {
    if (distToSegment(s.x, s.z, enemy.x, enemy.z, hero.x, hero.z) < staticRadius(s) + hero.radius) return false;
  }
  return true;
}

/**
 * Could `enemy` roll straight at `hero` (a lunge) without hitting a
 * half-wall? (Sight already rules out walls, balls and statics; this adds
 * the half-walls it sees over but can't roll through.)
 */
export function lungeClear(level, enemy, hero) {
  const dx = hero.x - enemy.x;
  const dz = hero.z - enemy.z;
  const dist = Math.hypot(dx, dz);
  const r = enemy.radius - 1e-3;
  const steps = Math.ceil(dist / SWEEP_STEP);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (overlapsSolid(level, enemy.x + dx * t, enemy.z + dz * t, r)) return false;
  }
  return true;
}

/**
 * Where `enemy` would see your ball, as a reach per direction (design doc:
 * sight area): `rays` directions evenly round it, each the distance out to
 * which a ball of `heroRadius` would be seen, by the same rules as canSee
 * (range, the hero-width sweep against walls, blocked by other balls,
 * barrels and chests). Along a ray, once sight is blocked it stays blocked,
 * so each reach is where it first is. Returns an array of distances.
 */
export function sightReach(level, enemy, balls, statics, heroRadius, range, rays) {
  const r = heroRadius - 1e-3;
  const out = [];
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const ux = Math.cos(a);
    const uz = Math.sin(a);
    let reach = range;
    // Balls and statics: blocked from where the ray's end first comes within
    // reach of one (the sweep's circle touching it).
    const block = (bx, bz, br) => {
      const ex = bx - enemy.x;
      const ez = bz - enemy.z;
      const along = ex * ux + ez * uz;
      const R = br + heroRadius;
      const perp2 = ex * ex + ez * ez - along * along;
      if (along <= 0 || perp2 >= R * R) return;
      reach = Math.min(reach, Math.max(0, along - Math.sqrt(R * R - perp2)));
    };
    for (const b of balls) if (b !== enemy && !b.phased && b.kind !== 'hero') block(b.x, b.z, b.radius);
    for (const s of statics) block(s.x, s.z, staticRadius(s));
    // Walls: march out until the sweep would touch one (it sees over half-walls).
    for (let d = SWEEP_STEP; d < reach; d += SWEEP_STEP) {
      if (overlapsSolid(level, enemy.x + ux * d, enemy.z + uz * d, r, true)) {
        reach = d - SWEEP_STEP;
        break;
      }
    }
    out.push(Math.max(0, reach));
  }
  return out;
}

