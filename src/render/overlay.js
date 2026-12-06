// HTML layer over the canvas for things that must always face the viewer:
// HP bars (one notch per HP; enemies' grow with max HP), "!" markers over
// enemies that can see the hero (pinned to the screen edge when the enemy is
// off screen), floating damage numbers, and the hero's gear icons (sword on
// the right, shield on the left). Positions come from projecting
// world points through the camera each frame.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { SWORD_ICON, SHIELD_ICON } from './icons.js';

const BAR_HEIGHT = 0.3; // tiles above the top of the ball
const ALERT_HEIGHT = 0.75; // tiles above the top of the ball
const EDGE_MARGIN = 18; // px kept clear at the screen edges for pinned markers
// px kept clear at the top: the gold, and the turn label under it (which ends
// at about 77px), so a "!" pinned to the top edge is never hidden behind them.
const TOP_RESERVED = 84;
const BOTTOM_RESERVED = 56; // the row of held cards

export function createOverlay(container, camera) {
  const layer = document.createElement('div');
  layer.className = 'overlay';
  container.appendChild(layer);

  const bars = new Map(); // ball -> { el, fill, shown }
  const alerts = new Map(); // ball -> { el, on, acting, lost }
  /** The "?" is over: back to a (hidden, unless it sees you) "!". */
  function endLost(a) {
    a.lost = false;
    a.el.classList.remove('lost');
    a.el.style.visibility = '';
    a.el.firstChild.textContent = '!';
    a.el.hidden = !a.on;
  }
  const floats = new Set(); // { el, x, y, z }: re-placed each frame so they stay on the world spot
  const v = new THREE.Vector3();
  const side = new THREE.Vector3();

  // Gear beside the hero: one slot each side.
  const gear = { ball: null, sword: makeGear('gear-icon sword'), shield: makeGear('gear-icon shield'), shown: '' };
  function makeGear(className) {
    const el = document.createElement('div');
    el.className = className;
    el.hidden = true;
    layer.appendChild(el);
    return el;
  }

  // Your ball's marker: shown pinned to the screen edge when a map drag has
  // left the ball off screen. Tapping it brings the view back (onHeroMarker).
  const heroMarker = document.createElement('button');
  heroMarker.className = 'hero-edge';
  heroMarker.hidden = true;
  heroMarker.setAttribute('aria-label', 'Back to your ball');
  layer.appendChild(heroMarker);
  let heroMarkerBall = null;
  let onHeroMarker = null;
  heroMarker.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    onHeroMarker?.();
  });

  function toScreen(x, y, z) {
    v.set(x, y, z).project(camera);
    // Behind a perspective camera (the chase cam's): nowhere on screen.
    if (v.z > 1) return { left: -1e4, top: -1e4 };
    return { left: ((v.x + 1) / 2) * layer.clientWidth, top: ((1 - v.y) / 2) * layer.clientHeight };
  }

  /**
   * The screen point `tiles` above the top of `ball`'s outline, measured on
   * screen at the ball's own scale, so HP bars and "!" clear the ball at any
   * camera angle (a height in the world lifts a label less the more steeply
   * the camera looks down).
   */
  function aboveBall(ball, tiles) {
    const c = toScreen(ball.x, ball.radius, ball.z);
    side.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(ball.radius);
    const e = toScreen(ball.x + side.x, ball.radius + side.y, ball.z + side.z);
    const radiusPx = Math.hypot(e.left - c.left, e.top - c.top);
    // A goblin's hat (and an Ice ball's ushanka) stands above its ball: labels clear that too.
    const G = CONFIG.render.goblin;
    // (Once the hat has come off, at 1 HP, they drop back to a bare head's height.)
    const extra = ball.kind !== 'enemy' || ball.hatOff ? 0 : !ball.type && G ? G.labelLift : ball.type === 'ice' ? CONFIG.render.ushanka.labelLift : ball.type === 'brute' ? CONFIG.render.brute.labelLift : ball.type === 'sticky' ? CONFIG.render.stickyHelm.labelLift : ball.type === 'jekyll' ? CONFIG.render.nightcap.labelLift : ball.type === 'tarantula' ? CONFIG.render.tarantula.labelLift : ball.type === 'dummy' ? 0.14 : 0;
    return { left: c.left, top: c.top - radiusPx * (1 + (tiles + extra) / ball.radius) };
  }

  function placeAt(el, left, top) {
    el.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translate(-50%, -100%)`;
  }

  function place(el, x, y, z) {
    const p = toScreen(x, y, z);
    placeAt(el, p.left, p.top);
  }

  function removeAlert(ball) {
    alerts.get(ball)?.el.remove();
    alerts.delete(ball);
  }

  return {
    /** Track `ball` (or null for none) with an edge marker whenever it's off screen; `onTap` runs when it's tapped. */
    setHeroMarker(ball, onTap) {
      heroMarkerBall = ball;
      onHeroMarker = onTap;
      if (!ball) heroMarker.hidden = true;
    },
    /** Where a world point is on the page (viewport pixels), for effects that fly into the HUD. */
    pagePoint(x, y, z) {
      const p = toScreen(x, y, z);
      const r = layer.getBoundingClientRect();
      return { x: r.left + p.left, y: r.top + p.top };
    },
    /**
     * HP bar over a ball: one notch per HP, longer for more max HP. The hero's
     * is green like the mockup, enemies' pink.
     */
    addBar(ball, variant = 'enemy') {
      const el = document.createElement('div');
      el.className = `tag ${variant}`;
      el.innerHTML = `<span class="hp"><span class="fill"></span></span>`;
      const hp = el.querySelector('.hp');
      hp.style.setProperty('--segments', ball.maxHp);
      hp.style.width = `${Math.max(CONFIG.render.hpBarMinPx, CONFIG.render.hpBarPxPerHp * ball.maxHp)}px`;
      layer.appendChild(el);
      bars.set(ball, { el, fill: el.querySelector('.fill'), shown: -1 });
    },
    removeBar(ball) {
      bars.get(ball)?.el.remove();
      bars.delete(ball);
      removeAlert(ball);
    },
    /** Remove every enemy's bar and marker (the hero's bar stays). */
    clearEnemies(hero) {
      for (const ball of [...bars.keys()]) if (ball !== hero) this.removeBar(ball);
      for (const ball of [...alerts.keys()]) removeAlert(ball);
    },
    /** Show or hide an enemy's "!"; `acting` makes it pulse while it takes its turn. */
    setAlert(ball, on, acting = false) {
      let a = alerts.get(ball);
      if (!a) {
        const el = document.createElement('div');
        el.className = 'alert';
        // The pulse animates the inner span: scaling the positioned element
        // itself would also scale its screen position.
        el.innerHTML = '<span>!</span>';
        el.hidden = true;
        layer.appendChild(el);
        a = { el, on: false, acting: false, lost: false };
        el.addEventListener('animationend', (e) => {
          if (e.animationName === 'alert-lost') endLost(a);
        });
        alerts.set(ball, a);
      }
      if (on && a.lost) endLost(a); // it sees you again: back to the "!"
      if (a.on !== on) {
        a.on = on;
        a.el.hidden = !on && !a.lost;
      }
      if (a.acting !== acting) {
        a.acting = acting;
        a.el.classList.toggle('acting', acting);
      }
    },
    /**
     * An enemy lost sight of you: its "!" turns into a white "?" that stays a
     * second, then fades away (the CSS animation; overlay.lostSeconds).
     */
    lostSight(ball) {
      const a = alerts.get(ball);
      if (!a) return;
      a.lost = true;
      a.el.hidden = false;
      a.el.firstChild.textContent = '?';
      a.el.classList.remove('lost');
      void a.el.offsetWidth; // restart the fade if it was already running
      a.el.classList.add('lost');
    },
    /**
     * Rising, fading label at a world point, e.g. "-1". With `follow` (a ball),
     * it rides above that ball as it moves instead of staying where it was made.
     */
    float(text, x, z, height, className = '', follow = null) {
      const el = document.createElement('div');
      el.className = `float ${className}`;
      el.textContent = text;
      layer.appendChild(el);
      const f = { el, x, y: height, z, follow };
      floats.add(f);
      place(el, x, height, z);
      el.addEventListener('animationend', () => {
        el.remove();
        floats.delete(f);
      });
    },
    /** Place things through this camera from now on (the kill cam's, while its cut is on). */
    setCamera(c) {
      camera = c;
    },
    /** Show the hero's gear: sword 'whole' | null, shield true/false. */
    setGear(ball, { sword, shield, descent = null }) {
      gear.ball = ball;
      gear.descent = descent; // going down the stairs: they go with the ball
      const key = `${sword}|${shield}`;
      if (key === gear.shown) return;
      gear.shown = key;
      gear.sword.hidden = !sword;
      gear.sword.innerHTML = sword ? SWORD_ICON : '';
      gear.sword.title = 'Sword: +3 attack for your next shot';
      gear.shield.hidden = !shield;
      gear.shield.innerHTML = shield ? SHIELD_ICON : '';
      gear.shield.title = 'Shield: blocks the next enemy hit';
    },
    update() {
      // Floating labels stay inside the view (below the HUD bar), so a value
      // earned near the edge is never lost off screen.
      for (const f of floats) {
        const p = f.follow ? toScreen(f.follow.x, f.y, f.follow.z) : toScreen(f.x, f.y, f.z);
        const half = f.el.offsetWidth / 2 + 4;
        placeAt(
          f.el,
          Math.min(layer.clientWidth - half, Math.max(half, p.left)),
          Math.min(layer.clientHeight - 8, Math.max(TOP_RESERVED + 2, p.top)),
        );
      }
      if (gear.ball && (!gear.sword.hidden || !gear.shield.hidden)) {
        // Beside the ball at its centre height, just clear of its edge on screen.
        const b = gear.ball;
        // Down the stairs, they follow the drawn ball: sinking, shrinking and fading as it darkens.
        const d = gear.descent;
        const s = d ? d.scale : 1;
        const y = b.radius * s + (d ? d.dy : 0);
        const z = b.z + (d ? d.dz : 0);
        const c = toScreen(b.x, y, z);
        side.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(b.radius * s);
        const e = toScreen(b.x + side.x, y + side.y, z + side.z);
        const fade = d ? (d.visible ? Math.max(0, 1 - d.dark * 1.1) : 0) : 1;
        gear.sword.style.opacity = gear.shield.style.opacity = fade < 1 ? fade.toFixed(3) : '';
        // They scale with the zoom: sized for a ball about 14 px across in
        // radius (the old resting view), bigger as the camera closes in.
        const radius = Math.abs(e.left - c.left);
        const k = Math.min(3, Math.max(0.8, radius / s / 14)) * s; // (shrinking with the ball down the stairs)
        const gap = radius + 13 * k;
        gear.sword.style.transform = `translate(${(c.left + gap).toFixed(1)}px, ${c.top.toFixed(1)}px) translate(-50%, -50%) scale(${k.toFixed(3)})`;
        gear.shield.style.transform = `translate(${(c.left - gap).toFixed(1)}px, ${c.top.toFixed(1)}px) translate(-50%, -50%) scale(${k.toFixed(3)})`;
      }
      for (const [ball, bar] of bars) {
        // No bar over your skull (knocked out).
        if (bar.el.hidden !== !!ball.inert) bar.el.hidden = !!ball.inert;
        if (ball.inert) continue;
        const at = aboveBall(ball, BAR_HEIGHT);
        placeAt(bar.el, at.left, at.top);
        if (bar.shownMax !== ball.maxHp) {
          // Max HP can change (the Chicken Heart artifact): one notch per HP.
          bar.shownMax = ball.maxHp;
          bar.shown = -1;
          const hp = bar.el.querySelector('.hp');
          hp.style.setProperty('--segments', ball.maxHp);
          hp.style.width = `${Math.max(CONFIG.render.hpBarMinPx, CONFIG.render.hpBarPxPerHp * ball.maxHp)}px`;
        }
        if (bar.shown !== ball.hp) {
          bar.shown = ball.hp;
          bar.fill.style.width = `${(100 * ball.hp) / ball.maxHp}%`;
        }
      }
      const w = layer.clientWidth;
      const h = layer.clientHeight;
      if (heroMarkerBall) {
        const b = heroMarkerBall;
        const p = toScreen(b.x, b.radius, b.z);
        const r = 10; // about the ball's size on screen at the resting zoom
        const off = p.left < -r || p.left > w + r || p.top < -r || p.top > h + r;
        heroMarker.hidden = !off;
        if (off) {
          const left = Math.min(w - EDGE_MARGIN - 6, Math.max(EDGE_MARGIN + 6, p.left));
          const top = Math.min(h - BOTTOM_RESERVED - EDGE_MARGIN, Math.max(TOP_RESERVED + EDGE_MARGIN, p.top));
          heroMarker.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translate(-50%, -50%)`;
        }
      }
      for (const [ball, a] of alerts) {
        if (!a.on && !a.lost) continue;
        const p = aboveBall(ball, ALERT_HEIGHT);
        // Off screen: pin to the nearest edge so the watcher is never a surprise.
        const left = Math.min(w - EDGE_MARGIN, Math.max(EDGE_MARGIN, p.left));
        const top = Math.min(h - EDGE_MARGIN, Math.max(TOP_RESERVED + EDGE_MARGIN, p.top));
        const pinned = left !== p.left || top !== p.top;
        if (a.lost && !a.on) {
          a.el.style.visibility = pinned ? 'hidden' : ''; // a "?" off screen isn't pinned to the edge
          if (pinned) continue;
        }
        a.el.classList.toggle('edge', pinned);
        placeAt(a.el, left, pinned ? top + 12 : top);
      }
    },
  };
}
