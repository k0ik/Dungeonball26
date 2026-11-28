// Breathing (design doc: Breathing): at rest a ball slowly swells and
// settles, a little taller and narrower then back, pivoting on the floor so
// it never lifts off. Each ball keeps its own rhythm (a random phase and a
// slightly different pace), breathes faster when worked up (angry, or you on
// the enemy turn), and the breath fades out while it rolls.

import { CONFIG } from '../config.js';

export function createBreather() {
  const B = CONFIG.render.breath;
  let phase = Math.random() * Math.PI * 2;
  const pace = 1 + (Math.random() - 0.5) * 0.25; // no two in step
  let depth = 0; // eases toward 1 at rest, 0 while rolling
  /** Breathe `group` (scaled about its origin, on the floor). */
  return (group, dt, speed, excited) => {
    if (!B || dt <= 0) return;
    const still = Math.max(0, 1 - speed / B.stillSpeed);
    depth += (still - depth) * Math.min(1, dt * 3);
    phase += dt * Math.PI * 2 * (excited ? B.fastHz : B.calmHz) * pace;
    const a = B.depth * depth * Math.sin(phase);
    group.scale.set(1 - a * 0.5, 1 + a, 1 - a * 0.5);
  };
}
