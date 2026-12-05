// HUD (design doc: "Camera, HUD and presentation"): no bar behind it, just
// gold (the score) outlined at the top left; along the bottom, the inventory:
// your artifacts with the keys you hold stacked beside them. (Gear is shown
// beside the hero instead.) Also shows short centred
// banners and the full-screen death / run-complete screen.

import { CONFIG } from '../config.js';
import { keyIcon } from './icons.js';
import { cardById, CARDS } from '../cards.js';

export function createHud(container) {
  const bar = document.createElement('div');
  bar.className = 'hud';
  bar.innerHTML = `<div class="hud-left"><span class="coin"></span><span class="hud-gold">0</span></div><span class="hud-level"></span>`;
  container.appendChild(bar);
  const gold = bar.querySelector('.hud-gold');
  const levelName = bar.querySelector('.hud-level'); // the level's name, top right
  // The keys you hold: a small column beside the artifacts (inventory below).
  const keySlots = document.createElement('div');
  keySlots.className = 'key-stack';
  keySlots.hidden = true;
  const keyHex = (c) => `#${CONFIG.colors.keys[c].toString(16).padStart(6, '0')}`;
  let arriving = 0; // keys still flying into their slots

  // A soft vignette framing the board (lighting.vignette), under the HUD.
  const vignette = document.createElement('div');
  vignette.className = 'vignette';
  vignette.style.setProperty('--vignette', CONFIG.lighting.vignette);
  container.appendChild(vignette);

  // A full-screen fade (to dark and back) for level changes.
  const fader = document.createElement('div');
  fader.className = 'screen-fade';
  container.appendChild(fader);

  // Along the bottom, above the held artifacts: the turn label, then the
  // level's message (tutorials) under it, stacked so they never overlap.
  const bottom = document.createElement('div');
  bottom.className = 'bottom-stack';
  container.appendChild(bottom);
  // A level's message stays for as long as you're on the level.
  const message = document.createElement('div');
  message.className = 'level-message';
  message.setAttribute('role', 'status');
  message.hidden = true;
  bottom.appendChild(message);

  // The inventory, at the foot of the stack: the artifacts you hold (cards in
  // the code) as a row of mini cards, and your keys stacked beside them.
  const inventory = document.createElement('div');
  inventory.className = 'inventory';
  inventory.hidden = true;
  bottom.appendChild(inventory);
  const showInventory = () => (inventory.hidden = hand.hidden && keySlots.hidden);
  // Artifacts: the held row, and the chest pick, a full-screen panel that
  // takes the input.
  const hand = document.createElement('div');
  hand.className = 'card-hand';
  hand.setAttribute('aria-label', 'Your artifacts');
  hand.hidden = true;
  inventory.append(hand, keySlots);
  let shownCards = null;
  // Tapping a held card pauses the game and shows the card; a tap anywhere
  // closes it and play resumes.
  const view = document.createElement('div');
  view.className = 'card-view';
  view.setAttribute('role', 'dialog');
  container.appendChild(view);
  let paused = false;
  function showCardView(id) {
    const c = cardById(id);
    view.innerHTML = '<div class="card big"><span class="card-name"></span><span class="card-icon" aria-hidden="true"></span><span class="card-text"></span></div><p class="card-view-hint">Paused · tap anywhere to continue</p>';
    view.querySelector('.card-icon').textContent = c.icon;
    view.querySelector('.card-name').textContent = c.name;
    view.querySelector('.card-text').textContent = c.text;
    view.setAttribute('aria-label', c.name);
    view.classList.add('on');
    paused = true;
  }
  view.addEventListener('click', () => {
    view.classList.remove('on');
    paused = false;
  });
  /** Paused with no card (the game lost focus): a click anywhere resumes. */
  function showPausedView() {
    if (paused) return; // already held (a card, an artifact pick)
    view.innerHTML = '<p class="card-view-title">Paused</p><p class="card-view-hint">Click anywhere to continue</p>';
    view.setAttribute('aria-label', 'Paused');
    view.classList.add('on');
    paused = true;
  }

  // The kill streak tally (hud.streak), at the left of the board. The
  // numeral's brush-stroke edges come from an SVG filter (turbulence).
  const streakEl = document.createElement('div');
  streakEl.className = 'streak';
  streakEl.setAttribute('aria-live', 'polite');
  streakEl.innerHTML = `<svg width="0" height="0" aria-hidden="true" style="position:absolute"><filter id="sk-brush" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5"/></filter></svg><svg class="sk-slash" viewBox="0 0 400 160" preserveAspectRatio="none" aria-hidden="true"><g fill="#0b0b0d" filter="url(#sk-brush)"><path d="M8 128 C60 112 120 96 190 76 C250 58 320 34 392 8 L384 22 C350 36 360 34 338 46 L372 40 C330 62 300 70 268 84 L300 82 C250 100 200 112 150 124 L176 126 C120 140 70 146 20 150 L44 140 C30 140 18 136 8 128 Z"/><path d="M0 96 C70 84 140 74 230 56 L214 66 C150 82 90 94 24 108 Z" opacity="0.9"/><path d="M120 150 C190 136 250 120 330 92 L318 104 C260 126 200 142 136 156 Z" opacity="0.85"/><circle cx="356" cy="70" r="5"/><circle cx="372" cy="60" r="3"/><circle cx="30" cy="70" r="4"/><circle cx="300" cy="120" r="3.5"/><circle cx="388" cy="48" r="2.5"/></g></svg><span class="sk-pulse"><b class="sk-n">2</b></span><div class="sk-side"><span class="sk-label">Kills</span><span class="sk-calc"></span><span class="sk-score"><span class="coin"></span><b></b></span></div>`;
  container.appendChild(streakEl);

  // Callouts (bonuses, Combo Kill, Bonus turn): a stack above the board's middle.
  const callouts = document.createElement('div');
  callouts.className = 'callouts';
  container.appendChild(callouts);
  let calloutNext = 0; // when the next callout may appear (ms)

  const pick = document.createElement('div');
  pick.className = 'card-pick';
  pick.setAttribute('role', 'dialog');
  pick.setAttribute('aria-label', 'A new artifact');
  container.appendChild(pick);
  let shownKeys = null;
  let shownGold = -1;

  // Low HP: a soft red glow around the screen's edge, slowly pulsing, while
  // you're one hit from a knockout.
  const edge = document.createElement('div');
  edge.className = 'danger-edge';
  container.appendChild(edge);
  let shownDanger = false;

  // "Player Turn" / "Enemy Turn": a small pill near the bottom, above the
  // level's message, always shown, apart from the centre banner.
  const turn = document.createElement('div');
  turn.className = 'turn-label';
  turn.setAttribute('role', 'status');
  bottom.prepend(turn);
  let shownTurn = '';

  // Turn toast: at each change of turn the same words appear big in the
  // screen just below your ball for a moment, then shrink and fly down to become
  // the label. The label itself stays hidden meanwhile, so it never doubles up.
  const toast = document.createElement('div');
  toast.className = 'turn-toast';
  toast.setAttribute('aria-hidden', 'true'); // the label already announces it
  container.appendChild(toast);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  toast.addEventListener('animationend', () => {
    toast.classList.remove('show', 'stay');
    turn.classList.remove('landing');
  });

  const banner = document.createElement('div');
  banner.className = 'banner';
  banner.hidden = true;
  container.appendChild(banner);
  let bannerTimer = 0;

  // Full-screen message ("You Died!", "Run Complete!"): darkens everything
  // (HUD included) and swallows input until hidden, then lightens again.
  const death = document.createElement('div');
  death.className = 'death';
  death.setAttribute('role', 'alert');
  death.innerHTML = '<strong></strong><span></span>';
  death.style.setProperty('--fade', `${CONFIG.hero.deathFadeSeconds}s`);
  container.appendChild(death);
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click', 'contextmenu']) {
    death.addEventListener(type, (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }

  return {
    /** True while a card is open (the game holds still). */
    /** Pause the game (it lost focus) until a click. */
    pause: showPausedView,
    get paused() {
      return paused;
    },
    /** Hold the game still (or let it go) for a modal of another module's (the inspector). */
    hold(on) {
      paused = on;
    },
    /** The level's name, shown at the top right. */
    setLevelName(name) {
      levelName.textContent = name ?? '';
    },
    setGold(n) {
      if (n === shownGold) return;
      const up = n > shownGold && shownGold >= 0;
      shownGold = n;
      gold.textContent = n;
      gold.setAttribute('aria-label', `${n} gold`);
      if (up) {
        gold.classList.remove('bump');
        void gold.offsetWidth;
        gold.classList.add('bump');
      }
    },
    /** Whose turn it is: 'player' or 'enemy'. Pulses when it changes. */
    setTurn(who) {
      if (who === shownTurn) return;
      const first = shownTurn === ''; // no toast for the very first label
      shownTurn = who;
      turn.textContent = who === 'enemy' ? 'Enemy Turn' : 'Player Turn';
      turn.dataset.who = who;
      // Both turns alike: the big label pops up, then flies down to the small
      // label at the bottom, which stays for the whole turn.
      turn.classList.remove('show');
      void turn.offsetWidth;
      turn.classList.add('show');
      if (!first && !reducedMotion?.matches) {
        turn.classList.add('landing'); // hidden until the toast lands on it
        toast.textContent = turn.textContent;
        toast.dataset.who = who;
        // Land on the label's centre, wherever the bottom stack puts it.
        const at = turn.getBoundingClientRect();
        const box = container.getBoundingClientRect();
        toast.style.setProperty('--land-y', `${at.top - box.top + at.height / 2}px`);
        toast.classList.remove('show', 'stay');
        void toast.offsetWidth; // restart the animation
        toast.classList.add('show');
      }
    },
    /**
     * Darken the screen and block input, with a title and a second line.
     * `variant` 'death' titles in red, 'win' in gold.
     */
    showScreen(title, sub, variant = 'death') {
      death.querySelector('strong').textContent = title;
      death.querySelector('span').textContent = sub;
      death.dataset.variant = variant;
      banner.hidden = true;
      death.classList.add('on');
    },
    hideScreen() {
      death.classList.remove('on');
    },
    /**
     * Out of lives: the offer to play on. A panel over the dimmed board:
     * what you get (one more life, full health), a big green Play On with
     * its price in gold, and a pink Give up. Without the gold, Play On is
     * greyed out and its price red. done(true) to play on, done(false) to
     * give up.
     */
    showContinue({ cost, gold, hp }, done) {
      const el = document.createElement('div');
      el.className = 'continue';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'Out of lives');
      el.innerHTML = `<div class="ct-panel">
  <h2 class="ct-title">Out of Lives!</h2>
  <p class="ct-sub">You can still win! Play on and get:</p>
  <div class="ct-gets">
    <div class="ct-get"><span class="ct-icon" aria-hidden="true">❤️</span><b>+1</b><small>Life</small></div>
    <div class="ct-get"><span class="ct-icon" aria-hidden="true">🧪</span><b>${hp}/${hp}</b><small>Health</small></div>
  </div>
  <button type="button" class="ct-play"><span>Play On</span><span class="ct-price"><span class="coin"></span><b>${cost}</b></span></button>
  <p class="ct-note" hidden>Not enough gold (you have ${gold}).</p>
  <button type="button" class="ct-quit">Give up</button>
  <p class="ct-warn">Give up and the level starts over from scratch.</p>
</div>`;
      container.appendChild(el);
      const play = el.querySelector('.ct-play');
      const broke = gold < cost;
      play.disabled = broke;
      el.classList.toggle('broke', broke);
      el.querySelector('.ct-note').hidden = !broke;
      const finish = (answer) => {
        el.remove();
        done(answer);
      };
      play.addEventListener('click', () => finish(true));
      el.querySelector('.ct-quit').addEventListener('click', () => finish(false));
      (broke ? el.querySelector('.ct-quit') : play).focus();
    },
    /**
     * Bonuses Earned, as a level ends: the board dims under a dark veil and
     * the level's bonuses appear one by one, name and value, in a chunky
     * font, about three a second; each is paid as it appears (onLine(b)
     * pays it, plays its sound and returns the gold actually added), and an
     * oversized total under the list counts up with them. The list scrolls
     * if it outgrows the screen. Then a Continue button; done() when pressed.
     */
    showBonuses(list, onLine, done) {
      const el = document.createElement('div');
      el.className = 'bonuses';
      el.innerHTML = '<h2>Bonuses Earned</h2><ul></ul><div class="bn-total"><span class="coin"></span><b>0</b></div><button type="button" class="card-skip bn-go" hidden>Continue</button>';
      container.appendChild(el);
      const ul = el.querySelector('ul');
      const go = el.querySelector('.bn-go');
      // Pointing at a line shows what the bonus is for (CONFIG.bonusTips), just under it.
      const tip = document.createElement('div');
      tip.className = 'bn-tip';
      tip.hidden = true;
      el.appendChild(tip);
      const showTip = (li) => {
        const text = li && CONFIG.bonusTips[li.dataset.base];
        tip.hidden = !text;
        if (!text) return;
        tip.textContent = text;
        const box = li.getBoundingClientRect();
        const host = el.getBoundingClientRect();
        tip.style.left = `${box.left - host.left + box.width / 2}px`;
        tip.style.top = `${box.bottom - host.top + 4}px`;
      };
      ul.addEventListener('pointerover', (e) => showTip(e.target.closest('li')));
      ul.addEventListener('pointerleave', () => showTip(null));
      ul.addEventListener('scroll', () => showTip(null));
      const totalEl = el.querySelector('.bn-total b');
      let total = 0;
      let shown = 0;
      // The total counts up to each new sum over a quarter second.
      const countTo = (to) => {
        const from = shown;
        const t0 = performance.now();
        const step = () => {
          const u = Math.min(1, (performance.now() - t0) / 250);
          shown = Math.round(from + (to - from) * u);
          totalEl.textContent = `${shown}`;
          if (u < 1 && el.isConnected) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        totalEl.parentElement.classList.remove('bump');
        void totalEl.offsetWidth;
        totalEl.parentElement.classList.add('bump');
      };
      if (!list.length) el.querySelector('.bn-total').hidden = true;
      const items = list.length ? list : [{ name: 'None this time', gold: 0 }];
      items.forEach((b, i) => {
        setTimeout(() => {
          const li = document.createElement('li');
          li.innerHTML = '<span></span><b></b>';
          li.querySelector('span').textContent = b.name;
          li.dataset.base = (b.base ?? b.name).replace(/ ×\d+$/, ''); // its tooltip's key
          const paid = b.gold ? onLine?.(b) ?? b.gold : 0;
          li.querySelector('b').textContent = paid ? `${paid}` : '';
          if (!paid) li.className = 'none';
          ul.append(li);
          ul.scrollTop = ul.scrollHeight;
          if (paid) countTo((total += paid));
          if (i === items.length - 1) setTimeout(() => (go.hidden = false), 350);
        }, 450 + i * CONFIG.render.bonusLineSeconds * 1000);
      });
      go.addEventListener('click', () => {
        el.remove();
        done();
      });
    },
    /**
     * A callout: a bonus, "Combo Kill!" or "Bonus turn!" (a trick shot's
     * with a small "Trick Shot" eyebrow over its name), centred above the
     * board for calloutSeconds. Callouts close together stack: each new one
     * waits at least calloutBeat after the last, then appears in place and
     * pushes the older ones up. Returns the seconds until this one is gone.
     */
    /**
     * The kill streak tally, at the left of the board: a big gold brush
     * numeral (the kills in a row) and "KILLS", punching in with each kill
     * and pulsing gently while the streak can still grow; as it ends, the sum
     * ("5 × 10") and then its value (a coin and the gold) are revealed. n 0 hides it.
     */
    streak(n, per = 0) {
      clearTimeout(streakEl.timer);
      if (!n) {
        streakEl.classList.remove('on', 'ending');
        return;
      }
      streakEl.querySelector('.sk-n').textContent = n;
      streakEl.querySelector('.sk-label').textContent = 'Kills';
      streakEl.querySelector('.sk-calc').textContent = `${n} × ${per}`;
      streakEl.querySelector('.sk-score b').textContent = `${n * per}`;
      streakEl.classList.remove('ending', 'punch');
      void streakEl.offsetWidth; // restart the punch
      streakEl.classList.add('on', 'punch');
    },
    /** The streak ends: "5-Kill Streak!", held a moment, then it fades. */
    streakEnd(n, per, seconds) {
      this.streak(n, per);
      streakEl.querySelector('.sk-label').textContent = `${n}-Kill Streak!`;
      streakEl.classList.add('ending');
      streakEl.timer = setTimeout(() => streakEl.classList.remove('on', 'ending'), seconds * 1000);
    },
    callout(title, sub = '', gold = 0, note = '', eyebrow = '') {
      const R = CONFIG.render;
      const now = performance.now();
      const at = Math.max(now, calloutNext);
      calloutNext = at + R.calloutBeat * 1000;
      setTimeout(() => {
        const el = document.createElement('div');
        el.className = 'callout';
        el.innerHTML = '<small></small><strong></strong><span></span><em></em>';
        el.querySelector('small').textContent = eyebrow;
        el.querySelector('small').hidden = !eyebrow;
        el.querySelector('strong').textContent = gold ? `${title} +${gold}` : title;
        el.querySelector('span').textContent = sub;
        el.querySelector('span').hidden = !sub;
        el.querySelector('em').textContent = note;
        el.querySelector('em').hidden = !note;
        callouts.appendChild(el);
        setTimeout(() => {
          el.classList.add('out');
          setTimeout(() => el.remove(), 300);
        }, R.calloutSeconds * 1000);
      }, at - now);
      return (at - now) / 1000 + R.calloutSeconds;
    },
    /**
     * The peddler (between levels): a supply shop. Your gold and HP, then each
     * item with its price; one you couldn't use or can't afford is greyed out.
     * `model` is { gold, hp, maxHp, items: [{ name, icon, text, price, useless, poor }] };
     * `actions` { buy(i), leave() }. Returns { update(model), close() }.
     */
    showPeddler(model, actions) {
      const el = document.createElement('div');
      el.className = 'peddler';
      container.appendChild(el);
      const render = (m) => {
        el.innerHTML = `<div class="pd-panel"><h2>The Peddler</h2><p class="pd-gold"><i class="coin"></i><span></span><small></small></p><div class="pd-offers"></div>
          <div class="pd-actions"><button type="button" class="card-skip pd-leave">Continue</button></div></div>`;
        el.querySelector('.pd-gold span').textContent = m.gold;
        el.querySelector('.pd-gold small').textContent = `${m.hp}/${m.maxHp} HP`;
        const list = el.querySelector('.pd-offers');
        m.items.forEach((it, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `pd-offer${it.useless ? ' useless' : it.poor ? ' poor' : ''}`;
          b.disabled = it.useless || it.poor;
          b.innerHTML = '<span class="pd-icon" aria-hidden="true"></span><span class="pd-name"></span><span class="pd-text"></span><b class="pd-price"></b>';
          b.querySelector('.pd-icon').textContent = it.icon;
          b.querySelector('.pd-name').textContent = it.name;
          b.querySelector('.pd-text').textContent = it.text;
          b.querySelector('.pd-price').textContent = `${it.price}`;
          b.addEventListener('click', () => actions.buy(i));
          list.append(b);
        });
        el.querySelector('.pd-leave').addEventListener('click', actions.leave);
      };
      render(model);
      return {
        update: render,
        close: () => el.remove(),
      };
    },
    /**
     * A chest's artifact. With none held: the card, with Take and Skip. With
     * one held: yours and the new one side by side, with Keep yours and Swap.
     * A skipped artifact is gone. done(replace) gets null (taken into the
     * empty slot), the swapped-out card's id, or false for a skip.
     */
    showCardFind(id, held, done, { kicker = 'New artifact', onTick = null, onLand = null } = {}) {
      paused = true; // the game holds still while you choose
      const finish = (answer) => {
        pick.classList.remove('on');
        paused = false;
        done(answer);
      };
      const cardFace = (cid, extra = '') => {
        const c = cardById(cid);
        const el = document.createElement('div');
        el.className = `card ${extra}`;
        el.innerHTML = `<span class="card-name"></span><span class="card-icon" aria-hidden="true"></span><span class="card-text"></span>`;
        el.querySelector('.card-icon').textContent = c.icon;
        el.querySelector('.card-name').textContent = c.name;
        el.querySelector('.card-text').textContent = c.text;
        return el;
      };
      const old = held.length >= CONFIG.cards.slots ? held[held.length - 1] : null;
      pick.innerHTML = '<p class="pick-kicker"></p><div class="pick-pair"></div><p class="pick-note">Skip it and it\'s gone.</p><div class="confirm-row"><button type="button" class="card-skip no"></button><button type="button" class="card-skip yes"></button></div>';
      pick.querySelector('.pick-kicker').textContent = kicker;
      const pair = pick.querySelector('.pick-pair');
      const side = (label, face) => {
        const col = document.createElement('div');
        col.className = 'pick-side';
        col.innerHTML = '<span class="pick-label"></span>';
        col.querySelector('.pick-label').textContent = label;
        col.append(face);
        pair.append(col);
      };
      if (old) side('Yours', cardFace(old, 'held'));
      const face = cardFace(id, 'new');
      side(old ? 'New' : '', face);
      pair.classList.toggle('two', !!old);
      const no = pick.querySelector('.no');
      const yes = pick.querySelector('.yes');
      no.textContent = old ? 'Keep yours' : 'Skip';
      yes.textContent = old ? 'Swap' : 'Take';
      no.addEventListener('click', () => finish(false));
      yes.addEventListener('click', () => finish(old));
      pick.classList.add('on');
      // Like a prize wheel: the new card flicks through other artifacts, fast
      // at first, slowing to a dramatic stop on the one you found. The
      // choices wait until it lands.
      const R = CONFIG.render;
      const show = (cid) => {
        const c = cardById(cid);
        face.querySelector('.card-icon').textContent = c.icon;
        face.querySelector('.card-name').textContent = c.name;
        face.querySelector('.card-text').textContent = c.text;
      };
      const others = CARDS.map((c) => c.id).filter((cid) => cid !== id && !held.includes(cid));
      const land = () => {
        show(id);
        face.classList.remove('spinning');
        face.classList.add('landed');
        no.disabled = yes.disabled = false;
        yes.focus();
        onLand?.();
      };
      if (!others.length) {
        land();
        return;
      }
      no.disabled = yes.disabled = true;
      face.classList.add('spinning');
      let wait = R.pickSpinStart;
      let last = null;
      const step = () => {
        if (wait >= R.pickSpinEnd) {
          land();
          return;
        }
        let next = others[Math.floor(Math.random() * others.length)];
        if (next === last && others.length > 1) next = others[(others.indexOf(next) + 1) % others.length];
        last = next;
        show(next);
        onTick?.(wait / R.pickSpinEnd);
        setTimeout(step, wait * 1000);
        wait *= R.pickSpinGrow;
      };
      step();
    },
    /**
     * Your artifacts are lost (a knockout): each held card is tossed up out
     * of the inventory, about its own height, then falls away off the bottom
     * of the screen, tumbling, one just after another. `delay` seconds first.
     * (The hand itself empties as the game clears your cards.)
     */
    tossCards(delay = 0) {
      const R = CONFIG.render;
      const box = container.getBoundingClientRect();
      const chips = [...hand.querySelectorAll('.card-chip')];
      chips.forEach((chip, i) => {
        const r = chip.getBoundingClientRect();
        const c = chip.cloneNode(true);
        Object.assign(c.style, {
          position: 'absolute',
          left: `${r.left - box.left}px`,
          top: `${r.top - box.top}px`,
          width: `${r.width}px`,
          height: `${r.height}px`,
          margin: '0',
          zIndex: '7',
          pointerEvents: 'none',
        });
        container.appendChild(c);
        const mid = (chips.length - 1) / 2;
        const drift = (i - mid) * 34 + (Math.random() - 0.5) * 16; // fanning out a little
        // Tumbling on the way down: at least a good quarter turn, either way.
        const dirn = i - mid !== 0 ? Math.sign(i - mid) : Math.random() < 0.5 ? -1 : 1;
        const spin = dirn * (110 + Math.random() * 90);
        const fall = box.bottom - r.top + r.height * 1.5;
        const up = -r.height * R.cardTossHeight;
        const k = R.cardTossScale;
        c.style.transformOrigin = '50% 50%';
        c.animate(
          [
            { transform: 'translate(0, 0) rotate(0deg) scale(1)', easing: 'cubic-bezier(0.2, 0.75, 0.4, 1)' },
            // Up high and big, so you see what you're losing...
            { transform: `translate(${drift * 0.3}px, ${up}px) rotate(${spin * 0.06}deg) scale(${k})`, offset: 0.28, easing: 'ease-in-out' },
            // ...hanging there a beat...
            { transform: `translate(${drift * 0.35}px, ${up * 0.97}px) rotate(${spin * 0.1}deg) scale(${k})`, offset: 0.38, easing: 'cubic-bezier(0.55, 0, 0.9, 0.45)' },
            // ...then dropping away off the screen.
            { transform: `translate(${drift}px, ${fall}px) rotate(${spin}deg) scale(${k * 0.8})` },
          ],
          { duration: R.cardTossSeconds * 1000, delay: (delay + i * 0.09) * 1000, fill: 'both' },
        ).onfinish = () => c.remove();
      });
      // The real hand goes at once, so nothing is left behind the tossed copies.
      hand.innerHTML = '';
      hand.hidden = true;
      shownCards = '';
      showInventory();
    },
    /** A held artifact just acted: its card pops (a quick swell and settle). */
    cardPop(id) {
      const chip = hand.querySelector(`.card-chip[data-id="${id}"]`);
      if (!chip) return;
      chip.classList.remove('pop');
      void chip.offsetWidth; // restart it
      chip.classList.add('pop');
      chip.onanimationend = () => chip.classList.remove('pop'); // (and the stack drops back under the toast)
    },
    /** The row of cards you hold. */
    setCards(ids) {
      const key = ids.join();
      if (key === shownCards) return;
      shownCards = key;
      hand.innerHTML = '';
      for (const id of ids) {
        const c = cardById(id);
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'card-chip';
        chip.dataset.id = id;
        chip.setAttribute('aria-label', `${c.name}: ${c.text}`);
        chip.innerHTML = '<span aria-hidden="true"></span><b></b>'; // a mini artifact card: icon over name
        chip.firstChild.textContent = c.icon;
        chip.lastChild.textContent = c.name;
        chip.addEventListener('click', () => showCardView(id));
        hand.appendChild(chip);
      }
      hand.hidden = ids.length === 0;
      showInventory();
    },
    /**
     * A key you just picked up, at page point `from`: it flies to the middle
     * of the screen, growing and spinning, holds there a moment, then flies
     * into its slot in the inventory (settling its spin), and the slot fills
     * as it lands. Call after the key is added to your keys (it flies to the
     * last slot).
     */
    flyKey(color, from) {
      const K = CONFIG.render;
      const el = document.createElement('div');
      el.className = 'key-fly';
      el.innerHTML = keyIcon(keyHex(color));
      document.body.appendChild(el);
      arriving++;
      shownKeys = null;
      const start = performance.now();
      const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
      const t1 = K.keyToCenterSeconds;
      const t2 = t1 + K.keyHoldSeconds;
      const t3 = t2 + K.keyToSlotSeconds;
      const spinAt = (t) => t * K.keySpinTurns * 360; // degrees, while spinning freely
      const spinEnd = Math.ceil(spinAt(t2) / 360 + 0.5) * 360; // the next full turn after the hold: faces front
      const frame = (now) => {
        const t = (now - start) / 1000;
        const mid = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
        let x;
        let y;
        let scale;
        let spin;
        if (t < t1) {
          const u = ease(t / t1);
          x = from.x + (mid.x - from.x) * u;
          y = from.y + (mid.y - from.y) * u;
          scale = 1 + (K.keyCenterScale - 1) * u;
          spin = spinAt(t);
        } else if (t < t2) {
          x = mid.x;
          y = mid.y;
          scale = K.keyCenterScale;
          spin = spinAt(t);
        } else {
          const u = ease(Math.min(1, (t - t2) / K.keyToSlotSeconds));
          const slots = keySlots.querySelectorAll('.key-slot');
          const slot = slots[slots.length - arriving] ?? slots[slots.length - 1];
          const r = slot ? slot.getBoundingClientRect() : keySlots.getBoundingClientRect();
          x = mid.x + (r.left + r.width / 2 - mid.x) * u;
          y = mid.y + (r.top + r.height / 2 - mid.y) * u;
          scale = K.keyCenterScale + (1 - K.keyCenterScale) * u;
          spin = spinAt(t2) + (spinEnd - spinAt(t2)) * u;
          if (t >= t3) {
            el.remove();
            arriving--;
            shownKeys = null; // re-render on the next setKeys, showing the slot
            return;
          }
        }
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) perspective(200px) rotateY(${spin.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    /** The keys you hold, as a list of colours ('red', 'blue', 'yellow'). */
    setKeys(keys) {
      const key = `${keys.join()}|${arriving}`;
      if (key === shownKeys) return;
      shownKeys = key;
      // The newest slots stay empty while their keys are still flying in (flyKey).
      keySlots.innerHTML = keys
        .map((c, i) => `<span class="key-slot${i >= keys.length - arriving ? ' arriving' : ''}" title="${c} key">${keyIcon(keyHex(c))}</span>`)
        .join('');
      keySlots.setAttribute('aria-label', keys.length ? `Keys: ${keys.join(', ')}` : 'No keys');
      keySlots.hidden = keys.length === 0;
      showInventory();
    },
    /** Red screen edge on or off (low HP). */
    setDanger(on) {
      if (on === shownDanger) return;
      shownDanger = on;
      edge.classList.toggle('on', on);
    },
    /** Centred message for `seconds`; a second line is optional. */
    /** Fade the screen to dark (on) or back (off) over `seconds`. */
    fade(on, seconds = 0.3) {
      fader.style.transitionDuration = `${seconds}s`;
      fader.classList.toggle('on', on);
    },
    /** Show a level's message at the bottom of the screen, or hide it (null). */
    setMessage(text) {
      message.textContent = text ?? '';
      message.hidden = !text;
    },
    /** A big centre banner; `cause` is a small line under it saying what earned it (a bonus turn's "Combo Kill"). */
    banner(title, sub = '', seconds = 1.6, cause = '') {
      banner.innerHTML = `<strong></strong><span></span><em></em>`;
      banner.querySelector('strong').textContent = title;
      banner.querySelector('span').textContent = sub;
      banner.querySelector('em').textContent = cause;
      banner.querySelector('em').hidden = !cause;
      banner.hidden = false;
      banner.classList.remove('show');
      void banner.offsetWidth; // restart the entry animation
      banner.classList.add('show');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => (banner.hidden = true), seconds * 1000);
    },
  };
}
