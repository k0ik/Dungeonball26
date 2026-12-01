// Blinking (design doc: Blinking): now and then a face shows its closed-eye
// twin (faces.js blinkOf) for a moment, at random intervals, sometimes twice
// in quick succession. Each face keeps its own timing.

import { CONFIG } from '../config.js';
import { blinkOf } from './faces.js';

export function createBlinker() {
  const B = CONFIG.render.blink;
  let wait = B.minGap + Math.random() * (B.maxGap - B.minGap);
  let shut = 0; // seconds left with the eyes closed
  let again = false; // a second blink follows
  /** Returns the texture to show this frame for open-eyed face `tex`. */
  return (tex, dt) => {
    if (!B) return tex;
    if (shut > 0) {
      shut -= dt;
      if (shut <= 0 && again) {
        again = false;
        wait = B.doubleGap;
      }
    } else if ((wait -= dt) <= 0) {
      shut = B.seconds;
      again = Math.random() < B.doubleChance && !again;
      if (!again) wait = B.minGap + Math.random() * (B.maxGap - B.minGap);
    }
    return shut > 0 ? (blinkOf(tex) ?? tex) : tex;
  };
}
