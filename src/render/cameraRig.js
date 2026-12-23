// Orthographic camera at the mockup's fixed angle: the grid turned `yawDeg` on
// screen, seen from `elevationDeg` above the ground. It never rotates.
//
// It frames the action (design doc: "Camera, HUD and presentation"): each
// frame the game hands it the points that matter (the hero at rest, every
// moving ball, the enemy taking its turn) and the camera eases its centre and
// zoom to fit them all with padding. The speed-based zoom sets the minimum
// width, so hard shots still pull the camera out.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const K = CONFIG.camera;

/** Screen-space axes on the ground plane for a given yaw. */
function axes(yaw) {
  // `toward` points from the view centre toward the camera (screen down),
  // `right` is screen right. With yaw > 0, +x runs down-right and +z runs
  // down-left on screen, as in the mockup.
  return {
    toward: { x: Math.sin(yaw), z: Math.cos(yaw) },
    right: { x: Math.cos(yaw), z: -Math.sin(yaw) },
  };
}

/** Ground point -> screen-space coordinates (y is screen-down). */
function toScreen(p, { toward, right }, squash) {
  return { sx: p.x * right.x + p.z * right.z, sy: (p.x * toward.x + p.z * toward.z) * squash };
}

/** Screen-space coordinates -> ground point. */
function toGround(sx, sy, { toward, right }, squash) {
  const gy = sy / squash;
  return { x: right.x * sx + toward.x * gy, z: right.z * sx + toward.z * gy };
}

/**
 * Shift a framing so the view stays inside the level's on-screen outline
 * (`box`, in screen space) wherever the level is big enough to fill it, so
 * the camera doesn't show empty space past the level's edge. Pure.
 */
export function clampFraming(f, box, { yaw, elevation, aspect }) {
  const ax = axes(yaw);
  const squash = Math.sin(elevation);
  const { sx, sy } = toScreen(f, ax, squash);
  const halfW = f.width / 2;
  const halfH = f.width / aspect / 2;
  const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  const cx = clamp(sx, box.minX + halfW, box.maxX - halfW);
  const cy = clamp(sy, box.minY + halfH, box.maxY - halfH);
  return { ...toGround(cx, cy, ax, squash), width: f.width };
}

/**
 * Where to look and how wide to be to fit `points` (ground {x, z}) on screen
 * with `padding` (screen units, i.e. tiles at the view plane) around them.
 * Pure, so it can be unit tested. Returns { x, z, width }.
 */
export function computeFraming(points, { yaw, elevation, aspect, minWidth, maxWidth, padding }) {
  const ax = axes(yaw);
  const squash = Math.sin(elevation); // ground depth is foreshortened on screen
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    const { sx, sy } = toScreen(p, ax, squash);
    minX = Math.min(minX, sx);
    maxX = Math.max(maxX, sx);
    minY = Math.min(minY, sy);
    maxY = Math.max(maxY, sy);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const halfW = (maxX - minX) / 2 + padding;
  const halfH = (maxY - minY) / 2 + padding;
  // Width must fit the spread across, and (via the aspect) the spread down.
  const width = Math.min(maxWidth, Math.max(minWidth, 2 * halfW, 2 * halfH * aspect));
  // Back from screen space to the ground point at the centre.
  return { ...toGround(cx, cy, ax, squash), width };
}

export function createCameraRig() {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, K.distance * 3);
  const elevation = THREE.MathUtils.degToRad(K.elevationDeg);
  const yaw = THREE.MathUtils.degToRad(K.yawDeg);
  const { toward } = axes(yaw);
  const offset = new THREE.Vector3(toward.x, 0, toward.z)
    .multiplyScalar(Math.cos(elevation))
    .add(new THREE.Vector3(0, Math.sin(elevation), 0))
    .multiplyScalar(K.distance);

  // Aim at ball-centre height so a framed ball sits at screen centre.
  const target = new THREE.Vector3(0, CONFIG.ball.diameter / 2, 0);
  const goal = { x: 0, z: 0, width: K.baseViewWidth };
  // The level's outline in screen space (see clampFraming).
  let box = { minX: -Infinity, maxX: Infinity, minY: -Infinity, maxY: Infinity };
  let aspect = 9 / 16;
  let viewWidth = K.baseViewWidth;
  // Travelling (into the enemy turn, and back to you): one smooth trip on
  // an ease-in-out curve over a fixed time, from where the view was toward
  // wherever the goal is now (it may still move; the curve just follows
  // it). No spring: a spring tracking a moving goal swayed (too busy).
  let trip = null; // { t, seconds, from: { x, z, w } }
  // Sine ease-in-out: gentle at both ends, and at its fastest only about
  // 1.6 times its average speed (a cubic peaked at 3 times: a lurch mid-trip).
  const easeInOut = (u) => (1 - Math.cos(Math.PI * u)) / 2;
  /** Step a trip, if one is under way. Returns false once there's none. */
  function travel(dt) {
    if (!trip) return false;
    trip.t += dt;
    const e = easeInOut(Math.min(1, trip.t / trip.seconds));
    // The trip heads for a smoothed copy of the goal: set straight from a
    // goal that moved about frame to frame, the view jumped with it (seen
    // at 60 fps as the map flickering between two framings).
    const g = trip.goal;
    if (!g.set) Object.assign(g, { x: goal.x, z: goal.z, w: goal.width, set: true });
    const k = 1 - Math.exp(-K.tripGoalRate * dt);
    g.x += (goal.x - g.x) * k;
    g.z += (goal.z - g.z) * k;
    g.w += (goal.width - g.w) * k;
    target.x = trip.from.x + (g.x - trip.from.x) * e;
    target.z = trip.from.z + (g.z - trip.from.z) * e;
    viewWidth = trip.from.w + (g.w - trip.from.w) * e;
    if (trip.t >= trip.seconds) trip = null; // (then the usual smoothing carries on toward the goal)
    return true;
  }

  // While aiming: the width at the press, and where the ball sat on screen
  // then, as a fraction of the view width from its centre.
  const aim = { width: K.baseViewWidth, fx: 0, fy: 0 };

  function applyFrustum() {
    const halfW = viewWidth / 2;
    const halfH = halfW / aspect;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
  }

  function clampGoal() {
    Object.assign(goal, clampFraming(goal, box, { yaw, elevation, aspect }));
  }

  // Shake: "trauma" (0..1) that decays; the view jitters by trauma² so a
  // light knock barely moves it and a blast rattles it.
  let trauma = 0;
  let shakeT = 0;
  const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const screenRight = new THREE.Vector3();
  const screenUp = new THREE.Vector3();

  function place() {
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    if (trauma > 0) {
      // A smooth-ish random wobble (a few sines at odd rates), in screen space.
      const a = trauma * trauma * K.shakeMax;
      const ox = Math.sin(shakeT * 47) * 0.6 + Math.sin(shakeT * 83 + 1.3) * 0.4;
      const oy = Math.sin(shakeT * 59 + 2.1) * 0.6 + Math.sin(shakeT * 97 + 0.4) * 0.4;
      screenRight.setFromMatrixColumn(camera.matrix, 0);
      screenUp.setFromMatrixColumn(camera.matrix, 1);
      camera.position.addScaledVector(screenRight, ox * a).addScaledVector(screenUp, oy * a);
      camera.updateMatrixWorld();
    }
  }

  applyFrustum();
  place();

  return {
    camera,
    /** Yaw in radians, for ground-plane visuals that must stay screen-aligned. */
    yaw,
    /** Unit vector from the scene toward the camera. */
    toCamera: offset.clone().normalize(),
    get viewWidth() {
      return viewWidth;
    },
    /** True once the camera has (nearly) reached its current framing. */
    /** How far along a trip is (its eased share, 0..1), or null with none under way. */
    get tripProgress() {
      return trip ? easeInOut(Math.min(1, trip.t / trip.seconds)) : null;
    },
    /** Start a trip (see travel): an eased move over `seconds` to the next goals. */
    startTrip(seconds) {
      trip = { t: 0, seconds, from: { x: target.x, z: target.z, w: viewWidth }, goal: { set: false } };
    },
    get settled() {
      return (
        !trip &&
        Math.hypot(goal.x - target.x, goal.z - target.z) < K.settleDistance &&
        Math.abs(goal.width - viewWidth) < goal.width * K.settleZoom
      );
    },
    setAspect(a) {
      aspect = a;
      applyFrustum();
    },
    /** The level's ground rectangle; the view keeps inside its on-screen outline. */
    setBounds(minX, maxX, minZ, maxZ) {
      const ax = axes(yaw);
      const corners = [
        [minX, minZ],
        [maxX, minZ],
        [minX, maxZ],
        [maxX, maxZ],
      ].map(([x, z]) => toScreen({ x, z }, ax, Math.sin(elevation)));
      box = {
        minX: Math.min(...corners.map((c) => c.sx)),
        maxX: Math.max(...corners.map((c) => c.sx)),
        minY: Math.min(...corners.map((c) => c.sy)),
        maxY: Math.max(...corners.map((c) => c.sy)),
      };
    },
    /** Slide the view by (dx, dz) on the ground (a map drag), kept inside the level. */
    panBy(dx, dz) {
      trip = null;
      Object.assign(goal, { x: target.x + dx, z: target.z + dz, width: viewWidth });
      clampGoal();
      target.x = goal.x;
      target.z = goal.z;
      place();
    },
    /** Jump straight to a ground point at the resting zoom. */
    snapTo(x, z) {
      trip = null;
      Object.assign(goal, { x, z, width: K.baseViewWidth });
      clampGoal();
      target.x = goal.x;
      target.z = goal.z;
      viewWidth = goal.width;
      applyFrustum();
      place();
    },
    /**
     * Ease toward centring `center` at exactly `width` (kept inside the level),
     * with `zoomRate` (1/s) for the zoom: the turn-start push-in and the plan view.
     */
    focus(center, width, dt, zoomRate, boost = 1) {
      Object.assign(goal, { x: center.x, z: center.z, width });
      clampGoal();
      if (travel(dt)) {
        applyFrustum();
        place();
        return;
      }
      const k = 1 - Math.exp(-K.followRate * boost * dt);
      target.x += (goal.x - target.x) * k;
      target.z += (goal.z - target.z) * k;
      viewWidth += (goal.width - viewWidth) * (1 - Math.exp(-zoomRate * boost * dt));
      applyFrustum();
      place();
    },
    /**
     * Stay centred on `center` and widen (quickly) to keep every point in
     * view with followPadding, from minWidth up to maxWidth; narrow back
     * (slowly) when they come in.
     */
    follow(center, points, minWidth, maxWidth, dt, zoomOutRate = K.followZoomOutRate) {
      const all = [center, ...points.flatMap((p) => [p, { x: 2 * center.x - p.x, z: 2 * center.z - p.z }])];
      const width = computeFraming(all, { yaw, elevation, aspect, minWidth, maxWidth, padding: K.followPadding }).width;
      Object.assign(goal, { x: center.x, z: center.z, width });
      clampGoal();
      if (travel(dt)) {
        // (A trip under way, such as the swoop after your ball through a portal.)
        applyFrustum();
        place();
        return;
      }
      const k = 1 - Math.exp(-K.followRate * dt);
      target.x += (goal.x - target.x) * k;
      target.z += (goal.z - target.z) * k;
      const rate = goal.width > viewWidth ? zoomOutRate : K.followZoomInRate;
      viewWidth += (goal.width - viewWidth) * (1 - Math.exp(-rate * dt));
      applyFrustum();
      place();
    },
    /** Rattle the view: `amount` 0..1 adds to the shake (see config shake*). */
    shake(amount) {
      if (!K.shake || reduceMotion) return;
      trauma = Math.min(1, trauma + amount);
    },
    /** Advance the shake; call once a frame after the camera has moved. */
    updateShake(dt) {
      if (trauma <= 0) return;
      shakeT += dt;
      trauma = Math.max(0, trauma - dt / K.shakeSeconds);
      place();
    },
    /**
     * Ease toward framing `points`. `minWidth` is the narrowest allowed view
     * (the speed-based zoom); the framing only ever widens beyond it.
     */
    /** `boost` multiplies the follow and zoom rates (the snappy return to your turn). */
    frame(points, minWidth, dt, boost = 1, maxWidth = K.maxFrameWidth) {
      Object.assign(goal, computeFraming(points, { yaw, elevation, aspect, minWidth, maxWidth, padding: K.framePadding }));
      clampGoal();
      if (!travel(dt)) {
        // Following the movers: plain smoothing, unhurried (enemyFollowShare
        // of the usual rates), so it never lurches.
        const s = K.enemyFollowShare * boost;
        const k = 1 - Math.exp(-K.followRate * s * dt);
        target.x += (goal.x - target.x) * k;
        target.z += (goal.z - target.z) * k;
        const rate = goal.width > viewWidth ? K.zoomOutRate : K.zoomInRate;
        viewWidth += (goal.width - viewWidth) * (1 - Math.exp(-rate * s * dt));
      }
      applyFrustum();
      place();
    },
    /** Start an aim drag: remember where `ball` sits on screen right now. */
    beginAim(ball) {
      // Aiming takes the view from wherever it is: any trip still under way
      // ends here. (Left pending, it sat frozen through the shot and then
      // resumed from where it had started: the view jumped, then eased back.)
      trip = null;
      const ax = axes(yaw);
      const squash = Math.sin(elevation);
      const b = toScreen(ball, ax, squash); // the ground point under the ball, where the ring is drawn
      const c = toScreen(target, ax, squash);
      // The view centre is the target, which sits at ball height: on screen it
      // is raised by y·cos(elevation) relative to its ground point.
      const cy = c.sy - target.y * Math.cos(elevation);
      Object.assign(aim, { width: viewWidth, fx: (b.sx - c.sx) / viewWidth, fy: (b.sy - cy) / viewWidth });
    },
    /**
     * While aiming: the narrowest view (zoomed around the ball, which stays
     * put on screen) that still shows every one of `points` (the aim path),
     * clear of the HUD at the top and bottom (camera.aimFit* margins, as
     * shares of the view). 0 when they already fit any view.
     */
    aimFitWidth(ball, points) {
      const ax = axes(yaw);
      const squash = Math.sin(elevation);
      const b = toScreen(ball, ax, squash);
      const side = 0.5 - K.aimFitSide;
      const top = (0.5 - K.aimFitTop) / aspect;
      const bottom = (0.5 - K.aimFitBottom) / aspect;
      let need = 0;
      const fit = (d, room) => (room > 0.01 ? d / room : K.aimFitMax);
      for (const q of points) {
        const p = toScreen(q, ax, squash);
        const dx = p.sx - b.sx;
        const dy = p.sy - b.sy; // screen down
        need = Math.max(need, dx > 0 ? fit(dx, side - aim.fx) : fit(-dx, side + aim.fx));
        need = Math.max(need, dy > 0 ? fit(dy, bottom - aim.fy) : fit(-dy, top + aim.fy));
      }
      return Math.min(K.aimFitMax, need);
    },
    /** Width at the press, for scaling on-screen aim guides. */
    get aimStartWidth() {
      return aim.width;
    },
    /**
     * While aiming: ease toward `width`, zooming around the ball so it stays
     * at the same spot on screen (no panning, no level clamping).
     */
    aimZoom(ball, width, dt) {
      viewWidth += (width - viewWidth) * (1 - Math.exp(-K.aimZoomRate * dt));
      const ax = axes(yaw);
      const squash = Math.sin(elevation);
      const b = toScreen(ball, ax, squash);
      const c = toGround(b.sx - aim.fx * viewWidth, b.sy - aim.fy * viewWidth + target.y * Math.cos(elevation), ax, squash);
      target.x = c.x;
      target.z = c.z;
      Object.assign(goal, { x: c.x, z: c.z, width: viewWidth });
      applyFrustum();
      place();
    },
    /** The speed-based minimum width for a ball moving at `speed`. */
    /**
     * View width that keeps `center` in the middle of the screen and still
     * shows every point (with the usual padding), clamped to min..max.
     */
    widthAround(center, points, minWidth, maxWidth) {
      // Mirroring each point through the centre keeps the framing centred on it.
      const all = [center, ...points.flatMap((p) => [p, { x: 2 * center.x - p.x, z: 2 * center.z - p.z }])];
      return computeFraming(all, { yaw, elevation, aspect, minWidth, maxWidth, padding: K.framePadding }).width;
    },
    /** How wide a view framing `points` (with the usual padding) would need to be, uncapped. */
    widthFor(points) {
      return computeFraming(points, { yaw, elevation, aspect, minWidth: 0, maxWidth: Infinity, padding: K.framePadding }).width;
    },
    speedWidth(speed) {
      const t = Math.min(1, speed / CONFIG.aim.maxLaunchSpeed);
      return K.baseViewWidth + (K.maxViewWidth - K.baseViewWidth) * t;
    },
  };
}
