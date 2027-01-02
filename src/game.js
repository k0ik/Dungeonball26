// The game loop and turn manager (design doc: "Core loop and turn structure").
//
// A round: you aim and shoot; once everything is at rest, the enemies move,
// all at once: any that can see you lunge, a random half of the rest patrol.
// Then everything settles and it's your shot again. If your HP hits 0 you
// lose a life and respawn at the start, and the round ends there.
//
// Phases:
//   aim        at rest, input open
//   shot       your ball (and whatever it knocked) is rolling
//   enemyWait  the enemies' short telegraph before they all move at once
//   enemyMove  the enemies' moves are rolling
//   down       you were knocked out; waiting to respawn
//   won        you cleared the last level; the run-complete screen is up
//
// Levels (M6): the exit loads the next level. HP, gear, lives and gold carry
// over; keys don't. After the last level the run starts over.

import * as THREE from 'three';
import { CONFIG } from './config.js';
import { fitWithin, shrinkPicture } from './bugPictures.js';
import { parseLevel, tileCenter, tileAt, isHazard } from './level.js';
import { freeSpawn } from './spawn.js';
import { createWorld, createBall, stepWorld, isAtRest, speedOf, overlapsSolid, applyBumperKicks, applyRubberRebound, lineClear } from './physics.js';
import { predictKill } from './killPredict.js';
import { chooseVantage } from './killCutVantage.js';
import { setFaceView } from './render/faces.js';
import { createCombat, createEnemy } from './combat.js';
import { canSee, lungeClear } from './sight.js';
import { lungeVelocity, lungeSafe, patrolMove, pickPatrollers, walkDistances, seekerMove } from './turns.js';
import { shotFromDrag, previewPath, heldShot, aimTrail } from './aim.js';
import { buildLevelView, tickLevelView } from './render/levelView.js';
import { themeOf } from './render/themes.js';
import { setSeeThrough, setStrokeView } from './render/materials.js';
import { createBallView } from './render/ballView.js';
import { createEnemyView } from './render/enemyView.js';
import { createTurnRing } from './render/turnRing.js';
import { createOverlay } from './render/overlay.js';
import { createHud } from './render/hud.js';
import { createAimView } from './render/aimView.js';
import { createCameraRig } from './render/cameraRig.js';
import { createViewCam } from './render/viewCam.js';
import { createAudio } from './audio.js';
import { createObjects, resolveObjects, blastObjects } from './objects.js';
import { rollLoot, rollEnemyDrops, canCollect, collect, swingSword, endSwordShot, coinStreakBonus, hurtGold, splitGold } from './loot.js';
import { createObjectsView, propMesh } from './render/objectsView.js';
import { createInspector } from './render/inspectView.js';
import { createShopView } from './render/shopView.js';
import { createIceView } from './render/iceView.js';
import { createIce, meltIce, stepIce } from './ice.js';
import { createLooks } from './look.js';
import { createItemsView, itemMesh } from './render/itemsView.js';
import { createHeldGear } from './render/heldGear.js';
import { createTrails } from './render/trails.js';
import { createBloom } from './render/bloom.js';
import { createLighting } from './render/lighting.js';
import { createEffects } from './render/effects.js';
import { createDoorsView } from './render/doorsView.js';
import { openDoors } from './doors.js';
import { has, offerCards, takeCard, cardById } from './cards.js';
import { disposeTree } from './render/dispose.js';

/** levels: [{ id, name, text }]. */
export function createGame(container, levels, startIndex = 0) {
  // --- Rendering -----------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true }); // stencil: the pickup x-ray mask
  // Adaptive resolution (render.adaptive*): start sharp, step the pixel ratio
  // down while the frame rate stays low, so slower phones stay smooth.
  const perf = { ratio: Math.min(window.devicePixelRatio, CONFIG.render.maxPixelRatio), frames: 0, time: 0, js: 0, worst: 0, settle: 1, shown: '' };
  perf.best = perf.ratio; // where it starts: the most it steps back up to (lowered if stepping up made it stutter)
  perf.clock = 0; // seconds of play counted here, for the step-up back-off
  perf.lastDown = -Infinity;
  perf.lastUp = -Infinity;
  renderer.setPixelRatio(perf.ratio);
  renderer.setClearColor(CONFIG.colors.background);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const lighting = createLighting(scene);
  const backdrop = new THREE.Color(); // the clear colour, each frame (themes with dimBackground)
  const bloom = createBloom(renderer, scene); // glowing things bleed light (B toggles it)

  const rig = createCameraRig();
  // The camera you see through: high, looking up the table; optionally pushed
  // in behind your ball during your shots (camera.chase, off for now; never
  // under reduce motion).
  const viewCam = createViewCam();
  const overlay = createOverlay(container, viewCam.camera);
  const chaseOn = CONFIG.camera.chase && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  // The kill cam's frame: a vignette and letterbox bars, shown while the cut is on (CSS, .kill-cut).
  const cutFrame = document.createElement('div');
  cutFrame.className = 'cut-frame';
  cutFrame.innerHTML = '<div class="cut-vignette"></div><div class="cut-bar top"></div><div class="cut-bar bottom"></div>';
  container.appendChild(cutFrame);
  const hud = createHud(container);
  const inspector = createInspector(container, (on) => hud.hold(on));
  const shopView = createShopView(container);
  const sfx = createAudio(rig.camera);

  // The hero persists across levels; the level, its world and its view don't.
  const hero = createBall({ x: 0, z: 0, kind: 'hero', id: 'hero' });
  Object.assign(hero, { atk: CONFIG.hero.atk, maxHp: CONFIG.hero.maxHp, hp: CONFIG.hero.maxHp, shield: false, sword: 0 });
  const heroView = createBallView(hero, { color: CONFIG.colors.hero, finish: CONFIG.render.heroFinish, toCamera: rig.toCamera, stroke: CONFIG.render.heroStroke });
  scene.add(heroView.object);
  overlay.addBar(hero, 'hero');

  const aimView = createAimView(rig.yaw);
  scene.add(aimView.object);
  // Red dashed rings under the enemies about to move, so you know where to look.
  const actorRings = new Map(); // enemy -> ring

  const combat = createCombat();
  const objectsView = createObjectsView(scene);
  const effects = createEffects(scene);
  const trails = createTrails(scene); // fast balls' streaks
  /** Plain floor at (x, z): no pit, lava or wall (where a splat can land). */
  const onFloor = (x, z) => {
    const t = tileAt(level, Math.floor(x), Math.floor(z));
    if (t === 'wall' || t === 'half') return false;
    // Clear of lava and pits by a stain's width, so it doesn't lap over the edge.
    return ![[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]].some(([dx, dz]) => isHazard(tileAt(level, Math.floor(x + dx), Math.floor(z + dz))));
  };
  /**
   * The nearest wall a ball at (x, z) moving along (dx, dz) would meet within
   * effects.splatWallReach: { x, z, nx, nz, dist } at its face (the normal
   * pointing back out of it), or null. Full walls only.
   */
  const wallHit = (x, z, dx, dz) => {
    const len = Math.hypot(dx, dz);
    if (len < 0.3) return null;
    const ux = dx / len;
    const uz = dz / len;
    for (let d = 0.2; d <= CONFIG.effects.splatWallReach; d += 0.05) {
      const px = x + ux * d;
      const pz = z + uz * d;
      if (!overlapsSolid(level, px, pz, 0.01, true)) continue;
      // The face's normal: away from the solid around this point.
      let nx = 0;
      let nz = 0;
      for (let a = 0; a < 8; a++) {
        const cx = Math.cos((a * Math.PI) / 4);
        const cz = Math.sin((a * Math.PI) / 4);
        if (overlapsSolid(level, px + cx * 0.15, pz + cz * 0.15, 0.01, true)) {
          nx -= cx;
          nz -= cz;
        }
      }
      const nl = Math.hypot(nx, nz);
      if (nl < 1e-6) [nx, nz] = [-ux, -uz];
      else [nx, nz] = [nx / nl, nz / nl];
      return { x: px - ux * 0.05, z: pz - uz * 0.05, nx, nz, dist: d };
    }
    return null;
  };
  const enemyColor = (b) => (b.type && CONFIG.enemy.types[b.type]?.color) ?? CONFIG.colors.enemy;
  const iceView = createIceView(scene);
  let ice = createIce(); // Ice balls' puddles (src/ice.js)
  const looks = createLooks(); // where faces look (src/look.js)
  const hasFace = (b) => b === hero || (b.kind === 'enemy' && !isTool(b));
  const itemsView = createItemsView(scene);
  const heldGear = createHeldGear(scene); // your sword and shield, beside your ball (3D, like the pickups)
  const doorsView = createDoorsView(scene);
  const enemyViews = new Map(); // enemy ball -> view

  const state = {
    phase: 'aim',
    aiming: false,
    ouch: 0, // seconds left on the hero's "ouch" face
    pointerId: null,
    pointer: new THREE.Vector3(),
    shots: 0,
    clears: 0,
    lives: CONFIG.hero.lives,
    gold: 0, // coins you hold: earned, and spent at the peddler
    lvl: null, // this level's record for its bonuses (loadLevel)
    goldFraction: 0, // Bullionaire's leftover fraction of a gold, carried to the next pickup
    pendingPicks: [], // card picks waiting to open: seconds left for each (see updateCardPicks)
    afterPicks: [], // callouts held back until every queued pick has been dismissed (afterCardPicks)
    cards: [], // trait cards held (ids), at most CONFIG.cards.slots
    returnBoost: 0, // seconds left of the camera's fast return to you
    shotCoins: 0, // coins taken this shot: the streak count (and the tick's pitch)
    keys: [], // colours of the keys you hold; this level only
    kicked: new Map(), // bumper kicks given this move: ball -> (bumper -> count)
    panned: false, // you dragged the map to look around; the view holds until you shoot
    entry: null, // HP, gear and gold when this level was entered; game over restores them
    moves: [], // this enemy phase: { enemy, kind: 'lunge' } or { enemy, kind: 'patrol', vx, vz, target }
    timer: 0,
    waited: 0, // seconds the acting enemy has waited for the camera
  };

  let levelIndex = -1;
  let level = null;
  let world = null;
  let start = null;
  let levelView = null;
  const viewDir = new THREE.Vector3(); // scratch for the see-through walls
  const bufSize = new THREE.Vector2(); // scratch for the particle sizes

  const enemies = () => world.balls.filter((b) => b.kind === 'enemy');
  /** Tool balls (Bomb, Gold ball) share the enemies' list but have no will. */
  /**
   * How much wider the view must be for `points` (ground) to sit inside the
   * aim margins as the real camera shows them: 1 when they fit already.
   */
  const fitProbe = new THREE.Vector3();
  const fitBall = new THREE.Vector3();
  /**
   * The enemy turn's framing is worked out on the flat (orthographic) rig,
   * but you see a tilted perspective view, which can leave the near edge
   * (often you and whoever is attacking you) off screen. Measure the real
   * view: how far out the worst framed point sits (1 = right at the edge of
   * the room left by the HUD margins), and return the width that would just
   * fit it: the current width times that. Not a running multiplier: that
   * one kept growing while the view was still zooming out to meet it, and
   * overshot to four times too wide.
   */
  let fitOver = 0; // > 1 while some framed point is off the real screen
  let fitNeed = 0; // the width asked for, smoothed (see below)
  function enemyFit(points, dt) {
    const C = CONFIG.camera;
    // Not during a trip: measured on the view the trip is leaving, it asked
    // for far too wide a view at first, then backed off (an elastic overshoot).
    if (rig.tripProgress != null) {
      fitNeed = 0;
      return 0;
    }
    let over = 0;
    for (const p of points) {
      fitProbe.set(p.x, 0.25, p.z).project(viewCam.camera);
      if (fitProbe.z > 1) continue; // behind the camera: nothing a zoom would fix
      over = Math.max(over, Math.abs(fitProbe.x) / (1 - 2 * C.aimFitSide), fitProbe.y > 0 ? fitProbe.y / (1 - 2 * C.aimFitTop) : -fitProbe.y / (1 - 2 * C.aimFitBottom));
    }
    fitOver = over;
    // Smoothed, at a rate that doesn't depend on the frame rate: asked for
    // raw, each frame's width (measured on the last frame's view) fed the
    // next one's, and near the end of a trip (which follows its goal almost
    // directly) that loop swung between two framings every frame at 60 fps
    // (your "double vision": the map at two sizes).
    const raw = rig.viewWidth * over * 1.04;
    fitNeed = fitNeed ? fitNeed + (raw - fitNeed) * (1 - Math.exp(-CONFIG.camera.enemyFitRate * dt)) : raw;
    state.fitDebug = { over, raw, need: fitNeed, n: points.length }; // debugging
    return fitNeed;
  }

  function aimOverflow(points) {
    const C = CONFIG.camera;
    // The margins, in the camera's screen units (-1 to 1 each way).
    const left = -(1 - 2 * C.aimFitSide);
    const right = 1 - 2 * C.aimFitSide;
    const top = 1 - 2 * C.aimFitTop;
    const bottom = -(1 - 2 * C.aimFitBottom);
    // Zooming out shrinks distances from the ball on screen (the view stays
    // on it), so judge each point's distance from the ball against the room
    // the ball has on that side.
    fitBall.set(hero.x, 0.02, hero.z).project(viewCam.camera);
    const fit = (d, room) => (d <= 0 ? 1 : room > 0.05 ? d / room : 1);
    let k = 1;
    for (const p of points) {
      fitProbe.set(p.x, 0.02, p.z).project(viewCam.camera);
      if (fitProbe.z > 1) continue; // behind the camera
      const dx = fitProbe.x - fitBall.x;
      const dy = fitProbe.y - fitBall.y;
      k = Math.max(k, dx > 0 ? fit(dx, right - fitBall.x) : fit(-dx, fitBall.x - left));
      k = Math.max(k, dy > 0 ? fit(dy, top - fitBall.y) : fit(-dy, fitBall.y - bottom));
    }
    return Math.min(k, 1.5); // grows over a few frames rather than leaping
  }

  /** Is `enemy` sitting on a key? */
  const onKey = (enemy) => world.items.some((it) => it.kind === 'key' && Math.hypot(it.x - enemy.x, it.z - enemy.z) < enemy.radius + CONFIG.enemy.keyClearance);
  const isTool = (b) => b.type === 'bomb' || b.type === 'gold' || b.type === 'dummy';

  /** Draw an enemy (and its HP bar); it must already be in world.balls. */
  function addEnemyView(enemy) {
    if (enemy.type === 'eye') enemy.stare = hero; // its iris always on you
    const view = createEnemyView(enemy);
    scene.add(view.object);
    enemyViews.set(enemy, view);
    // A bomb can't be hurt (its fuse is its state); a Gold ball's bar counts its shots left.
    if (enemy.type === 'gold') overlay.addBar(enemy, 'gold');
    else if (enemy.type === 'dummy') overlay.addBar(enemy, 'dummy'); // a light grey bar
    else if (enemy.type !== 'bomb') overlay.addBar(enemy);
  }

  /** Coins knocked loose from a Gold ball by an impact at `speed`: 1 to 4. */
  function impactCoins(speed) {
    const L = CONFIG.loot;
    return Math.max(1, Math.min(L.impactCoinsMax, Math.ceil(speed / L.impactCoinsPerSpeed)));
  }

  /**
   * Gold balls struck: the first knock in each move (by anything) bursts
   * coins out of it by how hard it was hit; after that it just leaves its trail.
   */
  function strikeGold() {
    for (const ev of world.events) {
      if (ev.type !== 'ball' || ev.speed < CONFIG.enemy.hitMinSpeed) continue;
      for (const g of [ev.a, ev.b]) {
        if (g.type !== 'gold' || g.struck || g.hp <= 0) continue;
        g.struck = true;
        scatterCoins(g.x, g.z, impactCoins(ev.speed));
        sfx.play('coin', 0.5, { pitch: 1.2 });
      }
    }
  }

  /** Gold balls: drop a coin for every `coinEvery` tiles each one rolls. */
  function rollGold(dt) {
    const G = CONFIG.enemy.types.gold;
    for (const g of enemies()) {
      if (g.type !== 'gold') continue;
      const d = Math.hypot(g.vx, g.vz) * dt;
      if (d === 0) continue;
      g.rolled = true; // it moved this move: counts against its shots
      g.trip = (g.trip ?? 0) + d;
      while (g.trip >= G.coinEvery) {
        g.trip -= G.coinEvery;
        world.items.push({ kind: 'coin', value: CONFIG.loot.stripCoinValue, x: g.x, z: g.z });
        sfx.play('coin', 0.15, { pitch: 1.5 + Math.random() * 0.3, minInterval: 0.05 });
      }
    }
  }

  /** A move (your shot or the enemy move) came to rest: each Gold ball that rolled used a shot; after its last it shatters. */
  function endMoveForGold() {
    for (const g of enemies()) {
      if (g.type !== 'gold') continue;
      g.struck = false; // its next first knock bursts coins again
      if (!g.rolled) continue;
      g.rolled = false;
      g.hp -= 1;
      if (g.hp > 0) {
        g.radius = CONFIG.enemy.types.gold.radiusByShotsLeft[g.hp - 1]; // it wears down: large, medium, small
        continue;
      }
      world.balls = world.balls.filter((b) => b !== g);
      enemyViews.get(g)?.die();
      effects.goldDust(g.x, g.z); // gone in a puff of gold dust
      overlay.removeBar(g);
      sfx.play('break', 0.9, { pitch: 1.3 });
      world.items.push({ kind: 'coin', value: CONFIG.loot.stripCoinValue, x: g.x, z: g.z }); // one last coin where it popped
    }
  }

  /**
   * A lit bomb (the first hit lights it, whoever's: red and blinking) goes
   * off where it comes to rest: once it has stood still for restDelay, its
   * fuse shortened to show it's about to blow. Every physics step.
   */
  function tickBombs(step) {
    const B = CONFIG.enemy.types.bomb;
    for (const bomb of enemies()) {
      if (bomb.type !== 'bomb' || bomb.fuse == null || !world.balls.includes(bomb)) continue;
      if (bomb.vx !== 0 || bomb.vz !== 0) {
        bomb.restT = 0;
        continue;
      }
      bomb.fuse = 0; // burning down
      bomb.restT = (bomb.restT ?? 0) + step;
      if (bomb.restT >= B.restDelay) handleOutcomes(combat.bombBlast(world, bomb, hero));
    }
  }

  /**
   * The domino, at once: during an enemy move, a Jekyll woken in it (struck
   * by another enemy) doesn't wait: as soon as it has nearly stopped rolling
   * from the knock (and a short beat, jekyllWakeBeat), it lunges at the
   * nearest ball it can see, in this same move, and any it wakes do the same.
   */
  function triggerJekylls(step) {
    const J = CONFIG.enemy.types.jekyll;
    for (const e of enemies()) {
      if (e.type !== 'jekyll' || !e.enraged || e.hp <= 0 || !world.balls.includes(e)) continue;
      if (speedOf(e) > J.wakeSpeed) {
        e.wakeT = 0;
        continue;
      }
      e.wakeT = (e.wakeT ?? 0) + step;
      if (e.wakeT < J.wakeBeat) continue;
      e.wakeT = 0;
      e.enraged = false; // its one attack is now
      const target = jekyllTarget(e);
      if (!target || !lungeSafe(level, e, target)) continue;
      combat.addActor(e);
      state.moves.push({ enemy: e, from: { x: e.x, z: e.z }, kind: 'lunge', target });
      Object.assign(e, lungeVelocity(e, target));
      sfx.play('lunge', 0.8);
    }
  }

  /** A lit bomb still waiting to go off: the shot (or enemy move) isn't over until it has. */
  const bombsPending = () => enemies().some((e) => e.type === 'bomb' && e.fuse != null && world.balls.includes(e));

  function loadLevel(i) {
    state.afterPicks = [];
    levelIndex = (i + levels.length) % levels.length;
    const def = levels[levelIndex];
    hud.setMessage(def.message ?? null);
    hud.setLevelName(def.name);
    // Any death scene in progress ends with the old level (respawn heals you).
    hud.hideScreen();
    state.killCam = null;
    state.killCut = null;
    state.deathShown = false;
    daggers.length = 0; // any still in flight go with the old level
    deaths.length = 0;
    level = parseLevel(def.text, def.name);
    state.levelText = def.text; // (for a preview-mismatch report)
    if (levelView) {
      scene.remove(levelView);
      disposeTree(levelView); // (GPU memory: it leaked a level's worth every level)
    }
    levelView = buildLevelView(level);
    bloom.setOccluders(levelView); // (its walls block the glow behind them)
    // The level's theme (render/themes.js): what lies past it, and how bright it is.
    const theme = themeOf(level.theme);
    renderer.setClearColor(theme.background);
    lighting.setAmbient(theme.ambient, theme.ambientTint);
    lighting.setTorch(theme.torch);
    bloom.setStrength(theme.bloom ?? 1);
    container.querySelector('.vignette')?.style.setProperty('--vignette', theme.vignette);
    container.querySelector('.vignette')?.style.setProperty('--vignette-color', theme.vignetteColor ?? '12, 8, 6');
    container.querySelector('.vignette')?.style.setProperty('--vignette-from', theme.vignetteFrom ?? '55%');
    scene.add(levelView);
    world = createWorld(level);
    ice = createIce();
    iceView.clear();
    world.balls.push(hero);
    world.statics = createObjects(level);
    // Floor pickups: kill coins, barrel loot, the level's keys and its coin strips.
    // With Locksmith, doors open without keys, so the keys don't appear.
    world.items = has(state.cards, 'locksmith') ? [] : level.keys.map((k) => ({ kind: 'key', color: k.color, ...tileCenter(k) }));
    for (const c of level.coins) world.items.push({ kind: 'coin', value: CONFIG.loot.stripCoinValue, ...tileCenter(c) });
    for (const p of level.pickups ?? []) world.items.push({ kind: p.kind, ...tileCenter(p) }); // placed potions, swords and shields
    state.shotCoins = 0;
    state.keys = []; // unused keys don't carry over (and a game over takes them back)
    objectsView.build(world.statics, theme.props);
    effects.clear();
    doorsView.build(level);
    applyCards(); // hero-side card effects (Athletic)

    for (const view of enemyViews.values()) {
      scene.remove(view.object);
      view.dispose();
      disposeTree(view.object);
    }
    enemyViews.clear();
    overlay.clearEnemies(hero);
    level.enemies.forEach((e, n) => {
      const E = CONFIG.enemy;
      const testing = E.testLevels.includes(def.id);
      // On the test levels: the type under test, with every other one a test tool ball.
      let type = testing && E.testTool && n % 2 ? E.testTool : testing ? E.testType : (e.type ?? E.goblinsAs ?? null);
      if (type === 'random') {
        const types = Object.keys(E.types); // every built type, tool balls included
        type = types[Math.floor(Math.random() * types.length)];
      }
      const enemy = createEnemy({ ...tileCenter(e), level: e.level, id: `enemy${n}`, type });
      if (type === 'ghost') enemy.phased = Math.random() < 0.5; // ghosts don't blink in step: each starts solid or faded at random
      world.balls.push(enemy);
      addEnemyView(enemy);
    });

    level.golds.forEach((g, n) => {
      const gold = createEnemy({ ...tileCenter(g), level: 1, id: `gold${n}`, type: 'gold' });
      world.balls.push(gold);
      addEnemyView(gold);
    });

    // This level's record for its bonuses (a game over starts it again).
    state.lvl = {
      enemies: enemies().filter((e) => !isTool(e)).length,
      chests: world.statics.filter((s) => s.kind === 'chest').length,
      opened: 0,
      deaths: 0,
      seen: false,
      swept: false, // "All Enemies Vanquished" paid
      bonuses: [], // { name, gold }: every bonus earned here, for the Bonuses Earned screen
      kills: 0, // enemies killed so far (One-Hit Wonder needs none before its shot)
      streak: 0, // kills in a row in your shots (the kill streak), until the enemies get a move
      bestStreak: 0, // the level's best streak, paid at the exit
    };
    hud.streak(0); // no tally showing

    start = tileCenter(level.start);
    state.shotFrom = null; // where your latest shot on this level was taken from (a knockout puts you back there)
    rig.setBounds(0, level.width, -CONFIG.camera.viewBoundsNorth, level.height + CONFIG.camera.viewBoundsSouth); // (seen in perspective from the south: see viewBoundsSouth)
    state.entry = { hp: hero.hp, atk: hero.atk, shield: hero.shield, sword: hero.sword, gold: state.gold, cards: [...state.cards] };
    respawn();
    rig.snapTo(hero.x, hero.z);
    // Compile every shader the level needs now, not on first sight mid-shot
    // (a compile can stall a phone for a good fraction of a second).
    renderer.compile(scene, viewCam.camera);
    perf.settle = 1; // let the first second after a load pass before judging the frame rate
  }

  /** Put the hero back at the start. The board is left exactly as it is. */
  function respawn({ heal = false, from = start } = {}) {
    viewCam.reset();
    // At `from` (the level's start, unless a knockout puts you back where you
    // last shot from), or the nearest free spot if something has come to rest there.
    const spot = freeSpawn(world, from, CONFIG.ball.diameter / 2, hero);
    hero.x = spot.x;
    hero.z = spot.z;
    hero.vx = hero.vz = 0;
    // Never come back at 0 HP: an enemy can't hurt a ball with none left, so
    // you'd be stuck unkillable (skipping a level mid-death used to do it).
    if (heal || hero.hp <= 0) hero.hp = hero.maxHp;
    hero.inert = false;
    hero.phased = false; // back in play (it's left phased by the exit)
    hero.fallen = false;
    hero.fallTo = null;
    state.fellIn = false;
    hero.wobble = 0;
    hero.bledAt = null;
    heroView.setSkull(false);
    hero.radius = CONFIG.ball.diameter / 2;
    applyCards(); // its friction (Rollerskates)
    state.ouch = 0;
    heroView.snap();
    state.phase = 'aim';
    state.aiming = false;
    state.moves = [];
    aimView.hide();
  }

  // --- Input -----------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  // Grab test uses the ball's centre height so pressing on the visible ball works.
  const canvas = renderer.domElement;
  const tmp = new THREE.Vector3();

  // The camera zooms out with shot power while you aim. Drags are measured
  // against a frozen copy of the view from when you pressed (in effect, in
  // screen pixels), so the zoom never feeds back into the shot's power.
  let aimCamera = null;
  const aimPx = { x: 0, y: 0, pressX: 0, pressY: 0, unitsPerPx: 0, ringPx: 0 }; // the drag on screen, for shot power
  const press = new THREE.Vector3(); // where the drag started, on the ground

  function pointerOn(plane, e, out, camera = viewCam.camera) {
    const rect = canvas.getBoundingClientRect();
    return pointAt(plane, e.clientX - rect.left, e.clientY - rect.top, out, camera);
  }
  /** The point on `plane` under canvas pixel (x, y), which may lie off the canvas. */
  function pointAt(plane, x, y, out, camera = viewCam.camera) {
    const rect = canvas.getBoundingClientRect();
    ndc.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(plane, out);
  }

  // While you aim the pointer is locked (where the browser allows it): the
  // cursor hides and the drag runs on raw mouse movement, so a press near
  // the screen's edge can still be pulled back to full power. Without the
  // lock, the drag follows the cursor as before. Losing the lock mid-drag
  // (Esc, which the browser takes for itself) cancels the aim.
  let aimLocked = false;
  document.addEventListener('pointerlockchange', () => {
    aimLocked = document.pointerLockElement === canvas;
    if (!aimLocked && state.aiming) cancelAim();
  });
  function lockPointer() {
    try {
      const p = canvas.requestPointerLock?.();
      p?.catch?.(() => {}); // not allowed here (some embeds): aim without it
    } catch {
      // not allowed here: aim without it
    }
  }
  function unlockPointer() {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }

  // On your turn (design doc: Aiming rework), a left-button drag from
  // anywhere aims: the shot goes opposite the drag. A right-button drag pans
  // the map, so you can look around (keys, doors, the exit); the view then
  // holds still until you shoot or click the ball's edge marker. Esc cancels
  // an aim.
  const pan = { pointerId: null, grab: new THREE.Vector3(), moved: false };
  function stopPanning() {
    if (!state.panned) return;
    state.panned = false;
    state.returnBoost = CONFIG.camera.returnBoostSeconds; // back to you briskly
    rig.startTrip(CONFIG.camera.returnTripSeconds);
  }
  overlay.setHeroMarker(hero, stopPanning);

  canvas.addEventListener('pointerdown', (e) => {
    sfx.unlock();
    // Take the keyboard with the press (inside a page that embeds the game,
    // Esc could otherwise go to the page around it, and cancel only once the
    // browser let go of the pointer, on release).
    window.focus();
    if (state.phase !== 'aim' || state.aiming || pan.pointerId !== null || (e.button !== 0 && e.button !== 2)) return;
    if (e.button === 2) {
      if (!pointerOn(groundPlane, e, pan.grab)) return;
      pan.pointerId = e.pointerId;
      pan.moved = false;
      pan.startX = e.clientX;
      pan.startY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    state.aiming = true;
    state.shownShot = null; // nothing shown yet for this drag
    aimHistory.length = 0; // (and no frames of it yet, for the lift-off guard)
    state.pointerId = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    aimCamera = viewCam.camera.clone();
    aimCamera.updateMatrixWorld();
    rig.beginAim(hero);
    pointerOn(groundPlane, e, state.pointer, aimCamera);
    press.copy(state.pointer);
    // Power is measured on screen (see aimShot): from where you pressed, and
    // at a fixed number of tiles per pixel.
    const rect = canvas.getBoundingClientRect();
    aimPx.pressX = e.clientX - rect.left;
    aimPx.pressY = e.clientY - rect.top;
    aimPx.lastX = e.clientX;
    aimPx.lastY = e.clientY;
    // The cancel zone is the turn ring round your ball: its radius on screen now.
    const c = tmp.set(hero.x, 0, hero.z).project(aimCamera).clone();
    const edge = tmp.set(hero.x + CONFIG.aim.cancelRadius, 0, hero.z).project(aimCamera);
    aimPx.ringPx = Math.max(8, (Math.abs(edge.x - c.x) / 2) * rect.width);
    if (e.pointerType === "mouse") lockPointer(); // (a mouse only: a finger has nothing to lock, and touch reports no reliable movement while locked)
    // Measured at the resting scale (a view restFill of a ball wide), not
    // the zoom you press at, so a drag's power feels the same at any zoom.
    aimPx.unitsPerPx = restWidth() / rect.width;
    aimPx.x = e.clientX - rect.left;
    aimPx.y = e.clientY - rect.top;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === pan.pointerId) {
      if (!pan.moved && Math.hypot(e.clientX - pan.startX, e.clientY - pan.startY) < CONFIG.camera.panStartPx) return;
      pan.moved = true;
      state.panned = true;
      // Keep the ground point you grabbed under your finger.
      if (pointerOn(groundPlane, e, tmp)) rig.panBy(pan.grab.x - tmp.x, pan.grab.z - tmp.z);
      return;
    }
    if (!state.aiming) {
      // Over something you could inspect (on your turn): a pointing hand.
      const rect = canvas.getBoundingClientRect();
      const over = state.phase === 'aim' && !hud.paused && pickAt(e.clientX - rect.left, e.clientY - rect.top);
      canvas.style.cursor = over ? 'pointer' : '';
      return;
    }
    if (e.pointerId !== state.pointerId && !aimLocked) return;
    // The drag is the sum of the pointer's movements (raw while locked, so
    // the cursor stays put); with Shift held, at fineAim of the speed, for
    // aim finer than a pixel.
    const dx = aimLocked ? e.movementX : e.clientX - aimPx.lastX;
    const dy = aimLocked ? e.movementY : e.clientY - aimPx.lastY;
    aimPx.lastX = e.clientX;
    aimPx.lastY = e.clientY;
    const k = e.shiftKey ? CONFIG.aim.fineAim : 1;
    aimPx.x += dx * k;
    aimPx.y += dy * k;
    pointAt(groundPlane, aimPx.x, aimPx.y, state.pointer, aimCamera);
  });

  /**
   * Edge push (your mobile playtest): a finger can't drag past the edge of
   * the screen, so with your ball near a side there was no room to pull back
   * for power. While you hold the drag in the strip along an edge it's heading
   * toward, it keeps lengthening, in the same direction, the deeper into the
   * strip the faster, up to full power. (Not with the pointer locked: a locked
   * mouse never runs out of room.)
   */
  function edgePush(dt) {
    if (aimLocked || dt <= 0) return;
    const A = CONFIG.aim;
    const rect = canvas.getBoundingClientRect();
    const fx = aimPx.lastX - rect.left;
    const fy = aimPx.lastY - rect.top;
    const zone = Math.max(A.edgePushMinPx, Math.min(rect.width, rect.height) * A.edgePushZone);
    const dx = aimPx.x - aimPx.pressX;
    const dy = aimPx.y - aimPx.pressY;
    const len = Math.hypot(dx, dy);
    if (len < aimPx.ringPx * 0.5) return; // (a drag with no direction yet)
    const ux = dx / len;
    const uy = dy / len;
    // How deep into the strip of an edge the drag is heading toward (0..1).
    const depth = Math.max(
      ux < -0.2 ? (zone - fx) / zone : 0,
      ux > 0.2 ? (fx - (rect.width - zone)) / zone : 0,
      uy < -0.2 ? (zone - fy) / zone : 0,
      uy > 0.2 ? (fy - (rect.height - zone)) / zone : 0,
    );
    if (depth <= 0) return;
    const fullPx = aimPx.ringPx + (A.fullPowerDrag - A.cancelRadius) / aimPx.unitsPerPx;
    if (len >= fullPx) return;
    const step = Math.min(fullPx - len, Math.min(1, depth) * A.edgePushRate * rect.width * dt);
    aimPx.x += ux * step;
    aimPx.y += uy * step;
    pointAt(groundPlane, aimPx.x, aimPx.y, state.pointer, aimCamera);
  }

  // --- Catching the aim preview out (your reports of it lying) -------------
  // At each shot, everything the shot depends on is snapshotted; when the
  // shot comes to rest its real path (where it touched things, and where it
  // stopped) is checked against the preview's. If they part by more than
  // aim.mismatchTolerance, the report is kept (window.game.lastShotReport)
  // and a small button offers to copy it, to paste to Claude, who can replay
  // the exact situation.
  function shotReport(shot, preview) {
    const n = (v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v);
    const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] != null).map((k) => [k, n(o[k])]));
    const ballKeys = ['id', 'kind', 'type', 'x', 'z', 'vx', 'vz', 'radius', 'hp', 'maxHp', 'level', 'stage', 'fuse', 'phased', 'friction', 'mass', 'lastHit', 'boostKey', 'boostRested', 'movingFor', 'enraged', 'poisoned'];
    return {
      v: 1,
      level: level.name,
      text: state.levelText,
      doors: (level.doors ?? []).map((d) => pick(d, ['col', 'row', 'color', 'open'])),
      time: n(world.time),
      move: state.move ?? 0,
      cards: [...state.cards],
      keys: [...(state.keys ?? [])],
      hero: pick(hero, ['x', 'z', 'radius', 'friction', 'atk', 'hp', 'maxHp', 'shield', 'sword', 'blastproof', 'potionScale', 'mass', 'boostKey', 'movingFor']),
      shot: { dirX: n(shot.dirX), dirZ: n(shot.dirZ), speed: n(shot.speed) },
      balls: world.balls.filter((b) => b !== hero).map((b) => pick(b, ballKeys)),
      statics: world.statics.map((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== 'object' || v === null).map(([k, v]) => [k, n(v)]))),
      items: world.items.map((it) => pick(it, ['kind', 'color', 'x', 'z', 'value', 'fly', 'hot'])),
      ice: [...ice.entries()].map(([k, p]) => [k, pick(p, ['kind', 'move', 'laid'])]),
      preview: preview ? { end: preview.end.kind, points: preview.points.map((p) => [n(p.x), n(p.z)]) } : null,
    };
  }
  function checkShotPath() {
    const r = state.shotCheck;
    state.shotCheck = null;
    if (!r || !state.contacts) return;
    const real = [...state.contacts.map((c) => [c.x, c.z]), [hero.x, hero.z]];
    r.real = real.map(([x, z]) => [Math.round(x * 1e5) / 1e5, Math.round(z * 1e5) / 1e5]); // (the bug report has it too)
    if (!r.preview || r.preview.end === 'exit') return;
    const pts = r.preview.points;
    const tol = CONFIG.aim.mismatchTolerance;
    let off = null;
    const m = Math.min(pts.length, real.length);
    for (let k = 1; k < m && !off; k++) if (Math.hypot(pts[k][0] - real[k][0], pts[k][1] - real[k][1]) > tol) off = k;
    // (The preview shows the whole path when it ends in a stop, and only as far
    // as a second bounce or a ball otherwise: the real path must be at least as long.)
    if (!off && (r.preview.end === 'stop' ? real.length !== pts.length : real.length < pts.length)) off = m;
    if (!off) return;
    r.real = real.map(([x, z]) => [Math.round(x * 1e5) / 1e5, Math.round(z * 1e5) / 1e5]);
    r.offAt = off;
    api.lastShotReport = r;
    state.lastMismatch = r; // (a bug report sent later carries it, even after more shots)
    console.warn('Dungeonball: the shot left its preview at point', off, r);
    offerReport(JSON.stringify(r));
  }
  // --- Bug reports (your request): a button at the bottom left, always there.
  // It opens a panel with an optional message and pictures; Send posts the report (the
  // message, everything as it was just before your last shot, its preview and
  // real path, and the board now) to CONFIG.bugReport.endpoint, or, where that
  // fails, copies it to the clipboard to paste to Claude.
  function setupBugReport() {
    const btn = document.createElement('button');
    btn.className = 'bug-btn';
    btn.textContent = 'Bug';
    btn.title = 'Report a bug';
    const panel = document.createElement('div');
    panel.className = 'bug-panel';
    panel.hidden = true;
    panel.innerHTML = '<p>What went wrong? (optional)</p><textarea maxlength="2000" placeholder="e.g. the preview said I\'d hit the goblin, but I stopped short"></textarea><div class="bug-pics"></div><div class="bug-row"><label class="bug-add">Add picture<input type="file" accept="image/*" multiple></label><button class="bug-cancel">Cancel</button><button class="bug-send primary">Send</button></div><p class="bug-status"></p>';
    const text = panel.querySelector('textarea');
    const status = panel.querySelector('.bug-status');
    const send = panel.querySelector('.bug-send');
    // Pictures: picked, shrunk and shown small, a tap on one takes it off again.
    const pics = []; // JPEG data URLs
    const strip = panel.querySelector('.bug-pics');
    const add = panel.querySelector('.bug-add');
    const picker = add.querySelector('input');
    const maxPics = CONFIG.bugReport.picture.max;
    const showPics = () => {
      strip.replaceChildren(
        ...pics.map((src, i) => {
          const b = document.createElement('button');
          b.className = 'bug-pic';
          b.title = 'Remove this picture';
          b.setAttribute('aria-label', `Remove picture ${i + 1}`);
          b.style.backgroundImage = `url("${src}")`;
          b.onclick = () => {
            if (send.disabled) return; // (on its way)
            pics.splice(i, 1);
            status.textContent = '';
            showPics();
          };
          return b;
        }),
      );
      add.hidden = pics.length >= maxPics;
    };
    picker.onchange = async () => {
      const files = [...picker.files];
      picker.value = ''; // (so the same picture can be picked again)
      if (!files.length) return;
      send.disabled = picker.disabled = true;
      status.textContent = 'Adding…';
      let failed = 0;
      const room = maxPics - pics.length;
      for (const file of files.slice(0, room)) {
        try {
          pics.push(await shrinkPicture(file));
        } catch {
          failed++;
        }
      }
      status.textContent = failed ? "Couldn't read that picture." : files.length > room ? `Up to ${maxPics} pictures.` : '';
      send.disabled = picker.disabled = false;
      showPics();
    };
    const stop = (e) => e.stopPropagation(); // (taps here aren't aims)
    for (const el of [btn, panel]) for (const ev of ['pointerdown', 'pointerup', 'click']) el.addEventListener(ev, stop);
    btn.onclick = () => {
      panel.hidden = !panel.hidden;
      if (!picker.disabled) {
        status.textContent = '';
        send.disabled = false;
      }
      if (!panel.hidden) text.focus();
    };
    panel.querySelector('.bug-cancel').onclick = () => (panel.hidden = true);
    send.onclick = async () => {
      send.disabled = picker.disabled = true;
      const report = bugReport(text.value.trim());
      const json = JSON.stringify(report);
      status.textContent = 'Sending…';
      try {
        const res = await fetch(CONFIG.bugReport.endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...report, pictures: pics, aimPicture: state.lastShot && aimShotCanvas.width ? aimShotCanvas.toDataURL('image/jpeg', CONFIG.bugReport.picture.quality) : null }) });
        if (!res.ok) throw new Error(`${res.status}`);
        const out = await res.json().catch(() => ({}));
        const lost = pics.length - (out.pictures ?? 0);
        status.textContent = lost > 0 ? "Sent, but the pictures didn't make it. Thank you." : 'Sent, thank you.';
        text.value = '';
        pics.length = 0;
        showPics();
        setTimeout(() => (panel.hidden = true), lost > 0 ? 4000 : 1800);
      } catch {
        // Nowhere to send it from here: copy it instead (without the pictures: far too long to paste).
        const but = pics.length ? ' Send the pictures along with it.' : '';
        try {
          await navigator.clipboard.writeText(json);
          status.textContent = "Couldn't send it from here, so it's copied: paste it to Claude." + but;
        } catch {
          const t = document.createElement('textarea');
          t.className = 'shot-report-text';
          t.value = json;
          document.body.appendChild(t);
          t.select();
          status.textContent = "Couldn't send or copy it: select the text and copy it." + but;
        }
        send.disabled = false;
      }
      picker.disabled = false;
    };
    container.append(btn, panel);
  }
  function bugReport(message) {
    const n = (v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v);
    return {
      kind: 'dungeonball-bug-report',
      message,
      build: typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev',
      at: new Date().toISOString(),
      page: location.href.split('#')[0].slice(0, 200),
      agent: navigator.userAgent,
      screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
      level: level.name,
      phase: state.phase,
      shots: state.shots,
      gold: state.gold,
      cards: [...state.cards],
      // Everything as it was just before your last shot (so it can be replayed), its preview and its real path.
      lastShot: state.lastShot ?? null,
      // The last shot the game caught leaving its preview, if any (it may not be the last shot).
      mismatch: state.lastMismatch && state.lastMismatch !== state.lastShot ? state.lastMismatch : null,
      // And the board now.
      now: {
        hero: { x: n(hero.x), z: n(hero.z), hp: hero.hp, vx: n(hero.vx), vz: n(hero.vz) },
        balls: world.balls.filter((b) => b !== hero).map((b) => ({ id: b.id, type: b.type ?? null, x: n(b.x), z: n(b.z), vx: n(b.vx), vz: n(b.vz), hp: b.hp })),
      },
      stalls: state.stalls ?? [],
    };
  }

  let reportBox = null;
  function offerReport(json) {
    reportBox?.remove();
    const box = document.createElement('button');
    box.className = 'shot-report';
    box.textContent = 'The aim preview was off. Tap to copy a report for Claude';
    box.onclick = async () => {
      try {
        await navigator.clipboard.writeText(json);
        box.textContent = 'Copied: paste it to Claude';
      } catch {
        // No clipboard here: show it to select by hand.
        const t = document.createElement('textarea');
        t.className = 'shot-report-text';
        t.value = json;
        document.body.appendChild(t);
        t.select();
        box.textContent = 'Select all and copy the text below';
      }
      setTimeout(() => box.remove(), 4000);
    };
    container.appendChild(box);
    reportBox = box;
    setTimeout(() => box.isConnected && box.remove(), 30000);
  }

  /** The shot the current drag sets up: aimed on the ground, powered by the drag's length on screen. */
  /** The old resting view's width (your ball filling restFill of it): the scale drag power is measured at. */
  const restWidth = () => CONFIG.ball.diameter / CONFIG.camera.restFill;

  function aimShot() {
    const px = Math.hypot(aimPx.x - aimPx.pressX, aimPx.y - aimPx.pressY);
    // Inside the ring's size on screen it's a cancel; past it, power builds
    // from the cancel radius as it always has.
    const A = CONFIG.aim;
    const drag = px < aimPx.ringPx ? (A.cancelRadius * px) / aimPx.ringPx : A.cancelRadius + (px - aimPx.ringPx) * aimPx.unitsPerPx;
    // The drag, moved to start at the hero: the shot goes the opposite way.
    return shotFromDrag(hero, { x: hero.x + state.pointer.x - press.x, z: hero.z + state.pointer.z - press.z }, drag);
  }

  // --- Inspecting (design doc: Inspecting things) ---------------------------
  /**
   * What's under canvas point (px, py): the nearest enemy, barrel, chest or
   * pickup whose drawn shape covers it (each projected through the camera
   * at its middle height), or null. Your own ball isn't inspectable.
   */
  const pickPos = new THREE.Vector3();
  function pickAt(px, py) {
    const rect = canvas.getBoundingClientRect();
    const cam = viewCam.camera;
    const toPx = (x, y, z) => {
      pickPos.set(x, y, z).project(cam);
      return { x: ((pickPos.x + 1) / 2) * rect.width, y: ((1 - pickPos.y) / 2) * rect.height, behind: pickPos.z > 1 };
    };
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    let best = null;
    const consider = (thing, x, y, z, r) => {
      const c = toPx(x, y, z);
      if (c.behind) return;
      const e = toPx(x + right.x * r, y + right.y * r, z + right.z * r);
      const rPx = Math.hypot(e.x - c.x, e.y - c.y) * 1.15 + 4;
      const d = Math.hypot(px - c.x, py - c.y);
      if (d <= rPx && (!best || d / rPx < best.score)) best = { thing, score: d / rPx };
    };
    for (const b of world.balls) if (b.kind === 'enemy' && b.hp > 0 && !b.fallen) consider({ kind: 'enemy', ball: b }, b.x, b.radius, b.z, b.radius);
    for (const s of world.statics) {
      if (s.kind === 'chest') consider({ kind: 'chest', obj: s }, s.x, 0.2, s.z, Math.max(s.halfX, s.halfZ));
      else consider({ kind: s.kind, obj: s }, s.x, 0.33, s.z, s.radius);
    }
    for (const it of world.items) if (!it.fly) consider({ kind: 'item', item: it }, it.x, 0.2, it.z, 0.22);
    return best?.thing ?? null;
  }

  /** The inspector's entry for a picked thing: its name and text (CONFIG.codex) and how to build its close-up. */
  function inspectEntry(thing) {
    const X = CONFIG.codex;
    if (thing.kind === 'enemy') {
      const e = thing.ball;
      const key = e.type ?? 'goblin';
      const info = X[key] ?? { name: key, text: '' };
      return {
        name: e.type === 'golem' || e.type === 'lavaGolem' || isTool(e) ? info.name : `${info.name} (level ${e.level})`,
        text: info.text,
        build() {
          // A stand-in of it, full of health, standing still, with its own looks.
          const ball = createEnemy({ x: 0, z: 0, level: e.level, id: `inspect-${e.id}`, type: e.type ?? null, stage: e.stage ?? 0 });
          const view = createEnemyView(ball);
          const looks = createLooks();
          const tool = isTool(e);
          return {
            object: view.object,
            update(dt) {
              if (!tool) looks.update(ball, dt, null, false);
              view.update(dt);
            },
            aware: tool
              ? null
              : (on) => {
                  // A Jekyll stays asleep through it all (only a hit wakes it): it just stirs.
                  if (ball.type === 'jekyll') {
                    if (on) view.hop();
                    return;
                  }
                  view.setAngry(on);
                  if (on) view.hop();
                },
          };
        },
      };
    }
    if (thing.kind === 'item') {
      const it = thing.item;
      const info = X[it.kind] ?? { name: it.kind, text: '' };
      const name = it.kind === 'key' ? `${it.color[0].toUpperCase()}${it.color.slice(1)} Key` : info.name;
      return {
        name,
        text: info.text,
        build() {
          // As on the floor, but without its see-through-walls copy (it drew
          // the whole thing half-see-through here) or its floor shadow (it
          // flickered against the plinth's top).
          const object = itemMesh({ kind: it.kind, color: it.color });
          const drop = [];
          object.traverse((o) => (o.userData.xray || o === object.userData.shadow) && drop.push(o));
          for (const o of drop) o.parent.remove(o);
          return { object };
        },
      };
    }
    const info = X[thing.kind] ?? { name: thing.kind, text: '' };
    return {
      name: info.name,
      text: info.text,
      build: () => ({ object: propMesh(thing.kind, themeOf(level.theme).props).group }),
    };
  }

  /** Drop the aim in progress without firing (Esc). */
  function cancelAim() {
    if (!state.aiming) return;
    state.aiming = false;
    aimView.hide();
    unlockPointer();
    if (canvas.hasPointerCapture?.(state.pointerId)) canvas.releasePointerCapture(state.pointerId);
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // the right button pans

  // The last moments of each drag, a frame at a time, for the lift-off
  // guard: { t, x, y, shot, preview }.
  const aimHistory = [];
  /**
   * What a finger's release should fire. Lifting a finger rolls its contact
   * point a few pixels in the last frame or two, which nudges the angle and
   * power after the player has already settled on the preview (the bug
   * reports' shots matched their final preview exactly, yet not the one the
   * player had been looking at). So when the pointer moved only a little in
   * the last liftGuardMs, fire what showed liftGuardMs ago. A deliberate
   * flick moves further than that and fires as it stands (aim.js heldShot).
   */
  function liftGuard(e, now) {
    if (e.pointerType === 'mouse') return null;
    return heldShot(aimHistory, now, CONFIG.aim);
  }

  // The last aiming frame, for a bug report (your request): drawn once more as
  // the shot is let go (a WebGL canvas keeps nothing to copy later) and kept
  // small, with a ring where the finger or pointer was. Only a report turns
  // it into a file.
  const aimShotCanvas = document.createElement('canvas');
  function keepAimFrame() {
    try {
      bloom.render(viewCam.camera);
      const src = renderer.domElement;
      const { w, h } = fitWithin(src.width, src.height, CONFIG.bugReport.aimPictureSide);
      if (aimShotCanvas.width !== w || aimShotCanvas.height !== h) {
        aimShotCanvas.width = w;
        aimShotCanvas.height = h;
      }
      const c = aimShotCanvas.getContext('2d');
      c.drawImage(src, 0, 0, w, h);
      if (aimLocked) return;
      const rect = canvas.getBoundingClientRect();
      const k = w / rect.width;
      for (const [style, width] of [['#000', 5], ['#4fd8ff', 2.5]]) {
        c.strokeStyle = style;
        c.lineWidth = width * k;
        c.beginPath();
        c.arc((aimPx.lastX - rect.left) * k, (aimPx.lastY - rect.top) * k, 14 * k, 0, Math.PI * 2);
        c.stroke();
      }
    } catch (err) {
      console.warn('no picture of the last aiming frame', err); // (never in the way of the shot)
    }
  }

  function endAim(e, fire) {
    if (e.pointerId === pan.pointerId) {
      pan.pointerId = null;
      return;
    }
    if (!state.aiming || (e.pointerId !== state.pointerId && !aimLocked)) return;
    state.aiming = false;
    const now = performance.now(); // (read before the picture below, which takes a moment: the lift-off guard goes by it)
    if (fire && state.phase === 'aim' && state.shownShot && !state.shownShot.cancel) keepAimFrame();
    aimView.hide();
    unlockPointer();
    if (!fire || state.phase !== 'aim') return;
    // A click (a press that hardly moved) on something: inspect it instead.
    if (Math.hypot(aimPx.x - aimPx.pressX, aimPx.y - aimPx.pressY) < CONFIG.inspect.clickPx) {
      const thing = pickAt(aimPx.pressX, aimPx.pressY);
      if (thing) inspector.open(inspectEntry(thing));
      return;
    }
    // Fire exactly the shot the preview last showed. Re-reading the release
    // point instead lets a finger's lift-off jitter nudge the angle, which a
    // long bank shot turns into a visible miss.
    let shot = state.shownShot;
    let shownPreview = state.shownPreview;
    const held = shot && liftGuard(e, now);
    if (held) {
      shot = held.shot;
      shownPreview = held.preview;
    }
    if (!shot) {
      if (!aimLocked) {
        const rect = canvas.getBoundingClientRect();
        aimPx.x = e.clientX - rect.left;
        aimPx.y = e.clientY - rect.top;
      }
      pointAt(groundPlane, aimPx.x, aimPx.y, state.pointer, aimCamera);
      shot = aimShot();
    }
    if (shot.cancel || shot.speed <= CONFIG.physics.stopThreshold) return;
    state.shotFrom = { x: hero.x, z: hero.z }; // a knockout before your next shot puts you back here
    state.shotCheck = shotReport(shot, shownPreview); // to catch the preview being wrong
    if (held) state.shotCheck.liftGuard = { ms: held.ms, px: held.px }; // (the report says the guard stepped in)
    state.shotCheck.aim = aimTrail(aimHistory, { now, x: e.clientX, y: e.clientY }, CONFIG.aim); // (and what the drag's last second looked like)
    state.lastShot = state.shotCheck; // (and for a bug report: everything as it was before your last shot)
    hero.vx = shot.dirX * shot.speed;
    hero.vz = shot.dirZ * shot.speed;
    state.phase = 'shot';
    announced.clear(); // each artifact can be named again this shot
    if (card('athletic')) artifactActs('athletic', false); // Skates of Rollering: always on, so a card pop only
    fitNeed = 0; // the real-view fit (used once you stop and others roll on) starts afresh
    state.shots++;
    state.contacts = [{ x: hero.x, z: hero.z }]; // debugging: where the real shot touched things
    nextMove();
    combat.beginShot();
    // This shot's record, for its trick shots (and One-Hit Wonder).
    state.shotRec = { paid: new Set(), tricks: [], picked: new Set(), kills: 0, chests: 0, door: false, hitAt: new Map(), bounced: new Set(), comboKnocked: new Set(), cleanStart: state.lvl?.kills === 0 };
    // Shaman's Mask: each shot you take heals you.
    if (card('shamanMask') && hero.hp > 0 && hero.hp < hero.maxHp) {
      const heal = Math.min(CONFIG.cards.shamanHeal, hero.maxHp - hero.hp);
      hero.hp += heal;
      overlay.float(`+${heal} HP`, hero.x, hero.z, hero.radius * 2 + 0.2, 'heal', heroFollow());
    }
    // A new shot: the coin streak and the coin tick's pitch start over.
    state.shotCoins = 0;
    sfx.play('launch', 0.4 + 0.6 * shot.fill, { pitch: 0.9 + 0.2 * shot.fill });
    // A grunt with a strong shot only: on a gentle tap it would feel out of place.
    const A = CONFIG.audio;
    if (shot.fill >= A.attackMinPower) sfx.play('attack', 0.6 + 0.4 * (shot.fill - A.attackMinPower) / (1 - A.attackMinPower));
  }
  canvas.addEventListener('pointerup', (e) => endAim(e, true));
  canvas.addEventListener('pointercancel', (e) => endAim(e, false));

  // --- Turns -----------------------------------------------------------------
  // The enemy phase is simultaneous. Once your shot is at rest, every enemy
  // decides at once from the board as your shot left it: any that can see you
  // will lunge, a random half of the rest patrol, and the others stay put.
  // After a short telegraph (red rings, "!"), they all launch together, and
  // it's your turn again once everything is at rest.
  /**
   * `jekyllsOnly`: only the enraged Jekylls take their attack; no other
   * enemy moves. Used when your shot's kill earned another shot but a Jekyll
   * is enraged (`bonus`: then your bonus turn starts, "Shoot Again!"), and
   * for the domino: a Jekyll woken during a move strikes straight after it,
   * in a move of its own, and so on down the chain (`chained`), before your
   * turn comes round.
   */
  function startEnemyPhase({ jekyllsOnly = false, bonus = false, chained = false } = {}) {
    announced.clear();
    state.bonusAfter = bonus;
    const patrollers = pickPatrollers(enemies().filter((e) => !isTool(e) && e.type !== 'jekyll'));
    let toHero = null; // walking distances to you, for enemies working round a half-wall (worked out once, if any need it)
    const moves = [];
    // Spots taken: patrol targets already claimed, and every key, so no enemy
    // ever chooses to stop on one (hiding it, and in your way).
    const claimed = world.items.filter((it) => it.kind === 'key').map((k) => ({ x: k.x, z: k.z, radius: CONFIG.enemy.keyClearance })); // patrol destinations already taken this round
    for (const enemy of enemies()) {
      if (isTool(enemy)) continue; // a tool ball only moves when something knocks it
      const from = { x: enemy.x, z: enemy.z }; // where it stands as the phase starts (camera framing)
      if (enemy.type === 'jekyll') {
        // Passive unless provoked; then it goes for the nearest ball it can see, friend or foe.
        if (!enemy.enraged) continue;
        const target = jekyllTarget(enemy);
        enemy.enraged = false; // its one attack (or chance to) is now; it calms down after
        if (target && lungeSafe(level, enemy, target)) moves.push({ enemy, from, kind: 'lunge', target }); // (not into the drink)
        continue;
      }
      if (jekyllsOnly) continue;
      // The All-Seeing Eye always knows where you are: every enemy move it
      // comes for you, straight at you when it can see you plainly (and it's
      // safe), otherwise working its way round toward you, through the level.
      if (enemy.type === 'eye') {
        if (canSee(level, enemy, hero, world.balls, world.statics) && lungeClear(level, enemy, hero) && lungeSafe(level, enemy, hero)) moves.push({ enemy, from, kind: 'lunge' });
        else {
          toHero ??= walkDistances(level, hero.x, hero.z);
          const move = seekerMove(level, enemy, [...world.balls, ...claimed], toHero, Math.random, world.statics, undefined, hero);
          if (!move) continue;
          moves.push({ enemy, from, kind: 'patrol', hunting: true, ...move });
          claimed.push({ x: move.target.x, z: move.target.z, radius: enemy.radius });
        }
        continue;
      }
      // A faded Ghost doesn't know it's harmless: it lunges like any enemy (and passes straight through).
      if (canSee(level, enemy, hero, world.balls, world.statics)) {
        if (lungeClear(level, enemy, hero) && lungeSafe(level, enemy, hero)) moves.push({ enemy, from, kind: 'lunge' });
        else {
          // It sees you over a half-wall but can't roll through it, or across
          // lava or a pit it would fall in: it works its way round toward you instead.
          toHero ??= walkDistances(level, hero.x, hero.z);
          const move = seekerMove(level, enemy, [...world.balls, ...claimed], toHero, Math.random, world.statics, undefined, hero);
          if (!move) continue;
          moves.push({ enemy, from, kind: 'patrol', hunting: true, ...move });
          claimed.push({ x: move.target.x, z: move.target.z, radius: enemy.radius });
        }
      } else if (Math.hypot(enemy.x - hero.x, enemy.z - hero.z) > CONFIG.camera.enemyMoveRange) {
        continue; // too far off to bother: it stays put (and the camera needn't go there)
      } else if (patrollers.has(enemy) || onKey(enemy)) {
        // (One knocked onto a key always moves off it.)
        const move = patrolMove(level, enemy, [...world.balls, ...claimed], Math.random, world.statics);
        if (!move) continue; // boxed in: it stays put
        moves.push({ enemy, from, kind: 'patrol', ...move });
        claimed.push({ x: move.target.x, z: move.target.z, radius: enemy.radius });
      }
    }
    state.moves = moves;
    if (moves.length) rig.startTrip(CONFIG.camera.enemyTripSeconds); // one eased trip out to frame them
    fitNeed = 0; // the real-view fit starts afresh
    if (!moves.length) {
      state.phase = 'aim';
      newRound();
      if (chained) {
        state.returnBoost = CONFIG.camera.returnBoostSeconds; // back to you
        rig.startTrip(CONFIG.camera.returnTripSeconds);
      }
      if (bonus) shootAgain();
      return;
    }
    combat.beginEnemyTurn(moves.map((m) => m.enemy));
    // Tap Shoes: each enemy that moves may be dodged. It's rolled now, but
    // only shows if it reaches you: you turn see-through as it arrives, it
    // passes straight through, and you're solid (and hittable) again once
    // it's clear (see watchDodges).
    hero.passThrough = card('tapShoes') ? new Set(moves.map((m) => m.enemy).filter(() => Math.random() < CONFIG.cards.tapShoesDodge)) : null;
    const lunge = moves.some((m) => m.kind === 'lunge');
    state.phase = 'enemyWait';
    state.timer = Math.max(lunge ? CONFIG.enemy.lungeTelegraph : CONFIG.enemy.patrolDelay, CONFIG.enemy.turnRingBeat);
    state.waited = 0;
    // Only angry Jekylls moving (after your shot, or a turn where nothing else moves): no wait for the camera
    // or the telegraph, they charge at once (they were hopping three times
    // first, a needless delay); the camera follows them as they go.
    if (jekyllsOnly || moves.every((m) => m.enemy.type === 'jekyll')) launchEnemies();
  }

  /**
   * Where every face looks this frame (src/look.js). Your ball: where the
   * shot would go while aiming; the nearest moving enemy during the enemy
   * move. An enemy: the ball it's watching (you, or a Jekyll's target).
   */
  function updateLooks(dt, enemyMove) {
    const dirTo = (b, t) => (t ? { x: t.x - b.x, z: t.z - b.z } : null);
    let focus = null;
    if (state.aiming && state.shownShot && !state.shownShot.cancel) focus = { x: state.shownShot.dirX, z: state.shownShot.dirZ };
    else if (enemyMove) {
      let best = null;
      for (const e of enemies()) {
        if (speedOf(e) <= CONFIG.look.moveMin) continue;
        const d = Math.hypot(e.x - hero.x, e.z - hero.z);
        if (d <= CONFIG.look.watchRange && (!best || d < best.d)) best = { e, d };
      }
      focus = dirTo(hero, best?.e);
    }
    looks.update(hero, dt, focus, true);
    for (const e of enemies()) if (hasFace(e)) looks.update(e, dt, dirTo(e, e.watching), false);
  }

  /** A move starts (your shot or the enemy move): old ice puddles melt. */
  function nextMove() {
    state.move = (state.move ?? 0) + 1;
    state.kicked = new Map(); // each bumper kicks each ball a few times per move
    meltIce(ice, state.move);
  }

  /** Your turn comes round again: every Ghost switches between solid and faded. */
  function newRound() {
    // Poisoned Pen: poisoned enemies lose HP as each round starts, never below 1.
    for (const e of enemies()) {
      if (!e.poisoned || e.hp <= 1) continue;
      e.hp = Math.max(1, e.hp - CONFIG.cards.poisonDamage);
      overlay.float(`-${CONFIG.cards.poisonDamage}`, e.x, e.z, e.radius * 2 + 0.2, 'poison');
    }
    hero.passThrough = null; // Tap Shoes' dodges last one enemy move
    hero.passing = false;
    // Ghosts blink here, at the round's start, and only here. One due to
    // turn solid while a ball (you included) is inside it stays faded for
    // the whole round, your turn and the enemy turn, and tries again next
    // round, so nothing is ever shoved out of a ghost. (It used to turn
    // solid the moment the overlap cleared, mid-shot: your report of a
    // faded ghost going solid as you rolled out of it.)
    for (const g of enemies()) {
      if (g.type !== 'ghost') continue;
      if (!g.phased) {
        g.phased = true;
        continue;
      }
      const blocked = world.balls.some((b) => b !== g && Math.hypot(b.x - g.x, b.z - g.z) < b.radius + g.radius);
      if (!blocked) g.phased = false;
    }
  }

  /** Your bonus turn (a kill in your shot): the callout once everything has come to rest. */
  function shootAgain() {
    hud.callout('Shoot Again!');
    sfx.play('respawn', 0.7);
  }

  /** The nearest ball an enraged Jekyll can see (you or another enemy), or null. */
  function jekyllTarget(jekyll) {
    let best = null;
    for (const b of world.balls) {
      if (b === jekyll || b.hp <= 0) continue;
      if (!canSee(level, jekyll, b, world.balls, world.statics)) continue;
      const d = Math.hypot(b.x - jekyll.x, b.z - jekyll.z);
      if (!best || d < best.d) best = { ball: b, d };
    }
    return best?.ball ?? null;
  }

  function launchEnemies() {
    let lunged = false;
    for (const m of state.moves) {
      if (m.enemy.hp <= 0) continue;
      if (m.enemy.type === 'sticky') {
        // It creeps there instead of launching: to its patrol spot, or to
        // where its target is now (it hits it on the way and stops creeping).
        const S = CONFIG.enemy.types.sticky;
        let to = m.kind === 'lunge' ? (m.target ?? hero) : m.target;
        let d = Math.hypot(to.x - m.enemy.x, to.z - m.enemy.z);
        if (d > S.crawlMax) {
          // Half as far as other enemies go: it creeps crawlMax toward you and stops.
          to = { x: m.enemy.x + ((to.x - m.enemy.x) / d) * S.crawlMax, z: m.enemy.z + ((to.z - m.enemy.z) / d) * S.crawlMax };
          d = S.crawlMax;
        }
        m.enemy.crawl = { x: to.x, z: to.z, speed: S.crawlSpeed, pulse: S.crawlPulse, hz: S.crawlPulseHz, t: 0, maxT: d / (S.crawlSpeed * (1 - S.crawlPulse * 0.5)) + 1 };
        if (m.kind === 'lunge') lunged = true;
        continue;
      }
      if (m.kind === 'lunge') {
        Object.assign(m.enemy, lungeVelocity(m.enemy, m.target ?? hero));
        lunged = true;
        // A Rubber whoops as it bounds in (thrilled to see you).
        if (m.enemy.type === 'rubber') sfx.play('rubberAttack', 0.55, { pitch: 0.95 + Math.random() * 0.1, minInterval: 0.15 });
      } else {
        m.enemy.vx = m.vx;
        m.enemy.vz = m.vz;
      }
    }
    if (lunged) sfx.play('lunge', 0.9);
    state.phase = 'enemyMove';
    nextMove();
  }

  // Death scene: "You Died!" comes up over the board (it never darkens)
  // about halfway through your skull's roll, for at least deathScreenSeconds
  // and until the skull stops; input is blocked throughout. The respawn (or game-over restart) happens under it,
  // just before it lightens, and play carries on.
  function knockedOut({ fell = false } = {}) {
    state.phase = 'down';
    // Dying loses every bonus banked on this level (they're paid only at
    // the exit): the roguelite sting. Your streak, and your best, go too.
    if (state.lvl) Object.assign(state.lvl, { bonuses: [], streak: 0, bestStreak: 0 });
    hud.streak(0);
    // Your ball becomes a bone-white skull that rolls on, bouncing off
    // everything but touching nothing: no hits, no barrels, chests or pickups.
    hero.inert = true;
    // (Fallen in a pit or lava: no skull; your own ball drops in, its face
    // turned to you with XX eyes.)
    if (!fell) heroView.setSkull(true);
    // You lose your gear now, and your artifacts: they're tossed up out of
    // the inventory and fall away off the screen.
    if (state.cards.length) {
      hud.tossCards(CONFIG.render.cardTossDelay);
      state.cards = [];
      applyCards();
    }
    hero.sword = 0;
    hero.atk = CONFIG.hero.atk; // and the sword's +3 with it
    hero.shield = false;
    // Smaller and slippery (restored on respawn).
    const H = CONFIG.hero;
    if (!fell) hero.radius = (CONFIG.ball.diameter / 2) * H.skullScale;
    hero.friction = H.skullFriction;
    // Flung on hard, the way it was going (any way at all if it was still);
    // unless it fell in a pit, when it's already gone.
    const v = fell ? 0 : speedOf(hero);
    const a = v > 0.05 ? Math.atan2(hero.vz, hero.vx) : Math.random() * Math.PI * 2;
    const launch = Math.min(H.skullLaunchMax, Math.max(H.skullLaunch, v * 1.2));
    if (!fell) {
      hero.vx = Math.cos(a) * launch;
      hero.vz = Math.sin(a) * launch;
      // It sheds its skin: a big spray of chips.
      effects.shed(hero.x, hero.z, Math.cos(a), Math.sin(a));
    }
    // Kill cam on you: tight on the skull as it's flung away (no slow motion);
    // then the skull camera follows it (see the framing).
    state.killCam = { x: hero.x, z: hero.z, left: CONFIG.camera.deathCamSeconds, hero: true };
    hitStop(CONFIG.effects.hitStopKill);
    // "You Died!" comes up about halfway through the roll: half the time a
    // ball at this speed takes to stop on this friction (bounces only make
    // it sooner), and at most halfway through the longest roll allowed.
    const stopIn = launch / (CONFIG.physics.friction * H.skullFriction);
    state.deathShown = false;
    state.downTime = 0;
    state.deathAt = Math.min(stopIn, H.skullRollMaxSeconds) * 0.4; // a bit under half: bounces cut rolls short
    state.timer = 0;
    state.aiming = false;
    aimView.hide();
    sfx.play(state.lives - 1 > 0 ? 'down' : 'gameover', 0.9);
  }

  /**
   * The skull is lumpy: its path wobbles as it rolls. Its heading turns at a
   * rate that wanders at random (a smooth random walk), more at speed.
   */
  function jiggleSkull(dt) {
    const H = CONFIG.hero;
    const v = speedOf(hero);
    if (v < 0.05) return;
    hero.wobble = ((hero.wobble ?? 0) + (Math.random() - 0.5) * H.skullJiggleKick) * Math.exp(-H.skullJiggleDamping * dt);
    const turn = hero.wobble * Math.min(1, v / 3) * dt;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    [hero.vx, hero.vz] = [hero.vx * c - hero.vz * s, hero.vx * s + hero.vz * c];
  }

  /**
   * Balls that fell in a pit or lava this step: an enemy dies (a kill for
   * combos, its coins lost with it), a tool ball is simply gone, and you
   * die whatever your HP (a skull just drops out of sight).
   */
  function handleFalls() {
    for (const ev of world.events) {
      if (ev.type !== 'fall') continue;
      const b = ev.ball;
      // A fall: the usual drop, but your skull's is a soft thud, not the
      // knockout's sting again (it already died: it didn't die twice).
      if (ev.kind === 'lava') sfx.play('lavaDeath', 0.9); // anything into lava, your skull included
      else if (b === hero && hero.inert) sfx.play('blocked', 0.4, { pitch: 0.6 });
      else sfx.play('down', 0.5, { pitch: 1.4 });
      if (b === hero) {
        heroView.fall();
        state.fellIn = true;
        if (!hero.inert) {
          hero.hp = 0;
          hero.shield = false; // a shield doesn't save you from a fall
          knockedOut({ fell: true });
        }
      } else if (b.kind === 'enemy') {
        enemyViews.get(b)?.fall();
        overlay.removeBar(b);
        if (isTool(b)) world.balls = world.balls.filter((x) => x !== b);
        else {
          if (b.fallen === 'lava' && state.phase === 'shot') trick("Soup's On!");
          handleOutcomes(combat.fell(world, b));
        }
      } else {
        world.balls = world.balls.filter((x) => x !== b);
      }
    }
    world.events = world.events.filter((ev) => ev.type !== 'fall');
  }

  /** The skull leaves a trail of its shed metal skin on the floor as it rolls. */
  function bleedSkull() {
    const E = CONFIG.effects;
    const last = hero.bledAt ?? (hero.bledAt = { x: hero.x, z: hero.z });
    const d = Math.hypot(hero.x - last.x, hero.z - last.z);
    if (d < E.bloodSpacing) return;
    // Thicker and smeared a little longer when it's fast.
    effects.blood(hero.x, hero.z, E.bloodSize * (1 + Math.min(1, speedOf(hero) / 6) * 0.5));
    last.x = hero.x;
    last.z = hero.z;
  }

  function showDeathScreen() {
    state.deathShown = true;
    state.timer = CONFIG.hero.deathScreenSeconds;
    const left = state.lives - 1;
    hud.showScreen('You Died!', left > 0 ? `${left} ${left === 1 ? 'life remains' : 'lives remain'}` : 'No lives left');
  }

  /**
   * Out of lives: always offer to pay to play on (design doc: Continues).
   * Play On costs CONFIG.hero.continueCost gold and gives you one more life
   * (you come back as from any knockout, at full HP); Give up is the game
   * over. Without the gold, Play On is shown but can't be pressed.
   */
  function offerContinue() {
    state.offering = true;
    hud.hideScreen();
    const cost = CONFIG.hero.continueCost;
    hud.showContinue({ cost, gold: state.gold, hp: hero.maxHp }, (play) => {
      state.offering = false;
      if (play && state.gold >= cost) {
        state.gold -= cost;
        state.lives += 1; // the one afterKnockout takes back: you come back with a life
        state.continues = (state.continues ?? 0) + 1;
        sfx.play('oneUp', 0.8);
      }
      afterKnockout();
    });
  }

  function afterKnockout() {
    for (const b of world.balls) b.vx = b.vz = 0; // anything still rolling stops as you come back
    // Dying loses your artifacts (already tossed away at the knockout).
    state.cards = [];
    applyCards();
    state.lives--;
    if (state.lives > 0) {
      if (state.lvl) state.lvl.deaths++;
      // Back where your skull came to rest (the board carries on as it is).
      // If it fell into a pit or lava, or stopped on the exit, back where
      // you took your latest shot from instead (or the start, before any).
      const tile = tileAt(level, Math.floor(hero.x), Math.floor(hero.z));
      const rested = !state.fellIn && !['exit', 'pit', 'lava', 'wall'].includes(tile);
      respawn({ heal: true, from: rested ? { x: hero.x, z: hero.z } : state.shotFrom ?? start });
    } else {
      // Game over: the level starts from scratch, at full HP (as any respawn
      // is: you could have entered on 1 HP and been doomed to die again on
      // the first hit) and with the gold you entered it with, but no gear or
      // artifacts (the knockout took them).
      const { gold } = state.entry;
      const hp = hero.maxHp;
      state.cards = [];
      applyCards();
      // Doppleganger: +1 to the lives a game over restores.
      state.lives = CONFIG.hero.lives + (has(state.cards, 'doppleganger') ? 1 : 0);
      Object.assign(hero, { hp, atk: CONFIG.hero.atk, shield: false, sword: 0 });
      state.gold = gold;
      loadLevel(levelIndex);
    }
    rig.snapTo(hero.x, hero.z);
    hud.hideScreen();
    sfx.play('respawn', 0.8);
  }

  /** Short banner naming the level just entered. */
  function levelBanner() {
    hud.banner(levels[levelIndex].name, `Level ${levelIndex + 1} of ${levels.length}`, 1.8);
  }

  // Reaching the exit ends the level at once, even mid-roll, and loads the
  // next one. HP, gear, lives and gold carry over. After the last level the
  // run is complete: a screen shows your gold, then the run starts over.
  /**
   * Reaching the exit: no sudden stop. Your ball leaves the physics (other
   * balls roll on) and carries its momentum into the middle of the exit
   * tile, easing to a stop there (a damped spring); then it beams out in a
   * column of light, the screen fades, and the next level comes in
   * (updateExit, finishExit).
   */
  /**
   * The kill streak ends (a shot without a kill, or the exit): the tally
   * calls it ("5-Kill Streak!") and fades; the level remembers its best.
   */
  function endStreak() {
    const L = state.lvl;
    if (!L || !L.streak) return;
    const B = CONFIG.bonuses;
    if (L.streak >= B.streakMin) {
      L.bestStreak = Math.max(L.bestStreak, L.streak);
      hud.streakEnd(L.streak, B.streakPerKill, B.streakEndSeconds);
    }
    L.streak = 0;
  }

  function reachExit() {
    state.clears++;
    state.aiming = false;
    aimView.hide();
    const col = Math.floor(hero.x);
    const row = Math.floor(hero.z);
    // The exit's own bonuses: paid now, shown on the Bonuses Earned screen;
    // only the Parting Shot trick shot is called out, as you beam away.
    const B = CONFIG.bonuses;
    const L = state.lvl;
    endStreak(); // out by the stairs: your streak ends here
    if (L && !levels[levelIndex].test) {
      // Your best streak heads the scorecard, whatever was earned before it.
      if (L.bestStreak >= CONFIG.bonuses.streakMin) L.bonuses.unshift({ name: `Best Kill Streak ×${L.bestStreak}`, gold: L.bestStreak * CONFIG.bonuses.streakPerKill });
      if (state.phase === 'shot' && combat.shotKills >= 1) trick('Parting Shot');
      if (!L.deaths) bonus('Unscathed', B.noDeaths, false);
      if (L.enemies && !L.seen) bonus('Ghost', B.unseen, false);
    }
    state.exit = { t: 0, vx: hero.vx, vz: hero.vz, cx: col + 0.5, cz: row + 0.5, beaming: false, fading: false };
    hero.vx = hero.vz = 0;
    hero.phased = true; // nothing bumps it now
    state.phase = 'exiting';
    sfx.play('exit', 0.8);
  }

  /**
   * A trick shot: a bonus (CONFIG.tricks), at most once per shot each, called
   * out under a "Trick Shot" eyebrow. One landed on your shot earns a bonus
   * turn as the shot comes to rest (R.tricks).
   */
  function trick(name, callout = true) {
    const R = state.shotRec;
    if (R) {
      if (R.paid.has(name)) return;
      R.paid.add(name);
      if (state.phase === 'shot') R.tricks.push(name);
    }
    bonus(name, CONFIG.tricks[name], callout, 'Trick Shot');
  }

  /**
   * A bonus: gold now, a callout naming it (unless `callout` is false: the
   * exit's own), and a line on the level's Bonuses Earned screen.
   */
  /**
   * A bonus (a trick shot, All Enemies Vanquished...): called out by name
   * only, and banked on the level's scorecard, not paid: its gold is yours
   * only once you reach the exit, where Bonuses Earned pays it out line by
   * line. Any knockout loses the lot (knockedOut).
   */
  function bonus(name, gold, callout = true, eyebrow = '') {
    state.lvl?.bonuses.push({ name, gold });
    if (callout) bonusCallout(name, eyebrow);
  }
  function bonusCallout(name, eyebrow = '') {
    sfx.play('comboKill', 0.6, { pitch: 1.2 });
    hud.callout(name.endsWith('!') ? name : `${name}!`, '', 0, '', eyebrow);
  }
  /** Run the held-back callouts once no card pick is queued or showing. */
  function afterCardPicks() {
    if (state.pendingPicks.length) return;
    const run = state.afterPicks;
    state.afterPicks = [];
    for (const f of run) f();
  }

  function updateExit(dt) {
    const X = CONFIG.render;
    const e = state.exit;
    e.t += dt;
    // Glide into the middle of the tile: momentum fades as a spring pulls it in.
    const damp = Math.exp(-X.exitGlideDamping * dt);
    e.vx = e.vx * damp + (e.cx - hero.x) * X.exitGlidePull * dt;
    e.vz = e.vz * damp + (e.cz - hero.z) * X.exitGlidePull * dt;
    hero.x += e.vx * dt;
    hero.z += e.vz * dt;
    if (!e.beaming && e.t >= X.exitGlideSeconds) {
      e.beaming = true;
      heroView.beamOut();
    }
    const beamEnd = X.exitGlideSeconds + X.exitDescendSeconds;
    // A level from the editor fades out as before; otherwise the Bonuses
    // Earned screen comes up over the board as the beam ends (finishExit).
    if (levels[levelIndex].test && !e.fading && e.t >= beamEnd - X.exitFadeSeconds * 0.5) {
      e.fading = true;
      hud.fade(true, X.exitFadeSeconds);
    }
    if (e.t >= beamEnd + (levels[levelIndex].test ? X.exitFadeSeconds * 0.5 : 0)) finishExit();
  }

  function finishExit() {
    state.exit = null;
    // You've left: your ball stays out of play (phased) until the next level
    // or a restart puts you back (respawn), so a ball still rolling on the
    // board can't run into you at the exit and score a hit while the
    // scorecard is up.
    // A level played from the level editor: no next level; reset it and hand back to the editor.
    if (levels[levelIndex].test) {
      hud.fade(false, CONFIG.render.exitFadeSeconds);
      loadLevel(levelIndex);
      hud.banner('Test complete!', 'Back to the editor', 1.2);
      api.onTestComplete?.();
      return;
    }
    // Bonuses Earned: the level's bonuses (already in your gold), listed one
    // by one over the darkened board; Continue goes on to the peddler.
    state.phase = 'score';
    let n = 0;
    // Each line pays its gold as it appears (the bonuses were only banked).
    const payLine = (b) => {
      sfx.play(n++ % 2 ? 'blocked' : 'gear', 0.8, { pitch: 1 + 0.06 * n });
      return addGold(b.gold);
    };
    // A bonus earned more than once is one line: "Double Tap ×2", its
    // values added up (in the order each was first earned).
    const lines = [];
    for (const b of state.lvl?.bonuses ?? []) {
      const line = lines.find((l) => l.base === b.name);
      if (line) {
        line.count++;
        line.gold += b.gold;
        line.name = `${b.name} ×${line.count}`;
      } else lines.push({ base: b.name, name: b.name, gold: b.gold, count: 1 });
    }
    hud.showBonuses(lines, payLine, () => {
      hud.fade(true, 0.2);
      // Then the peddler (between levels), then the next level.
      if (levelIndex + 1 < levels.length) {
        openPeddler(() => {
          hud.fade(false, CONFIG.render.exitFadeSeconds);
          loadLevel(levelIndex + 1); // cards come from chests now, not here
          levelBanner();
        });
        return;
      }
      hud.fade(false, CONFIG.render.exitFadeSeconds);
      state.phase = 'won';
      state.timer = CONFIG.hero.runCompleteSeconds;
      sfx.play('win', 0.9);
      hud.showScreen('Run Complete!', `${state.gold} gold`, 'win');
    });
  }

  /** A fresh run from level 1: full HP, no gear, 3 lives, no gold, no cards. */
  function newRun() {
    Object.assign(hero, { atk: CONFIG.hero.atk, maxHp: CONFIG.hero.maxHp, hp: CONFIG.hero.maxHp, shield: false, sword: 0 });
    state.lives = CONFIG.hero.lives;
    state.gold = 0;
    state.goldFraction = 0;
    state.pendingPicks = [];
    dealStartingCards();
    loadLevel(0);
    hud.hideScreen();
    levelBanner();
  }

  // --- Cards -------------------------------------------------------------------
  /**
   * Cards come out of chests: each opened chest queues a pick that opens
   * once its coins have flown (chestPickDelay seconds of play). The pick
   * freezes the game mid-roll until you choose or skip; several queue up.
   */
  function updateCardPicks(dt) {
    if (!state.pendingPicks.length || hud.paused) return;
    state.pendingPicks[0] -= dt;
    if (state.pendingPicks[0] > 0) return;
    state.pendingPicks.shift();
    const [id] = offerCards(state.cards, Math.random, 1); // one card, not yet held
    if (!id) return afterCardPicks();
    hud.showCardFind(
      id,
      state.cards,
      (replace) => {
        if (replace !== false) takeArtifact(id, replace); // (false: skipped)
        afterCardPicks();
      },
      {
        // The prize-wheel spin: a tick per flick (rising as it slows), a bright jingle as it lands (taking it then shings).
        onTick: (slow) => sfx.play('tick', 0.5, { pitch: 1.25 - 0.35 * slow }),
        onLand: () => sfx.play('key', 0.8),
      },
    );
  }

  /** Put artifact `id` in your hand (in place of `replace`, if given). Returns false if there was no room. */
  function takeArtifact(id, replace) {
    const hand = takeCard(state.cards, id, replace);
    if (!hand) return false;
    state.cards = hand;
    if (id === 'doppleganger') state.lives += 1; // kept even if the card is later replaced
    sfx.play('gear', 0.8);
    applyCards();
    // Chicken Heart: a new, empty slot of max HP (it doesn't heal); giving
    // it up takes the slot away, and any HP in it (never below 1: applyCards).
    return true;
  }

  /**
   * The peddler, between levels: a supply shop (artifacts come only from
   * chests). Health, a shield, a sword or a 1-up, each at its price; an item
   * you couldn't use (full HP, gear you already hold) or can't afford is
   * greyed out. Gold carries over. Calls next() on Continue.
   */
  function openPeddler(next) {
    const P = CONFIG.peddler;
    const heal = (it) => it.heal * (hero.potionScale ?? 1); // Doctor's Orders doubles these as it does potions
    const text = (it) =>
      it.heal ? `+${heal(it)} HP` : it.id === 'sword' ? `+${CONFIG.loot.swordAtk} ATK for your next shot.` : it.text;
    const useless = (it) => (it.heal ? hero.hp >= hero.maxHp : it.id === 'shield' ? hero.shield : it.id === 'sword' ? !!hero.sword : false);
    // What's stocked this visit (your rules), fixed as you arrive: potions
    // for the health you're missing (as many as it takes to fill you), no
    // gear you already carry. The rest of the stall is bare shelf.
    const potion = P.items.find((x) => x.heal);
    let potions = potion ? Math.ceil(Math.max(0, hero.maxHp - hero.hp) / heal(potion)) : 0;
    const slots = P.slots.map((id) => {
      const it = P.items.find((x) => x.id === id);
      const stocked = it.heal ? potions-- > 0 : !useless(it);
      return { it, sold: false, stocked };
    });
    // Nothing on the stall you could buy: no visit, straight on (once the
    // screen has gone dark).
    if (!slots.some(({ it, stocked }) => stocked && state.gold >= it.price)) {
      const was = state.phase;
      setTimeout(() => state.phase === was && next(), 200);
      return;
    }
    state.phase = 'shop';
    const KIND = { smallHealth: 'potion', shield: 'shield', sword: 'sword' };
    // The merchant's advice: the next tip in the list, carried on from the
    // last visit (remembered in the browser, where it can be).
    const tipKey = 'dungeonball.nextTip';
    let tipAt = 0;
    try {
      tipAt = Number(localStorage.getItem(tipKey)) || 0;
    } catch {}
    let say = null;
    const nextTip = () => {
      const n = P.tips.length;
      if (!n) return;
      say = { text: P.tips[((tipAt % n) + n) % n] };
      tipAt = (tipAt + 1) % n;
      try {
        localStorage.setItem(tipKey, String(tipAt));
      } catch {}
    };
    nextTip();
    const model = () => ({
      gold: state.gold,
      hp: hero.hp,
      maxHp: hero.maxHp,
      sword: !!hero.sword, // held: shown beside your ball, as in play
      shield: !!hero.shield,
      say,
      slots: slots.map(({ it, sold, stocked }) => ({ kind: KIND[it.id] ?? 'potion', name: it.name, price: it.price, text: text(it), empty: sold || !stocked, poor: state.gold < it.price })),
    });
    const shop = shopView.open(model(), {
      /** A closer look at a shelf's thing (the inspector), with its price and BUY. */
      inspect(i) {
        const { it, sold, stocked } = slots[i];
        if (sold || !stocked) return;
        const kind = KIND[it.id] ?? 'potion';
        const base = inspectEntry({ kind: 'item', item: { kind } });
        const why = state.gold < it.price ? 'Not enough gold' : null;
        // (A potion has the shop's own line: bought, it's drunk at once.)
        inspector.open({ ...base, name: it.name, text: it.heal ? `Instantly heals you +${heal(it)} health point${heal(it) === 1 ? '' : 's'}.` : CONFIG.codex[kind]?.text ?? text(it), price: it.price, why, onBuy: () => this.buy(i) });
      },
      /** Tapping the merchant (or his bubble): another tip. */
      tip() {
        nextTip();
        shop.update(model());
      },
      buy(i) {
        const slot = slots[i];
        const it = slot?.it;
        if (!it || slot.sold || !slot.stocked || useless(it) || state.gold < it.price) return;
        slot.sold = true;
        state.gold -= it.price;
        if (it.heal) hero.hp = Math.min(hero.maxHp, hero.hp + heal(it));
        else collect({ kind: it.id }, hero, state);
        sfx.play('shopBuy', 0.9); // the purchase (it was the item's pickup sound)
        shop.update(model());
      },
      leave() {
        shop.close();
        next();
      },
    });
  }

  const card = (id) => has(state.cards, id);

  /**
   * A new game's hand: empty, or (testing aid, CONFIG.cards.startDealt)
   * that many random cards already dealt. A dealt Doppleganger gives its life.
   */
  function dealStartingCards() {
    state.cards = offerCards([], Math.random, CONFIG.cards.startDealt);
    if (has(state.cards, 'doppleganger')) state.lives += 1;
    applyCards();
  }

  /**
   * Tap Shoes: an enemy rolled as dodged (hero.passThrough) passes through
   * you. While it overlaps you, you're see-through (hero.passing); the first
   * time it does, "Dodged!", and it's spent for this move. Once it's clear,
   * it's solid to you again.
   */
  const dodgeShown = new WeakSet();
  function watchDodges() {
    if (!hero.passThrough?.size) {
      hero.passing = false;
      return;
    }
    let passing = false;
    for (const e of hero.passThrough) {
      const near = Math.hypot(e.x - hero.x, e.z - hero.z) < e.radius + hero.radius + 0.05;
      if (near) {
        passing = true;
        if (!dodgeShown.has(e)) {
          dodgeShown.add(e);
          combat.spend(e);
          sfx.play('dodge', 0.9);
          overlay.float('Dodged!', hero.x, hero.z, hero.radius * 2 + 0.2, 'gear', heroFollow());
          artifactActs('tapShoes');
        }
      } else if (dodgeShown.has(e)) {
        hero.passThrough.delete(e); // through and clear: you're solid to it again
        dodgeShown.delete(e);
      }
    }
    hero.passing = passing;
  }

  /** Effects that sit on the hero rather than being checked as they happen. */
  function applyCards() {
    const K = CONFIG.cards;
    hero.friction = card('athletic') ? K.athleticFriction : undefined;
    hero.maxHp = Math.max(1, CONFIG.hero.maxHp + (card('chickenHeart') ? K.chickenHeartHp : 0) - (card('shamanMask') ? K.shamanMaxHpLoss : 0));
    hero.hp = Math.min(hero.hp, hero.maxHp);
    hero.blastproof = card('bombSquad');
    hero.potionScale = card('doctorsOrders') ? K.doctorsOrdersHeal : 1;
    hero.sightScale = card('ninja') ? K.ninjaSight : 1;
  }

  /**
   * Add gold to the score (Bullionaire multiplies it, carrying the fraction
   * over so 1.5× is exact over time). Returns the whole gold added.
   */
  function addGold(n) {
    const total = n * (card('bullionaire') ? CONFIG.cards.bullionaire : 1) + state.goldFraction;
    const whole = Math.floor(total);
    state.goldFraction = total - whole;
    state.gold += whole;
    return whole;
  }

  /** Money Magnet: coins near the ball slide in to it (taken on contact as usual). */
  function pullCoins(dt) {
    if (!card('moneyMagnet') || hero.inert) return;
    const k = 1 - Math.exp(-CONFIG.cards.magnetPull * dt);
    for (const item of world.items) {
      if (item.kind !== 'coin' || item.fly || item.hot) continue;
      const d = Math.hypot(item.x - hero.x, item.z - hero.z);
      if (d > CONFIG.cards.magnetRadius) continue;
      item.x += (hero.x - item.x) * k;
      item.z += (hero.z - item.z) * k;
    }
  }

  // --- Events ------------------------------------------------------------------
  /**
   * Barrel loot lands on the floor where the barrel stood (or there's
   * nothing inside); roll over it to take it. Gold comes out as that many single coins, scattered.
   */
  function dropLoot(x, z) {
    const loot = rollLoot(Math.random, { gearWeight: card('junkHunter') ? CONFIG.cards.junkHunter : 1, potionWeight: card('doctorsBag') ? CONFIG.cards.doctorsBag : 1 });
    if (loot.kind === 'gold') {
      // Barrel gold fountains up like a chest's and is yours at once (no coins on the floor).
      itemsView.chestCoins(x, 0.3, z, loot.value);
      const gold = addGold(loot.value);
      overlay.float(`+${gold}`, hero.x, hero.z, hero.radius * 2 + 0.8, 'gold', heroFollow());
    }
    else if (loot.kind !== 'empty') world.items.push({ ...loot, x, z });
  }

  /**
   * Throw `n` single coins (the same coins as strips), plus any `extras`
   * (other pickups, by kind) and any `given` items as they are, out from
   * (x, z): each flies to a random clear spot at a
   * random distance, with a random arc height and flight time, so they land
   * one after another, and bounces once. A spot is clear if the item fits
   * there and the way to it crosses no wall, door or bumper; after a few
   * misses it just drops close by.
   */
  function scatterCoins(x, z, n, extras = [], given = []) {
    const L = CONFIG.loot;
    const r = CONFIG.objects.itemRadius;
    const blocked = (px, pz) =>
      overlapsSolid(level, px, pz, r) || world.statics.some((s) => Math.hypot(s.x - px, s.z - pz) < (s.radius ?? Math.hypot(s.halfX, s.halfZ)) + r);
    const rand = (a, b) => a + Math.random() * (b - a);
    const items = [...Array.from({ length: n }, () => ({ kind: 'coin', value: 1 })), ...extras.map((kind) => ({ kind })), ...given];
    for (const item of items) {
      let to = null;
      for (let tries = 0; tries < 12 && !to; tries++) {
        const a = Math.random() * Math.PI * 2;
        const d = rand(L.scatterMin, L.scatterMax);
        const tx = x + Math.cos(a) * d;
        const tz = z + Math.sin(a) * d;
        let clear = true;
        for (let k = 1; k <= 6 && clear; k++) clear = !blocked(x + (tx - x) * (k / 6), z + (tz - z) * (k / 6));
        if (clear) to = { x: tx, z: tz };
      }
      to ??= { x: x + rand(-0.15, 0.15), z: z + rand(-0.15, 0.15) };
      world.items.push({
        ...item,
        x,
        z,
        fly: { fromX: x, fromZ: z, toX: to.x, toZ: to.z, t: 0, dur: rand(L.scatterTimeMin, L.scatterTimeMax), height: rand(L.scatterHeightMin, L.scatterHeightMax) },
      });
    }
  }

  /**
   * Move flying coins along their arcs; a coin can be taken once it has
   * landed. A coin knocked out of you (hot) then stays red for a moment before
   * it turns gold and can be taken.
   */
  function updateFlyingCoins(dt) {
    for (const item of world.items) {
      const f = item.fly;
      if (!f) {
        if (item.hot) item.hot = Math.max(0, item.hot - dt);
        continue;
      }
      f.t += dt;
      // Across the ground during the first arc; the bounce lands on the spot.
      const k = Math.min(1, f.t / (f.dur * CONFIG.loot.scatterBounceAt));
      item.x = f.fromX + (f.toX - f.fromX) * k;
      item.z = f.fromZ + (f.toZ - f.fromZ) * k;
      if (f.t >= f.dur) {
        delete item.fly;
        sfx.play('coin', 0.12, { pitch: 1.6 + Math.random() * 0.4, minInterval: 0.05 }); // a faint tink as it settles
      }
    }
  }

  /**
   * Failsafe: a ball that has been moving for more than `stallSeconds` in a
   * row (caught bouncing in a tight spot) loses speed steadily, so the turn
   * always ends. Each ball keeps its own clock, from when it last stood still.
   * (It was one clock for the whole board: one ball that never quite settled
   * kept it running, through your aim and into your shot, so a fresh shot was
   * braked from its first moment and fell short of its preview.)
   */
  function dampStalls(dt) {
    const k = Math.exp(-CONFIG.physics.stallDamping * dt);
    for (const b of world.balls) {
      if (b.vx === 0 && b.vz === 0) {
        b.movingFor = 0;
        continue;
      }
      b.movingFor = (b.movingFor ?? 0) + dt;
      if (b.movingFor < CONFIG.physics.stallSeconds) continue;
      if (!b.stallNoted) {
        // (Worth knowing about: something on the board wouldn't settle.)
        b.stallNoted = true;
        state.stalls = [...(state.stalls ?? []), { id: b.id, kind: b.kind, type: b.type ?? null, x: +b.x.toFixed(2), z: +b.z.toFixed(2), speed: +Math.hypot(b.vx, b.vz).toFixed(2), phase: state.phase }];
        console.warn('Dungeonball: a ball has been moving for', CONFIG.physics.stallSeconds, 's; braking it', state.stalls[state.stalls.length - 1]);
      }
      b.vx *= k;
      b.vz *= k;
    }
  }

  /** The ball labels about you should follow, or null to leave them in place (config). */
  const heroFollow = () => (CONFIG.render.heroLabelsFollowBall ? hero : null);

  const PICKUP_SOUND = { potion: 'potion', superPotion: 'potion', shield: 'gear', sword: 'swordPickup', oneUp: 'oneUp', key: 'key' };
  const PICKUP_STYLE = { potion: 'heal', superPotion: 'heal', shield: 'gear', sword: 'gear', oneUp: 'gear', key: 'gear' };

  function pickUp(item) {
    if (item.kind === 'coin') {
      pickUpStripCoin(item);
      return;
    }
    const label = collect(item, hero, state);
    if ((item.kind === 'potion' || item.kind === 'superPotion') && card('doctorsOrders')) artifactActs('doctorsOrders'); // it healed double
    sfx.play(PICKUP_SOUND[item.kind], 0.8);
    if (state.phase === 'shot' && state.shotRec) {
      const R = state.shotRec;
      R.picked.add(item.kind === 'superPotion' ? 'potion' : item.kind);
      if (R.picked.has('sword') && R.picked.has('shield')) trick('Shopping Spree');
    }
    // A key flies to the middle of the screen, spinning, then into its HUD slot, instead of a label.
    if (item.kind === 'key') hud.flyKey(item.color, overlay.pagePoint(item.x, 0.4, item.z));
    else overlay.float(label, hero.x, hero.z, hero.radius * 2 + 0.8, PICKUP_STYLE[item.kind], heroFollow());
  }

  /**
   * A door opens when you come close holding its key, during your own shot
   * only: being knocked against it in the enemy move doesn't unlock it (an
   * enemy would otherwise roll straight through while it sinks).
   */
  function checkDoors() {
    if (state.phase !== 'shot') return;
    for (const door of openDoors(level, hero, state.keys, { noKeys: card('locksmith') })) {
      doorsView.open(door);
      sfx.play('door', 1);
      if (state.shotRec) {
        state.shotRec.door = true;
        if (state.shotRec.kills) trick('Door Prize');
      }
      overlay.float('Unlocked!', door.col + 0.5, door.row + 0.5, CONFIG.render.wallHeight + 0.3, 'gear');
    }
  }

  /**
   * A single coin: no label (a run of them would spam), just a tick that
   * rises in pitch with each coin this shot. Coins taken within one of your
   * shots, placed or dropped alike, make a streak: 5, 10 and 20 in one shot
   * each pay a bonus (Clean, Super and Mega Sweep).
   */
  function pickUpStripCoin(item) {
    addGold(item.value);
    effects.glint(item.x, item.z);
    itemsView.popCoin(item.x, item.z);
    if (state.phase !== 'shot') {
      sfx.play('coinPickup', 0.7); // outside your shot (knocked about on the enemy turn): no streak
      return;
    }
    state.shotCoins++;
    sfx.play('coinPickup', 0.7, { pitch: Math.min(1.5, 0.95 + 0.04 * state.shotCoins) }); // rising a little with each coin in the shot
    const streak = coinStreakBonus(state.shotCoins);
    if (streak) {
      const bonus = addGold(streak.bonus);
      sfx.play('sweep', 0.8);
      overlay.float(`${streak.name} +${bonus}`, hero.x, hero.z, hero.radius * 2 + 0.8, 'gold', heroFollow());
    }
  }

  /** Roll over a floor item to take it, once you can use it. */
  function checkPickups() {
    if (hero.inert) return; // a skull takes nothing
    const reach = hero.radius + CONFIG.objects.itemRadius;
    for (const item of [...world.items]) {
      if (item.fly || item.hot || Math.hypot(item.x - hero.x, item.z - hero.z) > reach || !canCollect(item, hero)) continue;
      world.items.splice(world.items.indexOf(item), 1);
      pickUp(item);
    }
  }

  /**
   * An enemy's death, by kind (design doc: Death sequences): an Ice ball
   * shatters, a Golem crumbles into tiny rocks, a Sticky Icky bursts into
   * goop, a Rubber deflates (its view does the shudder), the rest burst in
   * their colour. Its view's die() picks the matching way to go.
   */
  function deathFx(t, blow = null) {
    const color = enemyColor(t);
    if (t.type === 'ice') effects.shatter(t.x, t.z, color, blow, onFloor); // shards carried on by the blow, staining icy where they land
    else if (t.type === 'golem') effects.rubble(t.x, t.z, [color, new THREE.Color(color).multiplyScalar(0.7).getHex()], blow);
    else if (t.type === 'lavaGolem') effects.rubble(t.x, t.z, [CONFIG.render.lavaGolem.color, CONFIG.render.lavaGolem.coreColor], blow);
    else if (t.type === 'sticky') effects.goop(t.x, t.z, CONFIG.effects.bleeders.sticky, onFloor); // its bright lime goop
    else if (t.type === 'ghost') effects.clouds(t.x, t.z, { ...(blow ?? { dirX: 0, dirZ: 1, speed: 1 }), n: CONFIG.effects.ghostPuff.deathClouds, big: true }); // a big puff of smoke
    else if (t.type === 'rubber' || t.type === 'jekyll') return; // a Rubber's deflating says it all; a Jekyll leaves no trace
    else effects.kill(t.x, t.z, color);
  }


  /** Barrels, chests and red barrels. */
  function handleObjects(outcomes) {
    for (const o of outcomes) {
      const { obj } = o;
      if (o.type === 'crack') {
        sfx.play('barrelHit', 0.8, { pitch: 0.95 + Math.random() * 0.1 });
        objectsView.crack(obj, o.stage);
      } else if (o.type === 'break') {
        // Cooper's Hammer: your ball broke a fresh barrel at its first hit.
        if (card('barrelOfFun') && o.by === hero && o.firstHit && CONFIG.objects.barrelHits > 1) artifactActs('barrelOfFun');
        sfx.play('barrelBreak', 0.8, { pitch: 0.95 + Math.random() * 0.1 });
        objectsView.remove(obj);
        effects.barrelBreak(obj.x, obj.z, CONFIG.colors.barrel);
        dropLoot(obj.x, obj.z);
      } else if (o.type === 'open') {
        // (Its callout waits until this chest's artifact pick is dismissed.)
        if (state.lvl && ++state.lvl.opened === state.lvl.chests) {
          bonus('All Treasures Looted', CONFIG.bonuses.allChests, false);
          state.afterPicks.push(() => bonusCallout('All Treasures Looted'));
        }
        if (state.phase === 'shot' && state.shotRec) {
          const R = state.shotRec;
          if (++R.chests >= 2) trick('Gold Digger');
          if (R.kills) trick('This is a Robbery');
        }
        sfx.play('chest', 0.9);
        objectsView.openChest(obj);
        itemsView.chestCoins(obj.x, 0.35, obj.z, o.gold); // one spinning coin per gold, popping out
        const gold = addGold(o.gold);
        // Over the ball (always on screen), not the chest, which may not be.
        overlay.float(`+${gold}`, hero.x, hero.z, hero.radius * 2 + 0.8, 'gold', heroFollow());
        // Every chest also holds a card: once its coins are out, the pick (see updateCardPicks).
        state.pendingPicks.push(CONFIG.cards.chestPickDelay);
      } else if (o.type === 'explode') {
        sfx.play('explode', 1);
        objectsView.remove(obj);
        objectsView.blast(obj.x, obj.z);
        lighting.flash(obj.x, obj.z);
        effects.explosion(obj.x, obj.z);
        hitStop(CONFIG.effects.hitStopBlast);
        looks.blast(level, obj.x, obj.z, world.balls, hasFace);
        if (o.victim) {
          // none when a bomb's blast set it off
          const hitHero = o.victim.kind === 'enemy' && combat.hasHitHero(o.victim);
          const outs = combat.explosion(world, o.victim, hero);
          if (o.victim.kind === 'enemy' && outs.some((x) => x.type === 'kill' && !x.tool)) {
            // Barrel of Fun: on your shot, it died setting a red barrel off;
            // Backfire: on the enemy turn, it had just hit you.
            if (state.phase === 'shot') trick('Barrel of Fun');
            else if (hitHero) trick('Backfire');
          }
          handleOutcomes(outs);
        }
      }
    }
  }

  /** A ball went through a portal: a swirl of sparkles at both ends, a whoosh, its trail broken; yours, the camera swoops after it. */
  function throughPortal(ev) {
    const color = CONFIG.colors.portals[ev.color];
    effects.portalPuff(ev.from.x, ev.from.z, color);
    effects.portalPuff(ev.to.x, ev.to.z, color);
    trails.cut(ev.ball);
    sfx.play('dodge', ev.ball === hero ? 0.8 : 0.45, { pitch: 1.2 + Math.random() * 0.1, minInterval: 0.05 });
    if (ev.ball === hero && !state.aiming) rig.startTrip(CONFIG.camera.portalTripSeconds);
  }

  function handleEvents(outcomes, objectOutcomes = []) {
    const A = CONFIG.audio;
    const damaging = new Set(outcomes.map((o) => o.event).filter(Boolean));
    const objectHits = new Set(objectOutcomes.map((o) => o.obj));
    for (const ev of world.events) {
      if (ev.type === 'portal') {
        throughPortal(ev);
        continue;
      }
      // Bank Shot: a combo-knocked enemy (one an enemy you hit ran into) hits a barrel.
      if (ev.type === 'static' && state.phase === 'shot' && state.shotRec?.comboKnocked.has(ev.ball) && (ev.obj.kind === 'barrel' || ev.obj.kind === 'explosive')) trick('Bank Shot');
      const loud = Math.min(1, ev.speed / CONFIG.aim.maxLaunchSpeed);
      // A Tarantula knocked by anything tumbles, out of control, until it rights itself (enemyView).
      if (ev.speed >= CONFIG.enemy.hitMinSpeed) for (const b of [ev.ball, ev.a, ev.b]) if (b?.type === 'tarantula') b.knocked = true;
      hitEffect(ev, damaging.has(ev));
      // Squash and stretch: whatever was hit squashes along the impact's line.
      if (ev.nx != null) for (const b of ev.type === 'ball' ? [ev.a, ev.b] : [ev.ball]) (b === hero ? heroView : enemyViews.get(b))?.impact(ev.nx, ev.nz, ev.speed);
      const bump = ev.type === 'wall' || (ev.type === 'static' && !objectHits.has(ev.obj));
      // A Rubber is rubber: whatever it meets (a wall, a barrel, a ball), its
      // own impact plays instead of the clacks and knocks (a barrel it
      // cracks still cracks; a damaging hit's impact plays with the outcome).
      const rubber = [ev.ball, ev.a, ev.b].find((b) => b?.type === 'rubber');
      if (rubber && !damaging.has(ev)) {
        if (ev.type === 'ball' || ev.speed >= A.minWallSoundSpeed) sfx.play('rubberImpact', 0.35 + 0.65 * loud, { pitch: 0.95 + Math.random() * 0.1, minInterval: 0.05 });
        continue;
      }
      if (bump && ev.speed >= A.minWallSoundSpeed) {
        sfx.play(ev.type === 'wall' ? (themeOf(level.theme).ground === 'dirt' ? 'dirtWall' : 'wall') : ev.obj?.kind === 'barrel' ? 'barrelHit' : 'bump', 0.25 + 0.75 * loud, { pitch: 0.9 + Math.random() * 0.2, minInterval: A.minWallSoundInterval });
      } else if (ev.type === 'ball' && !damaging.has(ev)) {
        sfx.play('ball', 0.3 + 0.7 * loud);
      }
    }
    world.events.length = 0;
    handleOutcomes(outcomes);
    handleObjects(objectOutcomes);
  }

  /** Dust off walls and bumpers, sparks where balls meet (tinted on a hit). */
  function hitEffect(ev, damaging) {
    if (ev.type === 'wall') {
      // The nearest point of the wall tile it hit, and the way it bounced off.
      const b = ev.ball;
      const cx = Math.max(ev.col, Math.min(ev.col + 1, b.x));
      const cz = Math.max(ev.row, Math.min(ev.row + 1, b.z));
      const d = Math.hypot(b.x - cx, b.z - cz) || 1;
      effects.wallHit(cx, cz, (b.x - cx) / d, (b.z - cz) / d, ev.speed, themeOf(level.theme).dirt);
    } else if (ev.type === 'static') {
      const b = ev.ball;
      const d = Math.hypot(b.x - ev.obj.x, b.z - ev.obj.z) || 1;
      const nx = (b.x - ev.obj.x) / d;
      const nz = (b.z - ev.obj.z) / d;
      effects.wallHit(b.x - nx * b.radius, b.z - nz * b.radius, nx, nz, ev.speed);
    } else if (ev.type === 'ball') {
      const { a, b, nx, nz } = ev;
      const other = a === hero ? b : b === hero ? a : null;
      // A burst in the enemy's colour on a damaging hit; not for the kinds with their own hit effects (or none).
      const struck = other ?? b;
      const tint = damaging && !['rubber', 'jekyll', 'ghost', 'ice'].includes(struck.type) ? enemyColor(struck) : null;
      effects.ballHit(a.x + nx * a.radius, a.z + nz * a.radius, nx, nz, ev.speed, tint);
    }
  }

  /**
   * A held artifact just did something: its card pops in the row at the
   * bottom, and (`announce`) its name comes up in the callout stack over
   * your ball, under an "Artifact" eyebrow, once per shot or enemy move
   * (Rogue's Dagger can throw again and again; the card pops every time).
   */
  const announced = new Set();
  function artifactActs(id, announce = true) {
    if (!card(id)) return;
    hud.cardPop(id);
    if (!announce || announced.has(id)) return;
    announced.add(id);
    hud.callout(cardById(id).name, '', 0, '', 'Artifact');
  }

  /** The ball that dealt a hit outcome (the other ball in its collision), or null. */
  const attackerOf = (o) => (o.event?.type === 'ball' ? (o.event.a === o.target ? o.event.b : o.event.a) : null);

  /**
   * The blow that struck `t`: { dirX, dirZ, speed }. Along the hitter's own
   * motion (or, for a hitter barely moving, the line from it through `t`), at
   * the impact speed; with no collision (`ev` null), the way `t` is moving.
   */
  function blowOf(t, ev) {
    if (ev?.type === 'ball') {
      const atkIsA = ev.b === t;
      const vx = ev.before ? (atkIsA ? ev.before.avx : ev.before.bvx) : (atkIsA ? ev.a : ev.b).vx;
      const vz = ev.before ? (atkIsA ? ev.before.avz : ev.before.bvz) : (atkIsA ? ev.a : ev.b).vz;
      if (Math.hypot(vx, vz) > 0.3) return { dirX: vx, dirZ: vz, speed: ev.speed };
      return { dirX: atkIsA ? ev.nx : -ev.nx, dirZ: atkIsA ? ev.nz : -ev.nz, speed: ev.speed };
    }
    return { dirX: t.vx, dirZ: t.vz, speed: Math.hypot(t.vx, t.vz) || 2 };
  }

  /**
   * What a hit (or a kill, `kill`) throws off `t`, driven by the blow (design
   * doc: Blood by spray, Hits and deaths by kind): goblins and Sticky Ickies
   * bleed drops that stain where they land, an Ice ball sheds icy chips, a
   * Ghost puffs little clouds; a Rubber and a Jekyll throw nothing. Returns
   * false for the kinds that keep the painted splat.
   */
  function hitFx(t, ev, kill, sword) {
    if (isTool(t)) return false;
    const blow = blowOf(t, ev);
    const S = CONFIG.effects.spray;
    const color = !t.type ? CONFIG.effects.bleeders.goblin : CONFIG.effects.bleeders[t.type];
    if (color) {
      const [base, per] = kill ? S.killDrops : S.hitDrops;
      const n = Math.min(S.maxDrops, Math.round((base + per * blow.speed) * (sword ? S.swordDrops : 1)));
      effects.spray(t.x, t.z, { ...blow, n, color, radius: t.radius, onFloor, stain: kill ? S.killStain : 1 });
      return true;
    }
    if (t.type === 'rubber' || t.type === 'jekyll') return true; // nothing: a Rubber's death is its deflating; a Jekyll leaves no trace
    if (t.type === 'ice') {
      if (!kill) effects.chips(t.x, t.z, { ...blow, n: Math.min(10, Math.round((2 + 0.6 * blow.speed) * (sword ? S.swordDrops : 1))), color: enemyColor(t), radius: t.radius, onFloor });
      return true; // (its kill shatters: deathFx)
    }
    if (t.type === 'ghost') {
      const G = CONFIG.effects.ghostPuff;
      if (!kill) effects.clouds(t.x, t.z, { ...blow, n: Math.min(6, Math.round(G.hitClouds[0] + G.hitClouds[1] * blow.speed)) });
      return true; // (its death is a smoke puff: deathFx)
    }
    return false;
  }

  function handleOutcomes(outcomes) {
    // Labels about you ride along above your ball; labels over enemies stay put.
    const floatAt = (ball, text, cls, lift = 0) =>
      overlay.float(text, ball.x, ball.z, ball.radius * 2 + 0.2 + lift, cls, ball === hero ? heroFollow() : null);
    const zaps = [];
    const lastHit = new Map(); // enemy -> the blow that hurt it this batch: { event, sword }
    const swordHits = new Set(); // enemies your sword hit in these outcomes: their kill is the sword's
    for (const o of outcomes) {
      if (o.type === 'hit' || o.type === 'combo') {
        const impact = cryOf(IMPACT_SOUND, o.target) ?? ['hit', 0.9]; // (a Rubber's own impact in place of the punch)
        if (o.type === 'hit') {
          if (hero.sword) swordHits.add(o.target);
          sfx.play(impact[0], impact[1], { pitch: 0.95 + Math.random() * 0.1 });
          swingSword(hero); // this shot spends the sword (if you hold one)
        }
        else sfx.play(impact[0], impact[1], { pitch: 0.95 + Math.random() * 0.1, minInterval: 0.03 }); // enemies colliding land a punch too, as yours do
        if (o.amount) floatAt(o.target, `-${o.amount}`, o.type === 'combo' ? 'combo' : ''); // (a golem's split does no damage)
        if (o.amount && o.target.hp > 0) enemyViews.get(o.target)?.ouch(CONFIG.render.enemyOuchSeconds, attackerOf(o)); // >.<, looking at whoever hit it
        if (o.amount && o.target.hp > 0) {
          // A goblin cries out, over the punch (yours, or a combo's).
          const wound = cryOf(WOUND_SOUND, o.target);
          if (wound) sfx.play(wound[0], wound[1], { pitch: 0.95 + Math.random() * 0.1 });
        }
        if (o.amount) hitStop(CONFIG.effects.hitStopHit); // a beat on the impact (hitStop keeps the longest)
        if (o.amount) lastHit.set(o.target, { event: o.event, sword: o.type === 'hit' && swordHits.has(o.target) }); // (for its kill's spray)
        if (o.amount && o.target.hp > 0 && !hitFx(o.target, o.event, false, o.type === 'hit' && swordHits.has(o.target))) effects.splat(o.target.x, o.target.z, o.target.vx, o.target.vz, enemyColor(o.target), false, onFloor, wallHit);
        if (o.type === 'hit' && state.phase === 'shot' && state.shotRec) {
          // Trick shots: Double Tap (two quick hits, the second kills) and
          // Boomerang (it bounced off another enemy since your last hit).
          const R = state.shotRec;
          const prev = R.hitAt.get(o.target);
          if (o.target.hp <= 0 && !isTool(o.target) && prev != null && world.time - prev <= CONFIG.doubleTapSeconds) trick('Double Tap');
          if (o.target.hp <= 0 && !isTool(o.target) && R.bounced.has(o.target)) trick('Boomerang');
          R.hitAt.set(o.target, world.time);
          R.bounced.delete(o.target);
        }
        if (o.type === 'combo' && state.phase === 'shot' && state.shotRec && o.event) {
          // An enemy you hit that then meets another: it may come back (Boomerang),
          // and the one it met is combo-knocked (Bank Shot, if it then hits a barrel).
          const R = state.shotRec;
          const other = o.event.a === o.target ? o.event.b : o.event.a;
          if (R.hitAt.has(o.target)) {
            R.bounced.add(o.target);
            R.comboKnocked.add(other);
          }
        }
        if (o.type === 'hit' && state.phase === 'shot') {
          // Poisoned Pen: an enemy you hit yourself is poisoned (see newRound).
          if (card('poisonedPen') && o.target.hp > 0 && !['golem', 'lavaGolem', 'bomb', 'gold', 'dummy'].includes(o.target.type)) o.target.poisoned = true;
          // Bug Zapper (was Wizard's Staff): lightning from the enemy you hit
          // to those near it, once this batch is handled (a golem's pieces
          // need their views first).
          if (card('wizardStaff')) zaps.push(o.target);
        }
        // (A plain combo hit no longer gets a "Combo!" label: far too frequent to call out.)
      } else if (o.type === 'split') {
        // A golem breaks into two smaller ones (they're already on the board).
        sfx.play('crack', 1, { pitch: 0.7 });
        enemyViews.get(o.target)?.die('pop'); // (its pieces take its place: no crumbling)
        overlay.removeBar(o.target);
        for (const piece of o.pieces) if (piece.hp > 0 && world.balls.includes(piece)) addEnemyView(piece); // (not one already gone)
      } else if (o.type === 'lit') {
        sfx.play('crack', 0.8, { pitch: 1.6 }); // the fuse catches
      } else if (o.type === 'boom') {
        sfx.play('explode', 1);
        if (state.phase === 'enemyMove' || state.phase === 'enemyWait') blasts.push({ x: o.target.x, z: o.target.z, left: CONFIG.camera.enemyBlastBeat }); // the camera holds on it a beat
        objectsView.blast(o.target.x, o.target.z, CONFIG.enemy.types.bomb.blastRadius / 1.4);
        lighting.flash(o.target.x, o.target.z);
        effects.explosion(o.target.x, o.target.z, 1.4);
        hitStop(CONFIG.effects.hitStopBlast);
        looks.blast(level, o.target.x, o.target.z, world.balls, hasFace);
        enemyViews.get(o.target)?.die();
        // It also sets off red barrels and cracks or breaks barrels in reach.
        handleObjects(blastObjects(world, o.target.x, o.target.z, CONFIG.enemy.types.bomb.blastRadius));
      } else if (o.type === 'attack') {
        // A Jekyll's attack on another enemy: no "Combo!", it isn't yours.
        const impact = cryOf(IMPACT_SOUND, o.target);
        sfx.play(impact?.[0] ?? 'hit', impact?.[1] ?? 0.9, { pitch: impact ? 0.95 + Math.random() * 0.1 : 0.8 });
        floatAt(o.target, `-${o.amount}`, 'hurt');
        if (o.target.hp > 0) enemyViews.get(o.target)?.ouch(CONFIG.render.enemyOuchSeconds, attackerOf(o));
        if (o.target.hp > 0) {
          const wound = cryOf(WOUND_SOUND, o.target) ?? ['pain', 0.8];
          sfx.play(wound[0], wound[1], { pitch: 0.95 + Math.random() * 0.1 });
        }
      } else if (o.type === 'blast') {
        if (o.amount) floatAt(o.target, `-${o.amount}`, 'hurt');
        if (o.amount && o.target !== hero && o.target.hp > 0) {
          enemyViews.get(o.target)?.ouch(CONFIG.render.enemyOuchSeconds);
          const wound = cryOf(WOUND_SOUND, o.target) ?? ['pain', 0.8];
          sfx.play(wound[0], wound[1], { pitch: 0.95 + Math.random() * 0.1, minInterval: 0.08 });
        }
      } else if (o.type === 'kill' && o.tool) {
        // A training dummy bursts: burlap flies, watermelon splats; no kill, no gold, no kill cam.
        const D = CONFIG.enemy.types.dummy;
        sfx.play('barrelBreak', 0.7, { pitch: 0.75 + Math.random() * 0.1 });
        if (!o.fell) {
          enemyViews.get(o.target)?.die();
          effects.barrelBreak(o.target.x, o.target.z, CONFIG.colors.barrel); // wooden staves, like a barrel
          effects.splat(o.target.x, o.target.z, o.target.vx, o.target.vz, D.juiceColor, true, onFloor, wallHit);
        }
        overlay.removeBar(o.target);
      } else if (o.type === 'kill') {
        // The kill streak: every kill in your shots, in a row (tool balls aside).
        if (state.phase === 'shot' && state.lvl && !isTool(o.target)) {
          const L = state.lvl;
          L.streak++;
          const B = CONFIG.bonuses;
          if (L.streak >= B.streakMin) {
            hud.streak(L.streak, B.streakPerKill);
            sfx.play('comboKill', 0.5, { pitch: Math.min(2, 0.85 + 0.08 * L.streak) });
          }
        }
        // A goblin or a Brute dies with its own cry; your sword adds its own sound.
        const death = cryOf(DEATH_SOUND, o.target);
        if (death) sfx.play(death[0], death[1], { pitch: 0.96 + Math.random() * 0.08 });
        if (swordHits.has(o.target)) sfx.play('swordKill', 0.9);
        else if (!death) sfx.play('kill', 0.9);
        // Kill cam: hold tight on it in slow motion (longer for a combo).
        const K = CONFIG.camera;
        // During your shot the kill cam (killCut) already slowed time ahead
        // of the impact; the kill starts its hold.
        if (state.killCut && state.killCut.hold == null) {
          state.killCut.hold = K.killCutHold;
          state.killCut.kx = o.target.x; // the jump cut turns to follow the burst
          state.killCut.kz = o.target.z;
        }
        // (No kill cam in the enemy turn: its camera is busy framing the movers.)
        if (state.phase === 'shot' && !K.killCut) {
          state.killCam = { x: o.target.x, z: o.target.z, left: (o.shotKills ?? 1) >= 2 ? K.comboSeconds : K.killSeconds };
        }
        if (!o.fell) {
          enemyViews.get(o.target)?.die();
          // Its death, and what the killing blow throws off it (by kind); the rest splat.
          const blow = lastHit.get(o.target);
          deathFx(o.target, blowOf(o.target, blow?.event ?? null));
          if (!hitFx(o.target, blow?.event ?? null, true, blow?.sword)) effects.splat(o.target.x, o.target.z, o.target.vx, o.target.vz, enemyColor(o.target), true, onFloor, wallHit);
        }
        hitStop(CONFIG.effects.hitStopKill);
        deaths.push({ x: o.target.x, z: o.target.z, left: K.deathHold }); // the camera holds on it as it dies
        overlay.removeBar(o.target);
        // A kill pays gold worth the enemy's level, and now and then drops a
        // sword, shield or potion (not when it fell in a pit: it all falls with it).
        if (!o.fell) {
          // Its gold fountains up like a chest's and is yours at once; any
          // gear or potion it drops still lands on the floor to roll over.
          const n = o.target.level * CONFIG.loot.killGoldPerLevel;
          if (n > 0) {
            itemsView.chestCoins(o.target.x, 0.3, o.target.z, n);
            const gold = addGold(n);
            overlay.float(`+${gold}`, hero.x, hero.z, hero.radius * 2 + 0.8, 'gold', heroFollow());
          }
          scatterCoins(o.target.x, o.target.z, 0, rollEnemyDrops(Math.random, { potionScale: card('doctorsBag') ? CONFIG.cards.doctorsBag : 1 }));
        }
        if (!isTool(o.target) && state.lvl) state.lvl.kills++;
        // Trick shots that need a kill in this shot of yours.
        if (state.phase === 'shot' && state.shotRec) {
          const R = state.shotRec;
          R.kills++;
          if (R.picked.has('potion')) trick('Pit Stop');
          if (R.picked.has('sword')) trick('Bring a Sword to a Ball Fight');
          if (R.chests) trick('This is a Robbery');
          if (R.door) trick('Door Prize');
        }
        // Rogue's Dagger: each kill of your shot throws a dagger (a dagger's own kill doesn't).
        if (card('rogueDagger') && state.phase === 'shot' && !o.byDagger) throwDagger(o.target);
        // Vampirism: every kill heals you.
        if (card('vampirism') && hero.hp > 0 && hero.hp < hero.maxHp) {
          hero.hp = Math.min(hero.maxHp, hero.hp + CONFIG.cards.vampirismHeal);
          floatAt(hero, `+${CONFIG.cards.vampirismHeal} HP`, 'heal', 0.4);
          artifactActs('vampirism');
          sfx.play('leech', 0.9);
        }
        if (o.shotKills >= 2 && state.phase === 'shot') {
          sfx.play('comboKill', 0.9);
          // (No "Combo Kill!" callout any more: the kill streak tally shows it.)
        }
        // Every enemy dead (tool balls aside; a golem's pieces count).
        if (state.lvl && state.lvl.enemies && !state.lvl.swept && !enemies().some((e) => !isTool(e) && e.hp > 0)) {
          state.lvl.swept = true;
          bonus('All Enemies Vanquished', CONFIG.bonuses.allEnemies);
          // ...in one shot, from the start: One-Hit Wonder.
          if (state.phase === 'shot' && state.shotRec?.cleanStart && state.lvl.enemies >= 2) bonus('One-Hit Wonder', CONFIG.bonuses.oneHitWonder);
        }
      } else if (o.type === 'hurt') {
        if (o.event && card('stoneShoes')) artifactActs('stoneShoes'); // an enemy's hit that barely moved you
        // A punch and the balls' clack (just the punch for a blast); a Rubber's hit is only its own impact, no punch.
        if (o.event && [o.event.a, o.event.b].some((b) => b?.type === 'rubber')) sfx.play('rubberImpact', 1, { pitch: 0.95 + Math.random() * 0.1 });
        else {
          sfx.play('hurt', 1);
          if (o.event) sfx.play('ball', 0.8);
        }
        // Rattle the view: blasts hard, enemy hits by how hard they landed.
        const K = CONFIG.camera;
        rig.shake(o.event ? Math.min(1, K.shakeHit * (0.6 + (o.event.speed ?? 0) / 8)) : K.shakeBlast);
        heroView.flash();
        effects.splat(hero.x, hero.z, hero.vx, hero.vz, CONFIG.effects.metalColor, false, onFloor, wallHit); // ivory, like your chips
        state.ouch = CONFIG.render.heroOuchSeconds;
        floatAt(hero, `-${o.amount}`, 'hurt');
        // Hit by an enemy, you used to lose a share of your gold, part of it
        // scattered around you to win back (red at first, see
        // updateFlyingCoins). Off now (loot.hurtDropsGold): coins are earned,
        // not found. Never from a blast.
        if (CONFIG.loot.hurtDropsGold && o.event && state.gold > 0) {
          const { lost, scattered } = hurtGold(state.gold);
          state.gold -= lost;
          const pieces = Math.min(scattered, CONFIG.loot.hurtCoinsMaxPieces);
          scatterCoins(hero.x, hero.z, 0, [], splitGold(scattered, pieces).map((value) => ({ kind: 'coin', value, hot: CONFIG.loot.hurtCoinRedSeconds + CONFIG.loot.hurtCoinFadeSeconds })));
        }
        if (hero.hp <= 0 && state.phase !== 'down') knockedOut();
      } else if (o.type === 'blocked') {
        sfx.play('shieldBlock', 1);
        floatAt(hero, 'Blocked!', 'gear');
      } else if (o.type === 'immune') {
        floatAt(hero, 'Blast-proof!', 'gear');
        artifactActs('bombSquad');
      }
    }
    for (const src of zaps) zap(src);
  }

  // --- Camera ------------------------------------------------------------------
  /**
   * Drama (design doc: "Close calls and the kill cam"): spot close calls,
   * count down the kill cam, and ease the time scale toward slow motion while
   * either is on. Runs on real time; returns the time scale for this frame.
   */
  /** Hit-stop: freeze the action for a beat on a big hit (the camera keeps moving). */
  /**
   * The kill cam's look-ahead: during your shot, every few frames, run a
   * copy of the world a little way ahead; if a kill is coming within
   * killCutLead, slow time now so the impact plays out in slow motion.
   */
  /**
   * What the camera frames in the enemy turn (design doc: "Camerawork"):
   * during the wait, the enemies about to move; then every ball that's
   * moving (knocked balls, bombs and you included), each kept for
   * enemyLinger after it stops so the view doesn't lurch. Every mover
   * counts, however far (enemies beyond enemyMoveRange don't move), and so
   * do you while they're coming for you. A lit bomb stays framed until it goes
   * off, and its blast for enemyBlastBeat after. With nothing else to show,
   * the closest enemy (with you, if you both fit): there's always an enemy
   * in view on the enemy turn.
   */
  const framed = new Map(); // ball -> real seconds it stays framed
  const blasts = []; // { x, z, left }: bomb blasts kept in frame a beat
  const deaths = []; // { x, z, left }: enemies dying, kept in frame a beat (deathHold)
  const daggers = []; // Rogue's Dagger: { target, left } in flight

  /**
   * Bug Zapper (was Wizard's Staff): lightning jumps from `src` (an enemy you just hit) to every
   * other enemy within reach with nothing solid between: each takes damage
   * (counting as a combo) and is pushed away from it. Zaps don't zap on.
   */
  function zap(src) {
    const K = CONFIG.cards;
    const near = enemies().filter((e) => e !== src && e.hp > 0 && !e.phased && Math.hypot(e.x - src.x, e.z - src.z) <= K.wizardRange && lineClear(level, src, e));
    if (!near.length) return;
    artifactActs('wizardStaff');
    sfx.play('combo', 0.8, { pitch: 1.7 });
    for (const e of near) {
      const d = Math.hypot(e.x - src.x, e.z - src.z) || 1;
      e.vx += ((e.x - src.x) / d) * K.wizardPush;
      e.vz += ((e.z - src.z) / d) * K.wizardPush;
      effects.bolt(src.x, src.z, e.x, e.z);
      handleOutcomes(combat.strike(world, e, K.wizardDamage));
    }
  }

  /** Rogue's Dagger: after a kill, a dagger flies from you at the nearest other enemy you can see. */
  function throwDagger(killed) {
    const seen = enemies().filter((e) => e !== killed && e.hp > 0 && !e.phased && !isTool(e) && canSee(level, e, hero, world.balls, world.statics));
    if (!seen.length) return;
    const dist = (e) => Math.hypot(e.x - hero.x, e.z - hero.z);
    const target = seen.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    const seconds = Math.max(0.12, dist(target) / CONFIG.cards.daggerSpeed);
    daggers.push({ target, left: seconds });
    artifactActs('rogueDagger');
    effects.dagger(hero.x, hero.z, target, seconds);
    sfx.play('ball', 0.5, { pitch: 1.8 });
  }

  /** Daggers in flight land: damage, counted as a combo (a kill they make throws no dagger). */
  function updateDaggers(dt) {
    for (let i = daggers.length - 1; i >= 0; i--) {
      const d = daggers[i];
      if ((d.left -= dt) > 0) continue;
      daggers.splice(i, 1);
      if (d.target.hp <= 0 || !world.balls.includes(d.target)) continue;
      const out = combat.strike(world, d.target, CONFIG.cards.daggerDamage);
      for (const o of out) if (o.type === 'kill') o.byDagger = true;
      handleOutcomes(out);
    }
  }
  function enemyFraming(realDt) {
    const C = CONFIG.camera;
    // Every ball that moves counts, however far off (the camera zooms out as
    // far as it takes): nothing moves unseen. (Enemies farther than
    // enemyMoveRange from you don't move at all.) Knocked back by a hit, you
    // count too, so you stay in the frame with the rest.
    const attackers = new Set(state.moves.filter((m) => (m.kind === 'lunge' && (!m.target || m.target === hero)) || m.hunting).map((m) => m.enemy));
    const counts = () => true;
    const points = [];
    if (state.phase === 'enemyWait') {
      framed.clear();
      for (const m of state.moves) if (m.enemy.hp > 0 && counts(m.enemy)) points.push(m.enemy);
    } else {
      for (const b of world.balls) {
        const litBomb = b.type === 'bomb' && b.fuse != null;
        if (((b.vx !== 0 || b.vz !== 0) && !b.fallen && counts(b)) || litBomb) framed.set(b, C.enemyLinger);
      }
      for (const [b, left] of framed) {
        if (left <= 0 || !world.balls.includes(b)) {
          framed.delete(b);
          continue;
        }
        if (b.vx === 0 && b.vz === 0) framed.set(b, left - realDt);
        points.push(b);
      }
      for (let i = blasts.length - 1; i >= 0; i--) {
        if ((blasts[i].left -= realDt) <= 0) blasts.splice(i, 1);
        else points.push(blasts[i]);
      }
      points.push(...deaths);
    }
    // You, while an enemy is coming for you.
    if (points.length && [...attackers].some((e) => e.hp > 0) && !points.includes(hero)) points.push(hero);
    if (!points.length) {
      const closest = enemies()
        .filter((e) => e.hp > 0 && !isTool(e))
        .reduce((a, e) => (!a || Math.hypot(e.x - hero.x, e.z - hero.z) < Math.hypot(a.x - hero.x, a.z - hero.z) ? e : a), null);
      if (closest) points.push(closest, ...(rig.widthFor([closest, hero]) <= C.enemyMaxWidth ? [hero] : []));
    }
    return points;
  }

  // The jump cut's camera: a perspective view from a spot near the impact
  // (chooseVantage), turning to follow your ball and then the kill.
  const cutCam = new THREE.PerspectiveCamera(CONFIG.camera.killCutFov, 9 / 16, 0.05, 200);
  const cutLook = new THREE.Vector3();
  const faceDir = new THREE.Vector3();
  const BALL_Y = CONFIG.ball.diameter / 2;

  let predictTick = 0;
  function watchForKills() {
    const C = CONFIG.camera;
    if (!C.killCut || state.phase !== 'shot' || state.killCut || hero.inert) return;
    if (++predictTick % C.killCutEvery) return;
    const elastic = card('elasticity') ? { kick: CONFIG.cards.elasticityKick, perBumper: CONFIG.cards.elasticityKicksPerBumper } : null;
    const p = predictKill(world, hero, C.killCutLook, state.kicked, elastic, combat.shotState());
    if (!p || p.t > C.killCutLead) return;
    if (C.killCutWhich === 'combo' && combat.shotKills + p.index < 1) return;
    // Jump cut: to a spot that sees your ball and the impact. With none,
    // no kill cam at all: slow motion on the usual view, unframed, just
    // reads as a glitch. (It keeps looking: a spot may open up as you close in.)
    if (!C.killCutJump) return;
    const toward = { x: rig.toCamera.x, z: rig.toCamera.z };
    const spot = chooseVantage(level, world.balls, hero, { x: p.x, z: p.z }, { x: hero.vx, z: hero.vz }, toward);
    if (!spot) return;
    state.killCut = { target: p.target, x: p.x, z: p.z, at: world.time + p.t, hold: null, cam: spot };
    cutCam.position.set(spot.x, spot.y, spot.z);
    const s = C.killCutLeadShare;
    cutLook.set(hero.x + (p.x - hero.x) * s, BALL_Y, hero.z + (p.z - hero.z) * s);
    cutCam.lookAt(cutLook);
  }

  /** The jump cut's view this frame: on your ball until the kill, then on where it died (the loot bursting). */
  function aimCutCam(realDt) {
    const k = state.killCut;
    const s = CONFIG.camera.killCutLeadShare;
    const on = k.kx != null ? { x: k.kx, z: k.kz } : { x: hero.x + (k.x - hero.x) * s, z: hero.z + (k.z - hero.z) * s };
    const f = 1 - Math.exp(-CONFIG.camera.killCutTrack * realDt);
    cutLook.x += (on.x - cutLook.x) * f;
    cutLook.z += (on.z - cutLook.z) * f;
    cutLook.y = BALL_Y;
    cutCam.lookAt(cutLook);
  }

  function hitStop(seconds) {
    state.hitStop = Math.max(state.hitStop ?? 0, seconds);
  }

  function updateDrama(realDt) {
    const C = CONFIG.camera;
    const live = state.phase === 'shot' || state.phase === 'enemyMove';
    // Your own kill cam (a knockout) runs in the 'down' phase.
    if (state.killCam?.hero && state.phase === 'down') {
      state.killCam.left -= realDt;
      if (state.killCam.left <= 0) state.killCam = null;
    } else if (state.killCam) {
      state.killCam.left -= realDt;
      if (state.killCam.left <= 0 || !live) state.killCam = null;
    }
    // The kill cam's slow motion: from just before a predicted kill until
    // killCutHold after it (or a moment past when it was due, if it never came).
    if (state.killCut) {
      const k = state.killCut;
      if (!live) state.killCut = null;
      else if (k.hold != null) {
        k.hold -= realDt;
        if (k.hold <= 0) state.killCut = null;
      } else if (world.time > k.at + 0.3) state.killCut = null;
    }
    // A close call: you and an enemy about to meet (whichever is moving).
    let best = null;
    if (C.closeCalls && live && !hero.phased) {
      for (const e of enemies()) {
        if (e.hp <= 0 || e.phased || isTool(e)) continue;
        const dx = e.x - hero.x;
        const dz = e.z - hero.z;
        const d = Math.hypot(dx, dz);
        const gap = d - hero.radius - e.radius;
        const closing = ((hero.vx - e.vx) * dx + (hero.vz - e.vz) * dz) / (d || 1);
        if (gap > C.closeGap || closing < C.closeMinSpeed || gap / closing > C.closeTime) continue;
        if (!best || gap / closing < best.t) best = { enemy: e, t: gap / closing };
      }
    }
    if (best) state.closeCall = { enemy: best.enemy, left: C.closeHold };
    else if (state.closeCall) {
      state.closeCall.left -= realDt;
      if (state.closeCall.left <= 0 || !live) state.closeCall = null;
    }
    // (Your own kill cam at a knockout runs at full speed.)
    const target = state.killCut || (state.killCam && !state.killCam.hero) ? C.killSlow : state.closeCall ? C.closeSlow : 1;
    state.timeScale = (state.timeScale ?? 1) + (target - (state.timeScale ?? 1)) * (1 - Math.exp(-C.timeEaseRate * realDt));
    if (Math.abs(state.timeScale - 1) < 0.01 && target === 1) state.timeScale = 1;
    if (state.hitStop > 0) {
      state.hitStop -= realDt;
      return 0;
    }
    return state.timeScale;
  }

  // --- Debug overlay -----------------------------------------------------------
  // Performance readout: press p.
  const perfView = document.createElement('pre');
  perfView.className = 'perf';
  perfView.hidden = true;
  container.appendChild(perfView);

  /** Skip to the next level (n, or a tap on the gold counter); not mid-death or between levels. */
  function skipLevel() {
    if (['won', 'pick', 'exiting', 'down', 'score', 'shop'].includes(state.phase)) return;
    loadLevel(levelIndex + 1);
    levelBanner();
  }
  container.querySelector('.hud-left').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault(); // no text selection
    skipLevel(); // one tap (three quick ones made a phone browser zoom in)
  });

  const debug = document.createElement('pre');
  debug.className = 'debug';
  debug.hidden = !new URLSearchParams(location.search).has('debug');
  container.appendChild(debug);

  // Away from the game (another window or tab): pause until you click back
  // in, so nothing happens unseen (and the frame after a long gap can't jolt
  // anything). An aim in progress is cancelled.
  function pauseAway() {
    if (document.body.classList.contains('editing')) return;
    cancelAim();
    hud.pause();
  }
  window.addEventListener('blur', pauseAway);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseAway();
  });

  window.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('editing')) return; // the level editor has the keyboard
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return; // typing (a bug report)
    if (e.key === 'd' || e.key === '`') debug.hidden = !debug.hidden;
    if (e.key === 'p') perfView.hidden = !perfView.hidden;
    if (e.key === 'Escape') cancelAim();
    // While aiming, the left and right arrows turn the aim by a hair (aim.nudgeDeg).
    if (state.aiming && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const a = THREE.MathUtils.degToRad(CONFIG.aim.nudgeDeg) * (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? CONFIG.aim.fineAim : 1);
      const vx = aimPx.x - aimPx.pressX;
      const vy = aimPx.y - aimPx.pressY;
      aimPx.x = aimPx.pressX + vx * Math.cos(a) - vy * Math.sin(a);
      aimPx.y = aimPx.pressY + vx * Math.sin(a) + vy * Math.cos(a);
      pointAt(groundPlane, aimPx.x, aimPx.y, state.pointer, aimCamera);
    }
    if (e.key === 'r' && state.phase === 'aim' && !state.aiming) respawn();
    if (e.key === 'n') skipLevel();
  });

  // --- Layout ------------------------------------------------------------------
  // The column is sized in CSS (portrait aspect, capped at the window width);
  // the renderer follows the container's real size, so it self-corrects even
  // if the page is resized without a window resize event.
  container.style.setProperty('--max-aspect', CONFIG.render.maxAspect);
  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    setStrokeView(w, h);
    bloom.setSize(w, h);
    rig.setAspect(w / h);
    // killCutFov is the angle across the screen: the vertical one follows from the shape.
    const across = THREE.MathUtils.degToRad(CONFIG.camera.killCutFov);
    viewCam.setAspect(w / h);
    cutCam.aspect = w / h;
    cutCam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / Math.min(1, w / h)));
    cutCam.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  // --- Loop --------------------------------------------------------------------
  let acc = 0;
  let last = performance.now();
  let fps = 60;

  /** Frame-rate bookkeeping, the adaptive resolution, and the perf readout. */
  function trackPerf(realDt, jsMs) {
    const R = CONFIG.render;
    perf.frames++;
    perf.time += realDt;
    perf.clock += realDt;
    perf.js += jsMs;
    perf.worst = Math.max(perf.worst, realDt);
    if (perf.time < R.adaptiveSeconds) return;
    const rate = perf.frames / perf.time;
    if (perf.settle > 0) perf.settle--;
    else if (R.adaptive && rate < R.adaptiveMinFps && perf.ratio > R.minPixelRatio && !document.hidden) {
      // (Stepped up a moment ago and too slow already: that was too sharp for this device, so stay below it.)
      if (perf.clock - perf.lastUp < R.adaptiveUpRetreat) perf.best = Math.max(R.minPixelRatio, perf.ratio - R.adaptiveStep);
      perf.ratio = Math.max(R.minPixelRatio, perf.ratio - R.adaptiveStep);
      perf.lastDown = perf.clock;
      perf.resize = true;
    } else if (R.adaptive && rate >= R.adaptiveUpFps && perf.ratio < perf.best && perf.clock - perf.lastDown >= R.adaptiveUpWait && !document.hidden) {
      // Smooth again: sharpen back up a step.
      perf.ratio = Math.min(perf.best, perf.ratio + R.adaptiveStep);
      perf.lastUp = perf.clock;
      perf.resize = true;
    }
    if (!perfView.hidden) {
      const c = renderer.domElement;
      perfView.textContent = [
        `${rate.toFixed(0)} fps  worst ${(perf.worst * 1000).toFixed(0)} ms`,
        `script ${(perf.js / perf.frames).toFixed(1)} ms/frame`,
        `res ×${perf.ratio.toFixed(2)}  ${c.width}×${c.height}`,
        `draws ${renderer.info.render.calls}  tris ${(renderer.info.render.triangles / 1000).toFixed(0)}k`,
      ].join('\n');
    }
    perf.frames = 0;
    perf.time = 0;
    perf.js = 0;
    perf.worst = 0;
  }

  /**
   * Rolling: every moving ball rolls audibly (a Brute with its own heavier
   * loop), louder the faster it goes, and only near your ball: one far off
   * can't be heard. A creeping Sticky Icky doesn't roll: it squelches, one
   * goop sound per heave of its creep.
   */
  const rollTargets = [];
  function updateSounds(dt) {
    const A = CONFIG.audio;
    rollTargets.length = 0;
    // A dialog (an artifact, a card) holds the game: the rolling stops at once.
    if (hud.paused) {
      sfx.roll(rollTargets, Infinity);
      return;
    }
    {
      for (const b of world.balls) {
        if (b.dead) continue;
        if (b.crawl) {
          const beat = Math.floor(b.crawl.t * b.crawl.hz);
          if (beat !== b.crawl.beat) {
            b.crawl.beat = beat;
            sfx.play('goop', 0.6 * nearYou(b), { pitch: 0.92 + Math.random() * 0.16 });
          }
          continue;
        }
        const speed = Math.hypot(b.vx, b.vz);
        if (speed < 0.02) continue;
        const gain = Math.min(1, speed / A.rollFullSpeed) * nearYou(b);
        // On ice, anyone's roll turns to the ice loop (a crossfade: each has
        // its own voice); an Ice ball always rolls on it (it's made of ice,
        // and the puddle under it can lag a moment behind).
        const onIce = b.type === 'ice' || ice.get(`${Math.floor(b.x)},${Math.floor(b.z)}`)?.kind === 'ice';
        if (gain > 0) rollTargets.push(onIce ? { key: iceKey(b), name: 'rollIce', gain } : { key: b, name: (themeOf(level.theme).ground === 'dirt' ? ['rollDirt', 'rollDirtBrute'] : ['roll', 'rollBrute'])[b.type === 'brute' ? 1 : 0], gain });
      }
    }
    sfx.roll(rollTargets, dt);
  }
  /** 1 within audio.rollNear tiles of your ball, fading to 0 at rollFar. */
  const iceKeys = new WeakMap();
  /** A ball's second rolling voice, for ice. */
  function iceKey(b) {
    let k = iceKeys.get(b);
    if (!k) iceKeys.set(b, (k = {}));
    return k;
  }
  function nearYou(b) {
    const A = CONFIG.audio;
    const d = Math.hypot(b.x - hero.x, b.z - hero.z);
    return Math.max(0, Math.min(1, (A.rollFar - d) / (A.rollFar - A.rollNear)));
  }

  /**
   * An enemy that becomes aware of you (its "!" comes up) makes a sound:
   * goblins have theirs; the others stay silent for now. Only when it has
   * lost sight of you for a while first (audio.awareRearmSeconds), so a
   * line of sight flickering past balls mid-shot doesn't set it off again.
   */
  const AWARE_SOUND = { goblin: ['goblinAware', 1], sticky: ['ickyAware', 0.7], ice: ['iceAware', 0.55], brute: ['bruteAware', 0.9], rubber: ['rubberAware', 0.5] };
  // A species' own cry when wounded (over the punch) and when it dies (in
  // place of the synthesized kill); [sound, volume].
  const WOUND_SOUND = { goblin: ['goblinHit', 0.8], brute: ['bruteHit', 0.75], sticky: ['ickyHit', 0.8], rubber: ['rubberHit', 0.5] };
  const DEATH_SOUND = { goblin: ['goblinDeath', 0.9], brute: ['bruteDeath', 1], sticky: ['ickyDeath', 1], rubber: ['rubberDeath', 0.9] };
  // A species' own impact, in place of the punch, when it's struck (its cry still stacks on top); [sound, volume].
  const IMPACT_SOUND = { rubber: ['rubberImpact', 1] }; // (its files raised 3 dB: a short thump that the ouch drowned out)
  const cryOf = (table, enemy) => table[enemy.type ?? 'goblin'];
  function noticeYou(enemy, aware) {
    if (aware === !!enemy.aware) return;
    enemy.aware = aware;
    if (!aware) {
      enemy.lostSight = world.time;
      // Its "!" turns to a "?" for a second, then fades; but not for an enemy
      // rolling about in your turn (knocked by your shot), where sight comes
      // and goes as it tumbles.
      const tumbling = (enemy.vx !== 0 || enemy.vz !== 0) && (state.phase === 'shot' || state.phase === 'aim');
      if (!tumbling) overlay.lostSight(enemy);
      return;
    }
    // It hops once in place every time it spots you (out of sight and back
    // in counts again), so you notice who just saw you; a glimpse lost and
    // regained within enemyHopRearm (sight flickering at a corner) doesn't.
    if (world.time - (enemy.lostSight ?? -Infinity) >= CONFIG.render.enemyHopRearm) enemyViews.get(enemy)?.hop();
    if (world.time - (enemy.lostSight ?? -Infinity) < CONFIG.audio.awareRearmSeconds) return;
    // Each species its own cry (others silent for now); the levels even out the recordings.
    const cry = AWARE_SOUND[enemy.type ?? 'goblin'];
    if (cry) sfx.play(cry[0], cry[1], { pitch: 0.95 + Math.random() * 0.1, minInterval: CONFIG.audio.awareMinInterval });
  }

  function frame(now) {
    // The level editor covers the game: stop simulating and drawing it
    // meanwhile (rendering the 3D board unseen behind the editor cost a phone
    // its whole GPU budget, and could bring the page down).
    if (document.body.classList.contains('editing')) {
      sfx.roll([], Math.min(0.25, (now - last) / 1000)); // the board's rolling fades out
      last = now;
      requestAnimationFrame(frame);
      return;
    }
    const frameStart = performance.now();
    // Paused (a card is open): time stands still, but the scene keeps drawing.
    // (Never backwards: the first frame's own time can be from before `last` was
    // read, and a slow load made that seconds: walls stayed faded at the start.)
    const realDtRaw = Math.max(0, now - last) / 1000;
    const realDt = hud.paused ? 0 : Math.min(0.25, realDtRaw);
    last = now;
    fps += (1 / Math.max(realDt, 1e-3) - fps) * 0.05;
    // Slow motion (close calls and the kill cam): game time runs at
    // state.timeScale; the camera keeps real time so it stays smooth.
    watchForKills();
    const dt = realDt * updateDrama(realDt);
    for (let i = deaths.length - 1; i >= 0; i--) if ((deaths[i].left -= realDt) <= 0) deaths.splice(i, 1);
    // Faces turn to the active camera: the kill cam's while it's on. Along
    // its view direction (not toward its position from each ball): a face
    // sprite always lies flat to the screen, so only then does it sit flat
    // on its ball, instead of tilting into the sphere off the middle of a
    // wide close view.
    if (state.killCut?.cam) setFaceView(cutCam.getWorldDirection(faceDir).negate());
    else setFaceView(viewCam.camera.getWorldDirection(faceDir).negate());

    const step = CONFIG.physics.step;
    acc += dt;
    let steps = 0;
    while (acc >= step && steps < CONFIG.physics.maxStepsPerFrame) {
      watchDodges();
      // Stone Shoes: heavy while the enemies move, so their hits barely shift you.
      // An unbroken shield does too: the hit it blocks doesn't knock you back.
      hero.mass = (card('stoneShoes') || hero.shield) && (state.phase === 'enemyMove' || state.phase === 'enemyWait') ? CONFIG.cards.stoneShoesMass : undefined;
      stepWorld(world, step);
      handleFalls();
      if (hero.inert) {
        jiggleSkull(step);
        bleedSkull();
      }
      stepIce(world, level, ice, state.move ?? 0);
      // Which balls are sliding on ice (their faces stop rolling: faces.js).
      for (const b of world.balls) b.onIce = ice.get(`${Math.floor(b.x)},${Math.floor(b.z)}`)?.kind === 'ice';
      if (state.phase === 'shot' || state.phase === 'enemyMove') tickBombs(step);
      if (state.phase === 'enemyMove') triggerJekylls(step);
      looks.noteHits(world.events, hasFace);
      rollGold(step);
      dampStalls(step);
      if (['exiting', 'score', 'shop', 'won'].includes(state.phase)) {
        // Beaming out, and after (the scorecard, the peddler): the other
        // balls roll on, but nothing happens to you and nothing counts.
        world.events.length = 0;
        acc -= step;
        steps++;
        continue;
      }
      // Both read this step's events before handleEvents clears them.
      const outcomes = combat.resolve(world, hero);
      strikeGold();
      const objectOutcomes = resolveObjects(world, hero, Math.random, { heroBarrelHits: card('barrelOfFun') ? 1 : CONFIG.objects.barrelHits });
      // Rubber enemies: your ball comes off them at double speed, and they off you.
      const R = CONFIG.enemy.types.rubber;
      applyRubberRebound(world, hero, R.rebound, R.maxRebound);
      // Barrels kick every ball on like pinball bumpers; with Elasticity,
      // barrels, chests and enemies kick your ball, harder.
      if (applyBumperKicks(world, state.kicked, CONFIG.aim.maxLaunchSpeed, card('elasticity') ? { ball: hero, kick: CONFIG.cards.elasticityKick, perBumper: CONFIG.cards.elasticityKicksPerBumper } : null)) artifactActs('elasticity');
      if (state.phase === 'shot' && world.events.some((ev) => ev.ball === hero || ev.a === hero || ev.b === hero)) {
        // (Through a portal: where it went in and where it came out, as the preview has it.)
        const jump = world.events.find((ev) => ev.type === 'portal' && ev.ball === hero);
        if (jump) state.contacts?.push({ x: jump.from.x, z: jump.from.z }, { x: jump.to.x, z: jump.to.z });
        if (!jump || world.events.some((ev) => ev.type !== 'portal' && (ev.ball === hero || ev.a === hero || ev.b === hero))) state.contacts?.push({ x: hero.x, z: hero.z });
      }
      handleEvents(outcomes, objectOutcomes);
      checkPickups();
      checkDoors();
      if (state.phase !== 'down' && state.phase !== 'won' && state.phase !== 'pick' && state.phase !== 'exiting' && state.phase !== 'score' && state.phase !== 'shop' && tileAt(level, Math.floor(hero.x), Math.floor(hero.z)) === 'exit') {
        reachExit();
        break;
      }
      acc -= step;
      steps++;
    }
    if (steps === CONFIG.physics.maxStepsPerFrame) acc = 0;

    if (state.phase === 'exiting') updateExit(dt);
    updateSounds(Math.min(0.25, realDtRaw));
    switch (state.phase) {
      case 'shot':
        // Your shot came to rest: lit bombs go off first, and the shot
        // carries on (their blast counts toward it) until everything settles.
        if (isAtRest(world) && (bombsPending() || daggers.length || deaths.length)) break; // and daggers land, and the dying finish
        if (isAtRest(world)) {
          checkShotPath();
          endMoveForGold();
          // A sword breaks as the shot in which it hit an enemy comes to rest.
          if (endSwordShot(hero)) {
            overlay.float('Sword broke!', hero.x, hero.z, hero.radius * 2 + 1, 'gear', heroFollow());
            sfx.play('swordBreak', 0.9);
          }
          // Any kill earns a bonus turn, as a pot does in pool: the enemy
          // phase is skipped and you shoot again. Kills only (trick shots
          // earned one too, until your call); one bonus turn however many,
          // and the callout doesn't say why.
          if (combat.shotKills >= 1) {
            // An enraged Jekyll still gets its attack first (it would
            // otherwise sit angry through your bonus turns): only it moves,
            // then your bonus turn. Its kills aren't yours.
            if (enemies().some((e) => e.type === 'jekyll' && e.enraged && e.hp > 0)) startEnemyPhase({ jekyllsOnly: true, bonus: true });
            else {
              state.phase = 'aim';
              newRound();
              shootAgain();
            }
          } else {
            endStreak(); // a shot with no kill: the enemies get a move
            startEnemyPhase();
          }
        }
        break;
      case 'enemyWait':
        // The camera travels to the enemy first (or gives up after
        // enemyTurnMaxWait); then its red ring (and "!", for a lunge) stays
        // on screen for its telegraph before it moves.
        state.waited += dt;
        if ((rig.settled && fitOver <= 1) || state.waited >= CONFIG.enemy.enemyTurnMaxWait) state.timer -= dt; // every mover truly on screen
        if (state.timer <= 0) launchEnemies();
        break;
      case 'enemyMove':
        // (And a bomb's blast gets its beat on screen before your turn comes.)
        // (Nor before a Jekyll woken in this move has struck: triggerJekylls.)
        const jekyllsWaking = enemies().some((e) => e.type === 'jekyll' && e.enraged && e.hp > 0 && world.balls.includes(e));
        if (isAtRest(world) && !bombsPending() && !blasts.length && !deaths.length && !jekyllsWaking) {
          state.moves = [];
          endMoveForGold();
          // The domino: a Jekyll woken in this move (struck by another
          // enemy) strikes at once, in a move of its own, before your turn.
          if (enemies().some((e) => e.type === 'jekyll' && e.enraged && e.hp > 0)) {
            startEnemyPhase({ jekyllsOnly: true, bonus: state.bonusAfter, chained: true });
            break;
          }
          state.phase = 'aim';
          newRound();
          state.returnBoost = CONFIG.camera.returnBoostSeconds; // back to you
          rig.startTrip(CONFIG.camera.returnTripSeconds); // one eased trip
          if (state.bonusAfter) shootAgain(); // the Jekylls had their attack: now your bonus turn
          state.bonusAfter = false;
        }
        break;
      case 'down': {
        // "You Died!" about halfway through the roll; you come back once it
        // has been up for deathScreenSeconds and the skull has stopped (or
        // the longest roll allowed is over).
        state.downTime += dt;
        // (Fallen in a pit: give the fall a moment to play.)
        const resting = speedOf(hero) <= CONFIG.physics.stopThreshold && (!state.fellIn || state.downTime >= CONFIG.render.fallSeconds);
        const stopped = resting || state.downTime >= CONFIG.hero.skullRollMaxSeconds;
        if (!state.deathShown) {
          if (state.downTime >= state.deathAt || stopped) showDeathScreen();
        } else if ((state.timer -= dt) <= 0 && stopped && !state.offering) {
          // Your last life: offer to pay to play on before the game is over.
          if (state.lives <= 1) offerContinue();
          else afterKnockout();
        }
        break;
      }
      case 'won':
        state.timer -= dt;
        if (state.timer <= 0) newRun();
        break;
    }

    let seePath = null;
    let fitPoints = null;
    if (state.aiming) {
      edgePush(realDt);
      const shot = aimShot();
      state.shownShot = shot; // what release will fire
      const others = world.balls.filter((b) => b !== hero);
      const preview = shot.cancel ? null : previewPath(level, hero, shot.dirX, shot.dirZ, shot.speed, others, world.statics, {
            kick: card('elasticity') ? CONFIG.cards.elasticityKick : 0,
            barrelHits: card('barrelOfFun') ? 1 : CONFIG.objects.barrelHits,
            ice,
            move: (state.move ?? 0) + 1,
            items: world.items,
            keys: state.keys,
            noKeys: card('locksmith'),
          });
      aimView.show(hero, shot, preview, { from: press, to: state.pointer }, dt);
      state.shownPreview = preview; // debugging: the path the preview showed
      aimHistory.push({ t: performance.now(), x: aimPx.x, y: aimPx.y, fx: aimPx.lastX, fy: aimPx.lastY, shot, preview });
      while (aimHistory.length > 2 && performance.now() - aimHistory[1].t > Math.max(CONFIG.aim.liftGuardMs * 3, CONFIG.bugReport.aimMs)) aimHistory.shift();
      // Walls turn see-through along the hero's whole line (on through the
      // split); the camera fits all of it, the other ball's line too.
      seePath = preview ? [...preview.points, ...(preview.split?.hero?.points ?? [])] : null;
      fitPoints = seePath && [...seePath, ...(preview.split?.other?.points ?? [])];
    } else if (state.phase === 'aim') {
      // Your turn's green ring waits until the camera has come to rest on you
      // (then stays for the rest of the turn).
      if (!state.ringReady && rig.settled && rig.tripProgress == null) state.ringReady = true;
      if (state.ringReady) aimView.showTurn(hero, dt);
      else aimView.hide();
    } else {
      state.ringReady = false;
      aimView.hide();
    }
    // While you aim, walls in front of your ball and aim path turn see-through.
    if (!(viewCam.blend > 0 && !state.aiming)) setSeeThrough(hero, seePath, viewCam.camera.getWorldDirection(viewDir), dt); // (pushed in, it does its own)

    // Red rings under every enemy moving this round, from the telegraph until
    // the moves end (when enemy.turnRings is on).
    const ringed = new Set(CONFIG.enemy.turnRings && (state.phase === 'enemyWait' || state.phase === 'enemyMove') ? state.moves.map((m) => m.enemy) : []);
    for (const enemy of ringed) {
      if (enemy.hp <= 0) continue;
      if (!actorRings.has(enemy)) {
        const ring = createTurnRing(CONFIG.colors.enemyTurnRing);
        scene.add(ring.object);
        actorRings.set(enemy, ring);
      }
      // Grown with the zoom so they keep their size on screen when the camera pulls out.
      actorRings.get(enemy).object.scale.setScalar(Math.max(1, rig.viewWidth / CONFIG.camera.baseViewWidth));
      actorRings.get(enemy).show(enemy, dt);
    }
    for (const [enemy, ring] of actorRings) {
      if (ringed.has(enemy) && enemy.hp > 0) continue;
      scene.remove(ring.object);
      disposeTree(ring.object);
      actorRings.delete(enemy);
    }

    // Face: ouch just after a hit (and while down), worried through the enemy
    // turn, determined while you aim and while your shot rolls, confident otherwise.
    state.ouch = Math.max(0, state.ouch - dt);
    const enemyTurn = state.phase === 'enemyWait' || state.phase === 'enemyMove';
    heroView.setExpression(
      state.phase === 'down'
        ? 'dead'
        : state.ouch > 0
        ? 'ouch'
        : enemyTurn
          ? 'worried'
          : state.aiming || state.phase === 'shot'
            ? 'determined'
            : 'confident',
    );
    heroView.update(dt);
    objectsView.update(dt);
    updateDaggers(dt);
    effects.update(dt, renderer.getDrawingBufferSize(bufSize).y / (2 * viewCam.halfHeight));
    trails.update(world.balls, dt, !!(state.killCam || state.killCut)); // (none during a kill cam)
    iceView.update(ice, state.move ?? 0, dt);
    doorsView.update(dt);
    // Nothing in front of your knocked-out skull hides it in its close-up.
    const skullShot = state.phase === 'down' && hero.inert;
    objectsView.fadeObjects(hero, { aiming: state.aiming, skull: skullShot }, dt);
    for (const [enemy, view] of enemyViews) {
      const reach = enemy.radius + hero.radius + 0.05;
      view.fadeFront(skullShot && enemy.z > hero.z && enemy.z - hero.z < CONFIG.objects.frontFadeDepth + reach && Math.abs(enemy.x - hero.x) < reach);
    }
    itemsView.sync(world.items);
    updateFlyingCoins(dt);
    updateCardPicks(dt);
    pullCoins(dt);
    itemsView.update(dt, rig.viewWidth / CONFIG.camera.baseViewWidth);
    heldGear.update(realDt, viewCam.camera);
    tickLevelView(dt);
    for (const [enemy, view] of enemyViews) {
      view.update(dt);
      if (view.gone) {
        scene.remove(view.object);
        view.dispose();
        disposeTree(view.object);
        enemyViews.delete(enemy);
      }
    }

    // "!" over every enemy that can see you right now, even mid-shot. An
    // enemy that has already hit you this enemy move is spent: it calms down
    // and shows no "!" until everything rests, so the balls still rolling at
    // you that can hurt you stand out.
    const enemyMove = state.phase === 'enemyWait' || state.phase === 'enemyMove';
    const lungers = new Set(enemyMove ? state.moves.filter((m) => m.kind === 'lunge').map((m) => m.enemy) : []);
    for (const enemy of enemies()) {
      if (isTool(enemy)) continue; // tool balls never watch or attack, so no "!"
      if (hero.inert || ['exiting', 'score', 'shop', 'won'].includes(state.phase)) {
        // You're knocked out, or gone down the stairs: every enemy turns passive. Calm, no "!" (Jekylls
        // cool off too), but its eyes follow your rolling skull.
        enemy.watching = hero;
        enemy.enraged = false;
        enemy.aware = false; // quietly (no "?"): you're out of it, not out of sight
        overlay.setAlert(enemy, false, false);
        enemyViews.get(enemy)?.setAngry(false);
        continue;
      }
      if (enemy.type === 'jekyll') {
        // Calm and blind to you until provoked; enraged, it shows it (whoever it'll go for).
        // Once its attack connects (you or an enemy), it's spent and calm again.
        const lunging = lungers.has(enemy) && !combat.hasHitHero(enemy);
        const on = enemy.enraged || lunging;
        enemy.jekyllAttack = lunging && !enemy.enraged && enemyMove; // its lunge: red, glowing, yellow-eyed
        enemy.watching = on ? (jekyllTarget(enemy) ?? null) : null;
        overlay.setAlert(enemy, on, lunging);
        enemyViews.get(enemy)?.setAngry(on);
        continue;
      }
      // An enemy that has already hit you this enemy move is spent: no "!"
      // until everything rests (so the balls still rolling at you stand
      // out), but it stays angry for the rest of its turn, even knocked back.
      if (enemyMove && combat.hasHitHero(enemy)) {
        enemy.watching = hero;
        overlay.setAlert(enemy, false, false);
        enemyViews.get(enemy)?.setAngry(true);
        continue;
      }
      const lunging = lungers.has(enemy);
      enemy.lunging = lunging && enemyMove; // (a ghost grins as it comes at you)
      const aware = lunging || canSee(level, enemy, hero, world.balls, world.statics);
      if (aware && state.lvl && state.phase !== 'exiting' && state.phase !== 'score') state.lvl.seen = true; // spotted: no "Never seen" bonus
      enemy.watching = aware ? hero : null;
      noticeYou(enemy, aware);
      overlay.setAlert(enemy, aware, lunging);
      enemyViews.get(enemy)?.setAngry(aware);
    }

    updateLooks(dt, enemyMove);

    if (state.aiming) {
      // Aiming: zoom out with shot power, anchored on the ball.
      const fill = aimShot().fill;
      // From the baseline zoom at most: a press made while the view was
      // still wide (the enemy turn's framing, or the trip back to you) used
      // to keep that width for the whole aim (your friend's Ice Hockey
      // screenshot: everything tiny); now it eases in to the baseline.
      const from = Math.min(rig.aimStartWidth, CONFIG.camera.baseViewWidth);
      // Out with shot power, and always far enough to show the whole path.
      const byPower = from + (Math.max(from, CONFIG.camera.aimMaxWidth) - from) * fill;
      // Wide enough for the whole preview: as the flat rig judges it, and as
      // the real (perspective) camera shows it, so a line running down the
      // screen never runs off the bottom.
      let want = Math.max(byPower, fitPoints ? rig.aimFitWidth(hero, fitPoints) : 0);
      if (fitPoints) want = Math.max(want, rig.viewWidth * aimOverflow(fitPoints));
      rig.aimZoom(hero, Math.min(CONFIG.camera.aimFitMax, want), realDt);
    } else if (state.panned && state.phase !== 'aim') {
      state.panned = false; // you shot (or the turn moved on): follow the play again
    } else if (state.panned) {
      // Looking around the map (a drag off the ball): hold the view where you left it.
    } else {
      // Closeness (design doc: "Camerawork"): the camera stays on you.
      const C = CONFIG.camera;
      const boost = state.returnBoost > 0 ? C.returnBoost : 1;
      if (state.phase === 'down') {
        // Knocked out: closing in on your skull as it slows, ending with it
        // filling skullFill of the view.
        const tightest = (2 * hero.radius) / C.skullFill;
        // First the kill cam: tight on the skull, in slow motion.
        if (state.killCam?.hero) rig.focus(hero, C.killWidth, realDt, C.closeZoomRate);
        else rig.focus(hero, tightest + speedOf(hero) * C.skullSpeedWidth, realDt, C.skullZoomRate);
      } else if (state.phase === 'aim') {
        // Your turn, at rest: on your ball at the baseline zoom
        // (baseViewWidth; no zooming in on you); aiming zooms out from here
        // with power.
        rig.focus(hero, C.baseViewWidth, realDt, C.restZoomRate, boost); // back to you: a trip (startTrip) first
      } else {
        const fast = Math.min(1, speedOf(hero) / CONFIG.aim.maxLaunchSpeed);
        const tight = C.baseViewWidth; // the baseline: shots and the enemy turn widen from it and come back to it
        const enemyTurn = state.phase === 'enemyWait' || state.phase === 'enemyMove';
        if (state.killCam && !enemyTurn) {
          // Kill cam: tight on the kill (and you, if you're close by).
          const k = state.killCam;
          const d = Math.hypot(hero.x - k.x, hero.z - k.z);
          const near = d < C.killWidth * 1.2;
          rig.focus(near ? { x: (hero.x + k.x) / 2, z: (hero.z + k.z) / 2 } : k, Math.max(C.killWidth, near ? d * 1.3 + 1.2 : 0), realDt, C.closeZoomRate);
        } else if (state.closeCall && !world.balls.some((b) => b !== hero && b !== state.closeCall.enemy && !b.fallen && (b.vx !== 0 || b.vz !== 0))) {
          // Close call: tight on you and the enemy you're closing on, but
          // only while nothing else is moving: with other balls rolling, the
          // usual framing below keeps them in view (your report: closing in
          // on your slowing ball hid two balls colliding elsewhere).
          const e = state.closeCall.enemy;
          const d = Math.hypot(hero.x - e.x, hero.z - e.z);
          rig.focus({ x: (hero.x + e.x) / 2, z: (hero.z + e.z) / 2 }, Math.max(C.closeWidth, d * 1.3 + 1.2), realDt, C.closeZoomRate);
        } else if (enemyTurn) {
          // The enemy turn: frame what's moving (enemyFraming), as tight as
          // it can; nothing moving, back to you.
          const points = enemyFraming(realDt);
          state.framePoints = points; // debugging: what the camera is fitting
          if (points.length) rig.frame(points, Math.max(tight, enemyFit(points, realDt)), realDt, 1, C.enemyMaxWidth);
          else rig.focus(hero, tight, realDt, C.restZoomRate);
        } else {
          // Your shot (and the rest): centred on you, widening (fast) to keep
          // every moving ball in view, narrowing (slowly) after; speed pulls
          // it out a little too.
          const points = [...world.balls.filter((b) => b !== hero && (b.vx !== 0 || b.vz !== 0) && !b.fallen), ...deaths];
          state.framePoints = points; // debugging: what the camera is fitting
          // (From when you've slowed below camera.slowFrameSpeed, not only once
          // you've stopped: centred on your slowing ball, the view narrowed and
          // left two balls colliding elsewhere off screen, your report.)
          if (points.length && speedOf(hero) <= C.slowFrameSpeed) {
            // You've stopped but something you knocked is still going (an
            // Ice ball sliding away): frame what's moving, with you when it
            // all fits, else just the movers, so nothing rolls on unseen.
            // Never wider than maxFrameWidth: framing every mover (up to
            // enemyMaxWidth, 60 tiles) pulled the view out past the whole
            // level when something rolled on far away. So: you and the
            // movers nearest you, as many as fit; if none fits with you,
            // the nearest alone.
            const near = [...points].sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z));
            let pts = [hero];
            for (const p of near) {
              if (rig.widthFor([...pts, p]) > C.maxFrameWidth) break;
              pts.push(p);
            }
            if (pts.length === 1) pts = [near[0]];
            state.framePoints = pts;
            rig.frame(pts, Math.min(C.maxFrameWidth, Math.max(tight, enemyFit(pts, realDt))), realDt, 1, C.maxFrameWidth);
          } else rig.follow(hero, points, tight + (C.maxViewWidth - tight) * fast, C.maxFrameWidth, realDt, C.followZoomOutRate);
        }
      }
      if (state.returnBoost > 0) state.returnBoost = rig.settled ? 0 : state.returnBoost - dt;
    }
    rig.updateShake(realDt);
    lighting.update(realDt, hero, world.balls, world.statics, level.exits, level.lavas ?? [], world.items);
    // The kill cam's jump cut renders from its own camera; the HP bars and
    // labels (placed for the usual camera) hide meanwhile.
    const cutting = !!state.killCut?.cam;
    container.classList.toggle('kill-cut', cutting);
    lighting.setCut(cutting);
    if (cutting) aimCutCam(realDt);
    // The view: pushed in behind your ball while your shot rolls, high otherwise.
    viewCam.update(chaseOn && state.phase === 'shot' && !hero.inert, hero, rig, realDt, !(state.phase === 'enemyWait' || state.phase === 'enemyMove'));
    if (viewCam.blend > 0 && !state.aiming) setSeeThrough(hero, [], viewCam.camera.getWorldDirection(viewDir), realDt); // walls between it and your ball fade
    const view = cutting ? cutCam : viewCam.camera;
    // The shop covers the whole board (opaque, once it has faded in): don't
    // draw the board under it, so only the shop's scene (and the closer
    // look's) uses the GPU meanwhile.
    state.shopFor = state.phase === 'shop' ? (state.shopFor ?? 0) + realDtRaw : 0;
    const beyond = themeOf(level.theme);
    if (beyond.dimBackground) {
      // What lies past the level darkens with the room. (The bloom's output
      // pass encodes the clear colour a second time, so it's undone here.)
      backdrop.set(beyond.background).multiplyScalar(lighting.level);
      if (bloom.on) backdrop.convertSRGBToLinear();
      renderer.setClearColor(backdrop);
    }
    if (perf.resize) {
      // A new resolution (trackPerf) wipes the canvas, so it waits for the
      // next picture: changed after drawing, it flashed black for a frame.
      perf.resize = false;
      renderer.setPixelRatio(perf.ratio);
      resize();
    }
    if (state.shopFor < 0.5) bloom.render(view);
    overlay.setCamera(view); // your sword and shield stay beside you in the cut
    overlay.update();
    trackPerf(Math.min(0.25, realDtRaw), performance.now() - frameStart);
    hud.setGold(state.gold);
    hud.setKeys(state.keys);
    hud.setCards(state.cards);
    hud.setDanger(hero.hp > 0 && hero.hp <= CONFIG.render.dangerHp && hero.maxHp > CONFIG.render.dangerHp && state.phase !== 'down');
    // Whose turn it is, always shown: yours while you aim and your shot rolls,
    // the enemies' from the first enemy move until it's back to you.
    // (Not during your death scene: no "Enemy Turn" label pops up then.)
    if (state.phase !== 'down') hud.setTurn(['enemyWait', 'enemyMove'].includes(state.phase) ? 'enemy' : 'player');
    // (Not over the scorecard, the peddler or the win screen: you've gone down the stairs.)
    const away = ['score', 'shop', 'won'].includes(state.phase);
    heldGear.set(hero, {
      sword: hero.sword && !away,
      shield: hero.shield && !away,
      descent: heroView.descent, // down the stairs, they go with your ball
    });

    if (!debug.hidden) {
      debug.textContent = [
        `${level.name}  ${fps.toFixed(0)} fps`,
        `phase  ${state.aiming ? 'aiming' : state.phase}${state.moves.length ? ` (${state.moves.length} moving)` : ''}`,
        `hero   ${hero.x.toFixed(2)}, ${hero.z.toFixed(2)}  hp ${hero.hp}/${hero.maxHp}  lives ${state.lives}`,
        `speed  ${speedOf(hero).toFixed(2)} tiles/s`,
        `view   ${rig.viewWidth.toFixed(2)} units`,
        `shots  ${state.shots}   exits  ${state.clears}`,
        `enemies ${enemies().length} left   gold ${state.gold}   atk ${hero.atk}${hero.sword ? ` (sword ${hero.sword})` : ''}${hero.shield ? '  shield' : ''}`,
        `stalls ${(state.stalls ?? []).map((st) => `${st.type ?? st.kind}@${st.x},${st.z}`).join(' ') || 'none'}`,
        `[d] debug  [r] respawn  [n] next level`,
      ].join('\n');
    }

    requestAnimationFrame(frame);
  }
  dealStartingCards();
  setupBugReport();
  loadLevel(startIndex);
  levelBanner();
  requestAnimationFrame(frame);

  // Handy for poking at the game from the browser console.
  const api = {
    get level() {
      return level;
    },
    get world() {
      return world;
    },
    hero,
    heroView,
    objectsView,
    sfx,
    lighting,
    effects,
    state,
    rig,
    viewCam, // debugging
    hud, // debugging
    openPeddler, // debugging (and the shop's screenshots)
    get ice() {
      return ice; // debugging: the ice and goop puddles
    },
    renderer,
    enemyViews, // debugging
    respawn,
    loadLevel,
    /** The level being played, as { id, name, text } (the level editor opens it). */
    get levelDef() {
      return levels[levelIndex];
    },
    /**
     * Play a level from the editor: it replaces the run's level with the same
     * id (for this session only), or is slotted in at the current place.
     */
    playLevel(def) {
      // Marked as a test: finishing it goes back to the editor, not on through the run.
      let i = levels.findIndex((l) => l.id === def.id);
      if (i < 0) levels.splice((i = levelIndex), 0, { ...def, test: true });
      else levels[i] = { ...levels[i], ...def, test: true };
      loadLevel(i);
      levelBanner();
    },
    onTestComplete: null, // set by main.js: reopen the level editor
  };
  return api;
}
