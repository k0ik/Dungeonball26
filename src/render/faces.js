// Face textures for the balls: drawn once in 128-unit coordinates (on a
// 256px canvas, twice that, so they stay crisp up close) and cached. The
// face is a camera-facing sprite set just in front of its sphere, so it always
// looks at you whichever way the ball rolls.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const cache = {};

function faceTexture(name, draw) {
  if (cache[name]) return cache[name];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d');
  g.scale(2, 2); // (the drawings are all in 128-unit coordinates)
  g.fillStyle = g.strokeStyle = `#${CONFIG.colors.enemyFace.toString(16).padStart(6, '0')}`;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  draw(g);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.face = name;
  return (cache[name] = tex);
}

// Blinking (design doc: Blinking): each open-eyed face has a closed-eye twin.
// For most, the eyes are erased (the ball's own colour shows) and a closed
// lid drawn in their place: eye centres and sizes on the 128px canvas. The
// goblin's brows overlap its eyes, so it draws its own closed eyes.
const EYES = {
  calm: [[46, 50, 8, 13], [80, 50, 8, 13]],
  angry: [[45, 56, 11, 13], [83, 56, 11, 13]],
  confident: [[46, 54, 8, 12], [82, 54, 8, 12]],
  determined: [[46, 52, 9, 12], [82, 52, 9, 12]],
  worried: [[46, 56, 8, 13], [82, 56, 8, 13]],
};
const blinkCache = {};
/** The closed-eye twin of face texture `tex`, or null for a face that doesn't blink (ouch, dead). */
export function blinkOf(tex) {
  const name = tex?.userData.face;
  if (!name) return null;
  if (name in blinkCache) return blinkCache[name];
  if (name === 'goblinCalm' || name === 'goblinAngry') return (blinkCache[name] = faceTexture(`${name}Blink`, (g) => goblinFace(g, name === 'goblinAngry', true)));
  if (name === 'ghostIdle' || name === 'ghostAware' || name === 'ghostAttack') return (blinkCache[name] = faceTexture(`${name}Blink`, (g) => ghostFace(g, name.slice(5).toLowerCase(), true)));
  if (name === 'beachCoolL' || name === 'beachCoolR') return (blinkCache[name] = faceTexture(`${name}Blink`, (g) => beachCool(g, name === 'beachCoolR' ? 1 : -1, true)));
  if (name === 'tarantulaCalm' || name === 'tarantulaAngry') return (blinkCache[name] = faceTexture(`${name}Blink`, (g) => tarantulaFace(g, name === 'tarantulaAngry', true)));
  if (name === 'bruteCalm' || name === 'bruteAngry') return (blinkCache[name] = faceTexture(`${name}Blink`, (g) => bruteFace(g, name === 'bruteAngry', true)));
  const eyes = EYES[name];
  if (!eyes) return (blinkCache[name] = null);
  const t = faceTexture(`${name}Blink`, (g) => {
    g.drawImage(tex.image, 0, 0, 128, 128);
    g.globalCompositeOperation = 'destination-out';
    for (const [x, y, rx, ry] of eyes) {
      g.beginPath();
      g.ellipse(x, y, rx + 2, ry + 2, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = 6;
    for (const [x, y, rx] of eyes) {
      g.beginPath();
      g.moveTo(x - rx - 2, y + 2);
      g.quadraticCurveTo(x, y + rx + 2, x + rx + 2, y + 2);
      g.stroke();
    }
  });
  return (blinkCache[name] = t);
}

// --- Enemies ---------------------------------------------------------------

/**
 * A goblin's face (after your reference painting): heavy black brows like
 * slabs, slanting down to the middle; yellow eyes with big dark pupils, the
 * brows cutting across their tops, sunk in dark smudged sockets; a thick
 * frown peaked in the middle, two white fangs pointing up from it; a red X
 * of a scar on its right cheek, and darker blotches on its skin. `angry`
 * slams the brows down harder, narrows the eyes and deepens the sockets.
 * `closed`: its blink.
 */
function goblinFace(g, angry, closed = false) {
  const ink = '#0d0d0b';
  // Drawn big, filling more of the ball, so it reads at play distance.
  g.translate(64, 66);
  g.scale(1.28, 1.28);
  g.translate(-64, -66);
  // (Its grime is on its skin, which shows through round the features: enemyView's goblinSkin.)
  let seed = angry ? 7 : 3; // the same lumps every time (and on both faces, near enough)
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const eyeY = angry ? 57 : 54;
  for (const [x, side] of [
    [44, -1],
    [84, 1],
  ]) {
    // Weary, sunken eyes: a broad, irregular patch of dark olive round each,
    // heavier underneath (the bags), its edge lumpy, not a ring.
    const patch = (rx, ry, dy, alpha) => {
      g.fillStyle = `rgba(58,48,20,${alpha})`; // dark olive-brown
      g.beginPath();
      for (let k = 0; k <= 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const w = 0.82 + rand() * 0.3;
        const below = Math.sin(a) > 0 ? 1.18 : 1; // reaching further down than up
        g.lineTo(x + Math.cos(a) * rx * w, eyeY + dy + Math.sin(a) * ry * w * below);
      }
      g.closePath();
      g.fill();
    };
    patch(22, 18, 4, 0.35);
    patch(18, 15.5, 4, 0.55);
    patch(15, 13.5, 4, 0.6); // (dark right round the eye: sunken)
    // Deeper at the outer and lower edges: worn out, battered.
    g.fillStyle = 'rgba(48,38,16,0.55)';
    g.beginPath();
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const w = 0.85 + rand() * 0.25;
      g.lineTo(x + side * 6 + Math.cos(a) * 15 * w, eyeY + 8 + Math.sin(a) * 10 * w);
    }
    g.fill();
    if (closed) {
      // Blinking: a heavy closed lid.
      g.strokeStyle = ink;
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x - 12, eyeY);
      g.quadraticCurveTo(x, eyeY + 8, x + 12, eyeY);
      g.stroke();
    } else {
      // The eye: yellow, thick black rim, a big dark pupil low and to the middle.
      g.beginPath();
      g.ellipse(x, eyeY, 12.5, angry ? 10.5 : 12, 0, 0, Math.PI * 2);
      g.fillStyle = '#f7c418';
      g.fill();
      g.lineWidth = 4.5;
      g.strokeStyle = ink;
      g.stroke();
      g.beginPath();
      g.arc(x - side * 2, eyeY + 2.5, angry ? 6 : 6.5, 0, Math.PI * 2);
      g.fillStyle = ink;
      g.fill();
    }
    // The brow: a thick black slab, its inner end lower; angry, it cuts across the top of the eye.
    const inner = x - side * 15;
    const outer = x + side * 16;
    const drop = angry ? 13 : 4;
    const top = eyeY - (angry ? 20 : 22);
    if (angry && !closed) {
      // The glare: the eye cut away above the brow's lower edge, the dark patch showing there instead.
      g.save();
      g.beginPath();
      g.moveTo(outer + side * 5, top + 6);
      g.lineTo(inner, top + drop + 7);
      g.lineTo(inner, top - 12);
      g.lineTo(outer + side * 5, top - 12);
      g.closePath();
      g.clip();
      g.clearRect(0, 0, 128, 128);
      g.restore();
    }
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(outer, top);
    g.lineTo(inner, top + drop);
    g.lineTo(inner, top + drop + 8);
    g.lineTo(outer + side * -2, top + 8);
    g.closePath();
    g.fill();
  }
  // The mouth: a thick frown peaked in the middle...
  g.strokeStyle = ink;
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const my = angry ? 92 : 93;
  g.beginPath();
  g.moveTo(44, my + 4);
  g.lineTo(64, my - (angry ? 4 : 2));
  g.lineTo(84, my + 4);
  g.stroke();
  // ...with two white fangs pointing up from it.
  g.fillStyle = '#f3f0e6';
  g.lineWidth = 3;
  for (const [x, t] of [[50, my + 1], [78, my + 1]]) {
    g.beginPath();
    g.moveTo(x - 6, t + 1);
    g.lineTo(x, t - 13);
    g.lineTo(x + 6, t + 1);
    g.closePath();
    g.fill();
    g.stroke();
  }
  // (Its scar, if it has one, is on its skin: each goblin its own, enemyView's goblinVariant.)
}

/**
 * A Brute's face (after your sketches): unaware, small dark eyes under
 * upturned, worried brows and a small mouth; aware of you, scowling wedge
 * brows, a deep frown and two square teeth at its corners. (The snout is 3D,
 * on the face's pivot.) `closed`: its blink.
 */
function bruteFace(g, angry, closed = false) {
  const ink = '#1a0f08';
  g.fillStyle = g.strokeStyle = ink;
  g.lineCap = 'round';
  const eyeY = 54;
  for (const [x, side] of [[44, -1], [84, 1]]) {
    if (closed) {
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x - 9, eyeY + 1);
      g.quadraticCurveTo(x, eyeY + 7, x + 9, eyeY + 1);
      g.stroke();
    } else {
      g.beginPath();
      g.ellipse(x, eyeY + 2, 7.5, angry ? 6 : 7.5, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x + side * -2, eyeY, 2.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = ink;
    }
    const inner = x - side * 13;
    const outer = x + side * 15;
    // The brow: a raised ridge of lighter fur (a thick fur-coloured stroke,
    // dark-edged, lit along its top so it reads as standing off the face).
    // Unaware: upturned, worried, its inner end raised; aware: a scowl, its
    // inner end dipping.
    const path = () => {
      g.beginPath();
      if (angry) {
        g.moveTo(outer, eyeY - 14);
        g.quadraticCurveTo(x, eyeY - 12, inner, eyeY - 4);
      } else {
        // (Short, so its raised inner end stays clear of the helmet's stud.)
        g.moveTo(x + side * 11, eyeY - 9);
        g.quadraticCurveTo(x + side * 2, eyeY - 12, x - side * 7, eyeY - 17);
      }
    };
    g.save();
    g.lineCap = 'round';
    path();
    g.strokeStyle = ink;
    g.lineWidth = 15;
    g.stroke(); // its dark edge
    path();
    g.strokeStyle = '#9a6a38';
    g.lineWidth = 10;
    g.stroke(); // the fur
    g.translate(0, -2);
    path();
    g.strokeStyle = 'rgba(255, 225, 180, 0.45)';
    g.lineWidth = 3;
    g.stroke(); // lit along its top
    g.restore();
    g.fillStyle = g.strokeStyle = ink;
  }
  if (angry) {
    // The frown: a deep downturned arc, low on the face...
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(38, 104);
    g.quadraticCurveTo(64, 86, 90, 104);
    g.stroke();
    // ...with two big square teeth of old ivory at its corners, pointing up
    // over it and leaning out (drawn: 3D blocks read as points from above).
    const ivory = `#${CONFIG.render.brute.tuskColor.toString(16).padStart(6, '0')}`;
    for (const [x, lean] of [[38, -0.22], [90, 0.22]]) {
      g.save();
      g.translate(x, 102);
      g.rotate(lean);
      g.fillStyle = ivory;
      g.strokeStyle = ink;
      g.lineWidth = 3;
      g.beginPath();
      g.rect(-8, -20, 16, 20);
      g.fill();
      g.stroke();
      g.restore();
    }
  } else {
    // A small, unsure mouth: a short wavering line, no teeth.
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(52, 98);
    g.quadraticCurveTo(58, 94, 64, 96);
    g.quadraticCurveTo(70, 98, 76, 96);
    g.stroke();
  }
}
/**
 * A Jekyll's faces (your mockups): a grumpy old gentleman in a nightcap,
 * with a big brown handlebar moustache, forehead wrinkles and heavy brows
 * (his nose is 3D, on the face's pivot):
 *  - asleep: brows drooping, eyes shut with bags under them, a small mouth
 *    under the moustache that opens to an "o" as he snores;
 *  - woken (enraged, hopping and shaking): brows slammed down, eyes squeezed
 *    shut, mouth open in a bellow;
 *  - attacking: glowing yellow eyes under the brows, teeth gritted.
 */
const JK_INK = '#2a160c';
function jekyllMoustache(g) {
  g.save();
  g.fillStyle = '#7a4a26';
  g.strokeStyle = JK_INK;
  g.lineWidth = 3;
  for (const side of [-1, 1]) {
    const s = side;
    g.beginPath();
    g.moveTo(64, 74);
    g.bezierCurveTo(64 + s * 12, 70, 64 + s * 26, 72, 64 + s * 36, 82);
    g.bezierCurveTo(64 + s * 42, 88, 64 + s * 50, 84, 64 + s * 50, 76); // the curl, up at its tip
    g.bezierCurveTo(64 + s * 54, 84, 64 + s * 46, 96, 64 + s * 32, 92);
    g.bezierCurveTo(64 + s * 22, 90, 64 + s * 10, 88, 64, 86);
    g.closePath();
    g.fill();
    g.stroke();
    // A few hair strokes.
    g.lineWidth = 1.6;
    for (const t of [0.3, 0.55, 0.8]) {
      g.beginPath();
      g.moveTo(64 + s * 36 * t, 76 + t * 4);
      g.lineTo(64 + s * 36 * t + s * 6, 86 + t * 2);
      g.stroke();
    }
    g.lineWidth = 3;
  }
  g.restore();
}
function jekyllWrinkles(g, angry) {
  g.save();
  g.strokeStyle = 'rgba(60, 28, 12, 0.55)';
  g.lineWidth = 2.2;
  for (const dy of [0, 6]) {
    g.beginPath();
    g.moveTo(46, 24 + dy);
    g.quadraticCurveTo(64, angry ? 30 + dy : 20 + dy, 82, 24 + dy);
    g.stroke();
  }
  if (angry) {
    // A furrow between the brows.
    g.beginPath();
    g.moveTo(61, 36);
    g.lineTo(62, 44);
    g.moveTo(67, 36);
    g.lineTo(66, 44);
    g.stroke();
  }
  g.restore();
}
function jekyllBrows(g, angry) {
  g.save();
  g.fillStyle = '#6a3e1e';
  g.strokeStyle = JK_INK;
  g.lineWidth = 2;
  for (const [x, side] of [[44, -1], [84, 1]]) {
    const inner = x - side * 13;
    const outer = x + side * 13;
    g.beginPath();
    if (angry) {
      g.moveTo(outer, 34);
      g.lineTo(inner, 42);
      g.lineTo(inner, 48);
      g.lineTo(outer, 40);
    } else {
      // Drooping: inner end up, outer end down (tired, a little worried).
      g.moveTo(inner, 32);
      g.quadraticCurveTo(x, 30, outer, 38);
      g.lineTo(outer, 43);
      g.quadraticCurveTo(x, 36, inner, 38);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.restore();
}
export const jekyllSleepFace = (snore = false) =>
  faceTexture(snore ? 'jekyllSnore' : 'jekyllSleep', (g) => {
    g.fillStyle = g.strokeStyle = JK_INK;
    jekyllWrinkles(g, false);
    jekyllBrows(g, false);
    g.lineWidth = 4;
    for (const x of [44, 84]) {
      g.beginPath();
      g.arc(x, 50, 9, 0.12 * Math.PI, 0.88 * Math.PI); // shut, curving down
      g.stroke();
      g.save();
      g.lineWidth = 2;
      g.strokeStyle = 'rgba(60, 28, 12, 0.5)';
      g.beginPath();
      g.arc(x, 55, 8, 0.25 * Math.PI, 0.75 * Math.PI); // a bag under it
      g.stroke();
      g.restore();
    }
    jekyllMoustache(g);
    g.fillStyle = JK_INK;
    g.beginPath();
    if (snore) g.ellipse(64, 99, 5, 6, 0, 0, Math.PI * 2);
    else g.ellipse(64, 98, 5, 2.5, 0, 0, Math.PI * 2);
    g.fill();
  });
export const jekyllWokenFace = () =>
  faceTexture('jekyllWoken', (g) => {
    g.fillStyle = g.strokeStyle = JK_INK;
    jekyllWrinkles(g, true);
    jekyllBrows(g, true);
    g.lineWidth = 5;
    for (const [x, side] of [[44, -1], [84, 1]]) {
      // > and <: squeezed shut.
      g.beginPath();
      g.moveTo(x + side * 9, 46);
      g.lineTo(x - side * 5, 52);
      g.lineTo(x + side * 9, 58);
      g.stroke();
    }
    // A bellow: mouth wide open under the moustache, top teeth showing.
    g.beginPath();
    g.ellipse(64, 99, 13, 12, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#b5474f';
    g.beginPath();
    g.ellipse(64, 105, 8, 5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f2ead8';
    g.fillRect(56, 88, 16, 5);
    jekyllMoustache(g);
  });
export const jekyllAttackFace = () =>
  faceTexture('jekyllAttack', (g) => {
    g.fillStyle = g.strokeStyle = JK_INK;
    jekyllWrinkles(g, true);
    for (const [x, side] of [[44, -1], [84, 1]]) {
      // Glowing yellow eyes...
      g.save();
      g.fillStyle = '#ffe14a';
      g.shadowColor = '#ffb020';
      g.shadowBlur = 10;
      g.beginPath();
      g.ellipse(x, 52, 9, 7, side * -0.3, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.lineWidth = 2.5;
      g.beginPath();
      g.ellipse(x, 52, 9, 7, side * -0.3, 0, Math.PI * 2);
      g.stroke();
    }
    jekyllBrows(g, true); // ...under the brows, cutting across their tops
    // Gritted teeth: a white bar with dividing lines, under the moustache.
    g.fillStyle = '#f2ead8';
    g.lineWidth = 2.5;
    g.beginPath();
    g.rect(46, 90, 36, 13);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(46, 96.5);
    g.lineTo(82, 96.5);
    for (const x of [53, 59, 64, 69, 75]) {
      g.moveTo(x, 90);
      g.lineTo(x, 103);
    }
    g.lineWidth = 1.5;
    g.stroke();
    jekyllMoustache(g);
  });

/** A Brute unaware of you. */
/**
 * A Tarantula's face (after the brown spider on your concept sheet): big
 * round yellow eyes with small dark pupils, heavy dark brows and a frown.
 * Unaware, a grumpy look, brows level and a small frown; aware of you, the
 * brows slam down in a V across the tops of its eyes, the frown deepens and
 * two pale fangs show under it. `closed`: its blink.
 */
function tarantulaFace(g, angry, closed = false) {
  const ink = '#1a0d06';
  g.fillStyle = g.strokeStyle = ink;
  g.translate(64, 64);
  g.scale(1.22, 1.22);
  g.translate(-64, -64);
  const eyeY = angry ? 55 : 53;
  for (const [x, side] of [
    [45, -1],
    [83, 1],
  ]) {
    if (closed) {
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x - 13, eyeY);
      g.quadraticCurveTo(x, eyeY + 9, x + 13, eyeY);
      g.stroke();
    } else {
      g.beginPath();
      g.ellipse(x, eyeY, 14, angry ? 11 : 14, 0, 0, Math.PI * 2);
      g.fillStyle = '#f4d64a';
      g.fill();
      g.lineWidth = 5;
      g.strokeStyle = ink;
      g.stroke();
      g.beginPath();
      g.arc(x - side * 2, eyeY + 2, angry ? 5 : 5.5, 0, Math.PI * 2);
      g.fillStyle = ink;
      g.fill();
    }
    // The brow: a thick bar, level and grumpy, or slammed down in a V.
    const inner = x - side * 16;
    const outer = x + side * 16;
    g.lineWidth = 8;
    g.beginPath();
    if (angry) {
      g.moveTo(outer, eyeY - 18);
      g.lineTo(inner, eyeY - 6);
    } else {
      g.moveTo(outer, eyeY - 19);
      g.lineTo(inner, eyeY - 15);
    }
    g.stroke();
    if (angry && !closed) {
      // The brow cuts across the top of the eye.
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      g.moveTo(outer + side * 2, eyeY - 22);
      g.lineTo(outer + side * 2, eyeY - 14);
      g.lineTo(inner, eyeY - 2);
      g.lineTo(inner, eyeY - 22);
      g.closePath();
      g.fill();
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = ink;
      g.beginPath();
      g.moveTo(outer, eyeY - 18);
      g.lineTo(inner, eyeY - 6);
      g.stroke();
    }
  }
  g.strokeStyle = ink;
  g.lineWidth = 7;
  g.beginPath();
  if (angry) {
    g.moveTo(44, 96);
    g.quadraticCurveTo(64, 80, 84, 96);
  } else {
    g.moveTo(50, 93);
    g.quadraticCurveTo(64, 85, 78, 93);
  }
  g.stroke();
  if (angry) {
    // Two fangs hanging under the frown.
    g.fillStyle = '#f2ead6';
    g.lineWidth = 3;
    for (const x of [55, 73]) {
      g.beginPath();
      g.moveTo(x - 5, 89);
      g.lineTo(x, 102);
      g.lineTo(x + 5, 89);
      g.closePath();
      g.fill();
      g.stroke();
    }
  }
}
/**
 * A Ghost's faces (your expression sheet), `mood`:
 * 'idle', hollow: two tall dark ovals leaning in at the top, no brows, a
 * small "oo" mouth; 'aware' of you, startled: arched brows, round eyes with
 * white glints, a little open mouth; 'attack', wicked: wedge eyes slanting
 * down to the middle and a wide grin; 'hurt': eyes squeezed shut (> <) and
 * an open frown. `closed`: its blink.
 */
function ghostFace(g, mood, closed = false) {
  const ink = '#141414';
  g.strokeStyle = g.fillStyle = ink;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.translate(64, 64);
  g.scale(1.2, 1.2);
  g.translate(-64, -64);
  const closedEyes = (y) => {
    g.lineWidth = 6;
    g.beginPath();
    for (const x of [44, 84]) {
      g.moveTo(x - 9, y);
      g.quadraticCurveTo(x, y + 7, x + 9, y);
    }
    g.stroke();
  };
  if (mood === 'idle') {
    if (closed) closedEyes(54);
    else
      for (const [x, tilt] of [[44, -0.22], [84, 0.22]]) {
        g.beginPath();
        g.ellipse(x, 52, 9, 14, tilt, 0, Math.PI * 2);
        g.fill();
      }
    g.beginPath();
    g.ellipse(64, 85, 6, 9, 0, 0, Math.PI * 2);
    g.fill();
  } else if (mood === 'aware') {
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(32, 36);
    g.quadraticCurveTo(42, 26, 53, 33);
    g.moveTo(75, 33);
    g.quadraticCurveTo(86, 26, 96, 36);
    g.stroke();
    if (closed) closedEyes(56);
    else
      for (const x of [44, 84]) {
        g.fillStyle = ink;
        g.beginPath();
        g.ellipse(x, 55, 9.5, 12.5, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(x + 3, 50, 3.5, 0, Math.PI * 2);
        g.fill();
      }
    // A little open "o", wider at the bottom.
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(64, 77);
    g.bezierCurveTo(72, 77, 73, 96, 64, 96);
    g.bezierCurveTo(55, 96, 56, 77, 64, 77);
    g.fill();
  } else if (mood === 'attack') {
    if (closed) closedEyes(56);
    else
      for (const sx of [-1, 1]) {
        // A wedge: flat top slanting down to the middle, a round bottom.
        const o = 64 + sx * 32; // outer end
        const n = 64 + sx * 6; // inner end
        g.beginPath();
        g.moveTo(o, 44);
        g.lineTo(n, 54);
        g.quadraticCurveTo(n + sx * 2, 66, 64 + sx * 18, 64);
        g.quadraticCurveTo(o - sx * 2, 60, o, 44);
        g.fill();
      }
    // A wide grin: a flat top, a deep curved bottom.
    g.beginPath();
    g.moveTo(42, 76);
    g.quadraticCurveTo(64, 82, 86, 76);
    g.quadraticCurveTo(82, 102, 64, 102);
    g.quadraticCurveTo(46, 102, 42, 76);
    g.fill();
  } else {
    // Hurt: > <, and an open frown, round on top and wide at the bottom.
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(30, 42);
    g.lineTo(50, 52);
    g.lineTo(30, 62);
    g.moveTo(98, 42);
    g.lineTo(78, 52);
    g.lineTo(98, 62);
    g.stroke();
    g.beginPath();
    g.moveTo(48, 98);
    g.quadraticCurveTo(50, 76, 64, 76);
    g.quadraticCurveTo(78, 76, 80, 98);
    g.quadraticCurveTo(64, 92, 48, 98);
    g.fill();
  }
}
export const ghostIdleFace = () => faceTexture('ghostIdle', (g) => ghostFace(g, 'idle'));
export const ghostAwareFace = () => faceTexture('ghostAware', (g) => ghostFace(g, 'aware'));
export const ghostAttackFace = () => faceTexture('ghostAttack', (g) => ghostFace(g, 'attack'));
export const ghostHurtFace = () => faceTexture('ghostHurt', (g) => ghostFace(g, 'hurt'));

/**
 * A Golem's faces (your concept, docs/concept/golem.png): no features drawn
 * on, only holes in the rock, dark and deep, with a lit lower lip and a
 * shadowed upper edge. `mood`: 'idle', grumpy (eye holes with flat brows
 * slanting down to the middle, no mouth); 'aware', startled (two round holes
 * and a small open mouth); 'attack', roaring (narrow slanted eyes, a big
 * open mouth); 'hurt' (one eye squeezed to a curved slit, the other half
 * shut, a crooked grimace).
 */
function golemFace(g, mood) {
  // A cavity carved into the rock: near black, no rim round it. Inside,
  // shaded edges: the lower inner wall catches a little warm light, the
  // upper one falls into deep shadow.
  const hole = (path) => {
    path();
    g.fillStyle = '#100604';
    g.fill();
    g.save();
    path();
    g.clip();
    g.lineWidth = 5;
    g.translate(0, -3); // (a stroke shifted up, clipped: a band along the bottom inside edge)
    path();
    g.strokeStyle = 'rgba(90, 38, 20, 0.45)';
    g.stroke();
    g.restore();
    g.save();
    path();
    g.clip();
    g.lineWidth = 9;
    g.translate(0, 4); // (and shifted down: a band along the top)
    path();
    g.strokeStyle = 'rgba(0, 0, 0, 0.9)';
    g.stroke();
    g.restore();
  };
  const poly = (pts) => () => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % pts.length];
      g.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    g.closePath();
  };
  const oval = (x, y, rx, ry, rot = 0) => () => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  };
  if (mood === 'idle') {
    hole(poly([[24, 42], [54, 54], [56, 68], [42, 76], [26, 68], [22, 52]]));
    hole(poly([[104, 42], [74, 54], [72, 68], [86, 76], [102, 68], [106, 52]]));
  } else if (mood === 'aware') {
    // Alert: startled, exaggerated: wide round eyes, a big O of a mouth.
    hole(oval(40, 50, 18, 19));
    hole(oval(89, 50, 17, 18));
    hole(oval(66, 96, 12, 15));
  } else if (mood === 'attack') {
    hole(poly([[22, 40], [56, 54], [54, 64], [38, 66], [24, 56]]));
    hole(poly([[106, 40], [72, 54], [74, 64], [90, 66], [104, 56]]));
    hole(poly([[30, 78], [64, 84], [98, 76], [92, 106], [64, 114], [36, 106]]));
  } else {
    // Hurt: the left eye squeezed to a slit, the right half shut, a grimace.
    hole(poly([[22, 54], [40, 44], [58, 50], [56, 56], [40, 52], [24, 60]]));
    hole(poly([[74, 50], [100, 46], [104, 60], [88, 66], [74, 60]]));
    hole(poly([[36, 96], [60, 84], [92, 90], [94, 98], [62, 94], [38, 104]]));
  }
}
export const golemIdleFace = () => faceTexture('golemIdle', (g) => golemFace(g, 'idle'));
export const golemAwareFace = () => faceTexture('golemAware', (g) => golemFace(g, 'aware'));
export const golemAttackFace = () => faceTexture('golemAttack', (g) => golemFace(g, 'attack'));
export const golemHurtFace = () => faceTexture('golemHurt', (g) => golemFace(g, 'hurt'));

/**
 * A Lava Golem's faces (your sheet): holes in the crust with molten light
 * pouring out, yellow at the heart and orange at the rim, under heavy dark
 * brows of crust. `mood`: 'idle', a sly, smug look (narrow slanted eyes, a
 * wide grin); 'surprised' (round eyes, raised brows, an O mouth); 'mean',
 * eager (brows slammed down, slanted eyes, a toothy grin); 'ouch' (eyes
 * squeezed to slits, a gritted grimace).
 */
function lavaFace(g, mood) {
  const glow = (path, cx, cy, rad) => {
    path();
    const grad = g.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
    grad.addColorStop(0, '#fff3a0');
    grad.addColorStop(0.45, '#ffc12e');
    grad.addColorStop(1, '#ff5a0a');
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = 'rgba(60, 14, 4, 0.9)';
    g.lineWidth = 3;
    g.stroke();
  };
  const poly = (pts) => () => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % pts.length];
      g.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    g.closePath();
  };
  const brow = (pts, w = 9) => {
    g.strokeStyle = '#2b120b';
    g.lineCap = 'round';
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    g.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
    g.stroke();
  };
  if (mood === 'idle') {
    glow(poly([[26, 50], [54, 58], [50, 66], [32, 64]]), 42, 60, 18);
    glow(poly([[102, 50], [74, 58], [78, 66], [96, 64]]), 86, 60, 18);
    brow([[22, 44], [40, 44], [58, 54]]);
    brow([[106, 44], [88, 44], [70, 54]]);
    glow(poly([[32, 80], [64, 88], [96, 78], [88, 98], [64, 106], [40, 98]]), 64, 92, 30);
  } else if (mood === 'surprised') {
    glow(() => { g.beginPath(); g.ellipse(42, 54, 14, 15, 0, 0, Math.PI * 2); }, 42, 54, 15);
    glow(() => { g.beginPath(); g.ellipse(88, 54, 13, 14, 0, 0, Math.PI * 2); }, 88, 54, 14);
    brow([[26, 34], [42, 24], [58, 32]], 7);
    brow([[72, 32], [88, 24], [104, 34]], 7);
    glow(() => { g.beginPath(); g.ellipse(66, 92, 10, 15, 0, 0, Math.PI * 2); }, 66, 92, 15);
  } else if (mood === 'mean') {
    glow(poly([[24, 46], [58, 58], [54, 68], [30, 64]]), 42, 60, 18);
    glow(poly([[104, 46], [70, 58], [74, 68], [98, 64]]), 86, 60, 18);
    brow([[20, 38], [42, 42], [60, 56]], 11);
    brow([[108, 38], [86, 42], [68, 56]], 11);
    // A toothy grin: the glow, with two dark fangs of crust hanging into it.
    glow(poly([[28, 78], [64, 86], [100, 76], [92, 102], [64, 112], [36, 102]]), 64, 94, 32);
    g.fillStyle = '#2b120b';
    for (const x of [48, 80]) {
      g.beginPath();
      g.moveTo(x - 6, 82);
      g.lineTo(x + 6, 82);
      g.lineTo(x, 94);
      g.closePath();
      g.fill();
    }
  } else {
    glow(poly([[24, 58], [42, 52], [58, 58], [42, 62]]), 42, 57, 14);
    glow(poly([[70, 58], [86, 52], [104, 58], [86, 62]]), 86, 57, 14);
    brow([[22, 46], [40, 40], [58, 50]], 9);
    brow([[70, 50], [88, 40], [106, 46]], 9);
    glow(poly([[34, 98], [48, 84], [80, 84], [94, 98], [80, 106], [48, 106]]), 64, 96, 26);
  }
}
export const lavaIdleFace = () => faceTexture('lavaIdle', (g) => lavaFace(g, 'idle'));
export const lavaSurprisedFace = () => faceTexture('lavaSurprised', (g) => lavaFace(g, 'surprised'));
export const lavaMeanFace = () => faceTexture('lavaMean', (g) => lavaFace(g, 'mean'));
export const lavaOuchFace = () => faceTexture('lavaOuch', (g) => lavaFace(g, 'ouch'));

// A Rubber's faces (your beach ball sheet): cool, excited, hurt.
const BEACH_INK = '#1c1420';
const BEACH_BLUSH = '#f27aa0';
/** Three short slanted pink strokes on a cheek. */
function blushMarks(g, x, y, n = 3) {
  g.strokeStyle = BEACH_BLUSH;
  g.lineWidth = 3;
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.moveTo(x - 6 + i * 6, y + 4);
    g.lineTo(x - 3 + i * 6, y - 4);
    g.stroke();
  }
}
/**
 * Idle, cool: half-lidded eyes glancing to one side (`side` -1 left, 1
 * right), one brow flat and one raised, a sideways smirk and a blush
 * (the sheet's sparkle left out). Drawn for a glance right and mirrored for a glance left.
 * `closed`: its blink.
 */
function beachCool(g, side, closed = false) {
  if (side < 0) {
    g.translate(128, 0);
    g.scale(-1, 1);
  }
  g.strokeStyle = g.fillStyle = BEACH_INK;
  g.lineWidth = 6;
  // Brows: the left flat, tipped a little down to the middle; the right raised in an arch.
  g.beginPath();
  g.moveTo(26, 34);
  g.lineTo(52, 39);
  g.stroke();
  g.beginPath();
  g.moveTo(76, 40);
  g.quadraticCurveTo(88, 26, 103, 33);
  g.stroke();
  for (const x of [41, 88]) {
    if (closed) {
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(x - 12, 53);
      g.quadraticCurveTo(x, 58, x + 12, 53);
      g.stroke();
      continue;
    }
    // A heavy lid line, the pupil under it at the outer side.
    g.beginPath();
    g.ellipse(x + 5, 52, 8.5, 9.5, 0, 0, Math.PI);
    g.fill();
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x - 15, 52);
    g.lineTo(x + 14, 50);
    g.stroke();
  }
  // A smirk, up at the right.
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(48, 84);
  g.quadraticCurveTo(70, 98, 92, 78);
  g.stroke();
  g.beginPath();
  g.moveTo(90, 74);
  g.lineTo(95, 80);
  g.stroke();
  blushMarks(g, 30, 72);
}
const beachCoolL = () => faceTexture('beachCoolL', (g) => beachCool(g, -1));
const beachCoolR = () => faceTexture('beachCoolR', (g) => beachCool(g, 1));
/** Idle: cool, glancing to `side` (-1 left, 1 right). */
export const beachCoolFace = (side) => (side < 0 ? beachCoolL() : beachCoolR());
/** Aware of you, and attacking: thrilled: happy ^ ^ eyes, a big open grin, rosy cheeks. */
export const beachExcitedFace = () =>
  faceTexture('beachExcited', (g) => {
    g.strokeStyle = BEACH_INK;
    g.lineWidth = 7;
    for (const x of [40, 88]) {
      g.beginPath();
      g.moveTo(x - 13, 50);
      g.quadraticCurveTo(x, 30, x + 13, 50);
      g.stroke();
    }
    // Rosy cheeks: a soft pink oval with blush strokes.
    for (const x of [24, 104]) {
      g.fillStyle = 'rgba(242, 122, 160, 0.55)';
      g.beginPath();
      g.ellipse(x, 66, 11, 7, 0, 0, Math.PI * 2);
      g.fill();
      blushMarks(g, x, 66);
    }
    // The grin: a wide open D, dark inside, a pink tongue.
    g.beginPath();
    g.moveTo(42, 68);
    g.lineTo(86, 68);
    g.quadraticCurveTo(86, 108, 64, 108);
    g.quadraticCurveTo(42, 108, 42, 68);
    g.closePath();
    g.fillStyle = '#6b1d2c';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#f0708a';
    g.beginPath();
    g.ellipse(64, 108, 18, 14, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.strokeStyle = BEACH_INK;
    g.lineWidth = 6;
    g.stroke();
  });
/** Hurt: eyes squeezed shut (> <), teeth gritted and a blush of strain (the sheet's sweat drops left out). */
export const beachHurtFace = () =>
  faceTexture('beachHurt', (g) => {
    g.strokeStyle = BEACH_INK;
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(26, 36);
    g.lineTo(50, 48);
    g.lineTo(26, 58);
    g.moveTo(102, 36);
    g.lineTo(78, 48);
    g.lineTo(102, 58);
    g.stroke();
    // Gritted teeth: a white rounded box, outlined, with its teeth marked.
    g.beginPath();
    g.roundRect(38, 72, 52, 26, 10);
    g.fillStyle = '#f6f1ee';
    g.fill();
    g.lineWidth = 6;
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(41, 85);
    g.lineTo(87, 85);
    for (const x of [51, 64, 77]) {
      g.moveTo(x, 74);
      g.lineTo(x, 96);
    }
    g.stroke();
    g.strokeStyle = BEACH_INK;
    g.lineWidth = 3;
    for (const [x, d] of [[22, -1], [106, 1]]) {
      g.beginPath();
      for (let i = 0; i < 3; i++) {
        g.moveTo(x + d * i * 2, 70 + i * 5);
        g.lineTo(x + d * (i * 2 + 6), 68 + i * 5);
      }
      g.stroke();
    }
  });
export const tarantulaCalmFace = () => faceTexture('tarantulaCalm', (g) => tarantulaFace(g, false));
export const tarantulaAngryFace = () => faceTexture('tarantulaAngry', (g) => tarantulaFace(g, true));
export const bruteCalmFace = () => faceTexture('bruteCalm', (g) => bruteFace(g, false));
/** A Brute that sees you. */
export const bruteAngryFace = () => faceTexture('bruteAngry', (g) => bruteFace(g, true));

/** A goblin unaware of you. */
export const goblinCalmFace = () => faceTexture('goblinCalm', (g) => goblinFace(g, false));
/** A goblin that sees you. */
export const goblinAngryFace = () => faceTexture('goblinAngry', (g) => goblinFace(g, true));

/** Unaware: the mockup's calm, slightly dumb face: tall oval eyes, a wobbly mouth. */
export const calmFace = () =>
  faceTexture('calm', (g) => {
    for (const x of [46, 80]) {
      g.beginPath();
      g.ellipse(x, 50, 7, 12, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(42, 90);
    g.quadraticCurveTo(66, 78, 88, 96);
    g.stroke();
  });

/** Sees you: the mockup's angry face: slanted eyes under hard brows, a bared grimace. */
export const angryFace = () =>
  faceTexture('angry', (g) => {
    for (const [x, tilt] of [
      [45, 0.55],
      [83, -0.55],
    ]) {
      g.beginPath();
      g.ellipse(x, 56, 8, 11, tilt, 0, Math.PI * 2);
      g.fill();
    }
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(30, 34);
    g.lineTo(56, 46);
    g.moveTo(98, 34);
    g.lineTo(72, 46);
    g.stroke();
    // Open, snarling mouth: flat top, rounded bottom.
    g.beginPath();
    g.moveTo(40, 84);
    g.lineTo(90, 80);
    g.quadraticCurveTo(70, 112, 44, 96);
    g.closePath();
    g.fill();
  });

// --- Hero ------------------------------------------------------------------

/** At rest: confident: one brow cocked, one eye a little narrowed, a lopsided smirk. */
const confidentFace = () =>
  faceTexture('confident', (g) => {
    g.beginPath();
    g.ellipse(46, 54, 7, 11, 0, 0, Math.PI * 2);
    g.fill();
    // Right eye with a lowered, flat lid.
    g.beginPath();
    g.ellipse(82, 54, 7, 11, 0, 0, Math.PI * 2);
    g.save();
    g.clip();
    g.fillRect(70, 50, 24, 20);
    g.restore();
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(36, 36);
    g.quadraticCurveTo(46, 26, 56, 34); // raised, arched brow
    g.moveTo(72, 40);
    g.lineTo(92, 40); // level brow
    g.stroke();
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(44, 84);
    g.quadraticCurveTo(70, 100, 92, 76); // smirk, higher on the right
    g.stroke();
  });

/** Aiming and on the move: determined: brows down, eyes narrowed, lips set. */
const determinedFace = () =>
  faceTexture('determined', (g) => {
    for (const x of [46, 82]) {
      g.beginPath();
      g.ellipse(x, 52, 8, 11, 0, 0, Math.PI); // lower half: a flat, focused lid
      g.fill();
    }
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(32, 36);
    g.lineTo(57, 45);
    g.moveTo(96, 36);
    g.lineTo(71, 45);
    g.stroke();
    g.beginPath();
    g.moveTo(48, 90);
    g.lineTo(82, 87);
    g.stroke();
  });

/** Hit: ouch: eyes squeezed shut, mouth open in a yelp (you, and enemies when they're hurt). */
export const ouchFace = () =>
  faceTexture('ouch', (g) => {
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(35, 40);
    g.lineTo(54, 51);
    g.lineTo(35, 62);
    g.moveTo(93, 40);
    g.lineTo(74, 51);
    g.lineTo(93, 62);
    g.stroke();
    g.beginPath();
    g.ellipse(64, 91, 11, 13, 0, 0, Math.PI * 2);
    g.fill();
  });

/** Enemy turn: worried: brows pinched up in the middle, wide eyes, a wobbly mouth, a bead of sweat. */
const worriedFace = () =>
  faceTexture('worried', (g) => {
    for (const x of [46, 82]) {
      g.beginPath();
      g.ellipse(x, 56, 7, 12, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(33, 40);
    g.lineTo(56, 31); // inner ends raised: the opposite of the angry slant
    g.moveTo(95, 40);
    g.lineTo(72, 31);
    g.stroke();
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(46, 94);
    g.bezierCurveTo(52, 86, 58, 86, 64, 92);
    g.bezierCurveTo(70, 98, 76, 98, 82, 90);
    g.stroke();
    // Sweat drop at the temple.
    g.fillStyle = '#6ec6ff';
    g.beginPath();
    g.moveTo(106, 30);
    g.quadraticCurveTo(114, 44, 106, 48);
    g.quadraticCurveTo(98, 44, 106, 30);
    g.fill();
  });

/** Knocked out: a skull: XX eyes, a grin of teeth. */
function drawDead(g) {
    g.lineWidth = 7;
    g.beginPath();
    for (const x of [46, 82]) {
      g.moveTo(x - 9, 45);
      g.lineTo(x + 9, 63);
      g.moveTo(x + 9, 45);
      g.lineTo(x - 9, 63);
    }
    g.stroke();
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(42, 88);
    g.lineTo(86, 88); // the jaw line
    for (const x of [51, 60, 69, 78]) {
      g.moveTo(x, 81);
      g.lineTo(x, 95); // teeth
    }
    g.stroke();
}
export const deadFace = () => faceTexture('dead', drawDead);

let skullTex = null;
/**
 * The skull's face painted onto the ball itself (an equirectangular map for
 * a SphereGeometry), so it rolls and tumbles with the body instead of
 * turning to the camera: helpless, not in control. The face sits on the
 * sphere's local -z side (u = 0.75, on the equator), covering about 90°.
 */
export function skullTexture() {
  if (skullTex) return skullTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff'; // white: the material's colour tints it bone
  g.fillRect(0, 0, 512, 256);
  // Old bone: grime in soft brown blotches, darker specks, and a hairline
  // crack across the crown. Seeded, so it's the same skull every time.
  let seed = 9;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    const x = rand() * 512;
    const y = 30 + rand() * 196;
    const r = 6 + rand() * 26;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${110 + rand() * 40},${85 + rand() * 30},${55 + rand() * 20},${0.12 + rand() * 0.22})`);
    grad.addColorStop(1, 'rgba(110,85,55,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(70,55,40,${0.15 + rand() * 0.35})`;
    g.fillRect(rand() * 512, rand() * 256, 1 + rand() * 2.5, 1 + rand() * 2.5);
  }
  g.strokeStyle = 'rgba(60,45,35,0.7)';
  g.lineWidth = 2;
  g.beginPath();
  let cx = 330;
  let cy = 40;
  g.moveTo(cx, cy);
  for (let i = 0; i < 9; i++) {
    cx += 8 + rand() * 10;
    cy += (rand() - 0.35) * 14;
    g.lineTo(cx, cy);
  }
  g.stroke();
  g.fillStyle = g.strokeStyle = `#${CONFIG.colors.enemyFace.toString(16).padStart(6, '0')}`;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // The 128-unit face drawing, centred at u = 0.75, scaled to match the
  // living face's size on the ball.
  g.translate(384, 128);
  g.scale(1.06, 1.06);
  g.translate(-64, -64);
  drawDead(g);
  skullTex = new THREE.CanvasTexture(canvas);
  skullTex.colorSpace = THREE.SRGBColorSpace;
  return skullTex;
}

export const heroFaces = { confident: confidentFace, determined: determinedFace, ouch: ouchFace, worried: worriedFace, dead: deadFace };

// Which way faces turn: toward the active camera, along its view direction
// (the usual camera's, or the kill cam's while it's on). `from` (a camera
// position, each face turning to it from its own ball) is supported but
// unused: a face sprite lies flat to the screen, so off the middle of a
// close perspective view it would tilt into its own sphere.
const faceView = { dir: null, from: null };
const tmpPos = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Point every face at a camera: a fixed direction (`dir`, toward the camera), or, with `from`, the camera's position. */
export function setFaceView(dir, from = null) {
  (faceView.dir ??= new THREE.Vector3()).copy(dir);
  faceView.from = from ? (faceView.fromV ??= new THREE.Vector3()).copy(from) : null;
}

/**
 * A face painted on its ball (design doc: Faces roll with the ball): a thin
 * cap of a sphere just outside the ball, textured with the face, on a pivot
 * at the ball's centre that faceRoller turns. Returns { pivot, face }: add the
 * pivot to the ball's group; `face` is the mesh (swap `face.material.map` for
 * expressions).
 */
export function faceCap(texture, r) {
  const size = r * 1.7; // the face drawing's width, as the camera-facing sprite had it
  const R = r * 1.012; // just off the ball, so the sphere never cuts it
  const geo = new THREE.SphereGeometry(R, 32, 12, 0, Math.PI * 2, 0, THREE.MathUtils.degToRad(CONFIG.look.capAngle)).rotateX(Math.PI / 2); // a cap round +z
  // The drawing laid straight on from the front (+z), as it reads face on.
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / size, 0.5 + pos.getY(i) / size);
  uv.needsUpdate = true;
  // alphaTest: the drawing's empty corners must not write depth, or a wall
  // drawn after it (walls are in the transparent pass) is cut away there.
  // (0.1, not 0.5: at 0.5 a small, zoomed-out face lost its thin strokes.
  // The fat, blocky faces you saw came from a face losing its transparency
  // for good once its ball had faded and come back: see fadeMaterial.)
  const face = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.1 }));
  const pivot = new THREE.Group();
  pivot.position.y = r;
  pivot.add(face);
  return { pivot, face };
}

/**
 * Turn a face cap (from faceCap) with its ball: returns update(ball, look, dt).
 * Rolling, the face rolls with the ball, round the back and over the top,
 * and stays wherever it falls as the ball comes to rest. After a beat at rest
 * (look.restBeat) it turns round to face the active camera, upright, and
 * there it tilts toward
 * where its ball looks (`look` from src/look.js: { x, z, amount } on the
 * ground, { sx, sy, amount } on screen, or null for straight ahead), so the
 * sphere's curve turns the face as a head would.
 */
export function faceRoller(pivot, r, startX, startZ, { walk = false } = {}) {
  const L = CONFIG.look;
  let lastX = startX;
  let lastZ = startZ;
  let placed = false;
  let still = 0; // seconds at rest
  const axis = new THREE.Vector3();
  const roll = new THREE.Quaternion();
  const goal = new THREE.Quaternion();
  const tilt = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const origin = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const restDir = new THREE.Vector3();
  const spinAxis = new THREE.Vector3(1, 0, 0);
  let spinRate = 0; // rad/s the face was last turning at (it coasts on ice)
  const heading = new THREE.Quaternion(); // a walker's: facing the way it goes
  // `hold` (a wince): stop rolling and come round to the front, with the look, at once.
  return (ball, look, dt, hold = false) => {
    // Toward the active camera, from this ball (see setFaceView).
    let toCam = faceView.dir ?? UP;
    if (faceView.from && pivot.parent) {
      pivot.getWorldPosition(tmpPos);
      toCam = tmpDir.subVectors(faceView.from, tmpPos).normalize();
    }
    // At rest the face looks out across the room, toward the camera's side
    // but lower than the camera itself (look.restElevationDeg): pointed
    // straight at a high camera, every face stared up at the sky.
    const hl = Math.hypot(toCam.x, toCam.z);
    if (hl > 0.2) {
      const e = THREE.MathUtils.degToRad(L.restElevationDeg);
      restDir.set((toCam.x / hl) * Math.cos(e), Math.sin(e), (toCam.z / hl) * Math.cos(e));
    } else restDir.copy(toCam); // a camera looking straight down (a kill cut): face it
    // Front and upright, tilted toward the look.
    m.lookAt(restDir, origin, UP);
    goal.setFromRotationMatrix(m);
    if (look) {
      forward.copy(restDir).negate();
      right.crossVectors(forward, UP).normalize();
      up.crossVectors(right, forward).normalize();
      if (look.sx != null) dir.copy(right).multiplyScalar(look.sx).addScaledVector(up, look.sy);
      else dir.set(look.x, 0, look.z);
      axis.crossVectors(restDir, dir);
      if (axis.lengthSq() > 1e-9 && look.amount > 0) {
        tilt.setFromAxisAngle(axis.normalize(), THREE.MathUtils.degToRad(L.tilt) * Math.min(1, look.amount));
        goal.premultiply(tilt);
      }
    }
    if (!placed) {
      pivot.quaternion.copy(goal);
      placed = true;
    }
    // Roll by the distance moved (axis: up × motion). On ice the ball
    // slides rather than rolls: the face's spin coasts on and eases out to
    // rest, facing whichever way it ends up (look.iceSpinDecay); off the
    // ice it rolls with the ball again, and at rest it comes round upright.
    const dx = ball.x - lastX;
    const dz = ball.z - lastZ;
    const dist = Math.hypot(dx, dz);
    if (hold) {
      spinRate = 0;
    } else if (walk) {
      // A walker (a spider) doesn't roll: it turns to face the way it's going.
      if (dist > 1e-6 && dist < 2 && Math.hypot(ball.vx ?? 0, ball.vz ?? 0) >= L.restSpeed && dt > 0) {
        const e = THREE.MathUtils.degToRad(L.walkElevationDeg);
        dir.set((dx / dist) * Math.cos(e), Math.sin(e), (dz / dist) * Math.cos(e));
        m.lookAt(dir, origin, UP);
        heading.setFromRotationMatrix(m);
        pivot.quaternion.slerp(heading, 1 - Math.exp(-L.walkTurnRate * dt));
      }
    } else if (ball.onIce) {
      if (dt > 0 && spinRate > 1e-3) {
        spinRate *= Math.exp(-L.iceSpinDecay * dt);
        roll.setFromAxisAngle(spinAxis, spinRate * dt);
        pivot.quaternion.premultiply(roll);
      }
    } else if (dist > 1e-6 && dist < 2) {
      axis.set(dz, 0, -dx).divideScalar(dist);
      roll.setFromAxisAngle(axis, dist / r);
      pivot.quaternion.premultiply(roll);
      if (dt > 0) {
        spinAxis.copy(axis);
        spinRate = dist / r / dt;
      }
    } else spinRate = 0;
    lastX = ball.x;
    lastZ = ball.z;
    // At rest for a beat: round to the front (and on with the look).
    still = Math.hypot(ball.vx ?? 0, ball.vz ?? 0) < L.restSpeed ? still + dt : 0;
    if (hold && dt > 0) pivot.quaternion.slerp(goal, 1 - Math.exp(-L.winceRate * dt));
    else if (still >= L.restBeat && dt > 0) pivot.quaternion.slerp(goal, 1 - Math.exp(-L.frontRate * dt));
  };
}

