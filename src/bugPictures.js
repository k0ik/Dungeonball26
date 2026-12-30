// Pictures for a bug report (game.js setupBugReport): whatever the player
// picks (a screenshot, a phone's HEIC photo...) is redrawn as a JPEG no bigger
// than CONFIG.bugReport.picture allows. That keeps the report small, and
// leaves behind anything hidden in the file (such as where a photo was taken).
import { CONFIG } from './config.js';

/** Shrink w x h to fit `side` on its longer side (never enlarge). */
export function fitWithin(w, h, side) {
  const k = Math.min(1, side / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** A picked file as a JPEG data URL. Rejects if the browser can't read it as a picture. */
export async function shrinkPicture(file) {
  const P = CONFIG.bugReport.picture;
  const src = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement('canvas');
  let side = P.maxSide;
  for (let tries = 0; tries < 5; tries++) {
    const { w, h } = fitWithin(img.naturalWidth, img.naturalHeight, side);
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff'; // (a JPEG has no see-through)
    c.fillRect(0, 0, w, h);
    c.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL('image/jpeg', P.quality);
    if (out.startsWith('data:image/jpeg') && out.length <= P.maxChars) return out;
    side *= 0.7;
  }
  throw new Error('too big');
}
