// Aim preview drawn in the 3D scene (design doc: Aiming rework). On your
// turn a dashed green ring lies on the floor round your ball: it's the
// cancel zone. Press anywhere and drag: while the drag is still inside the
// ring's size it turns light grey and still, with an "x" on the floor just
// below it (release now and nothing happens). Drag past it and the ring
// becomes the power ring, filling clockwise from 12 o'clock with power, and
// the preview shows: a solid line from the hero (one wall bounce, drawn as a
// sharp corner) to a ghost ring where it ends, whose disc grows with the
// ball's speed on arrival; after a ball contact, dotted lines show where
// both balls go, fading to nothing. A path into a pit or lava ends in a red
// ring with an X. A faint stroke runs from where you pressed to the pointer.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createTurnRing } from './turnRing.js';

const A = CONFIG.aim;
const Y = 0.02; // just above the floor
const MAX_SEGMENTS = 64;
const MAX_DOTS = 400;

export function createAimView(yaw = 0) {
  const group = new THREE.Group();
  group.visible = false;
  const r = CONFIG.ball.diameter / 2;

  const lineMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.aim, transparent: true, opacity: 0.9, depthWrite: false });
  const strokeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: A.strokeOpacity, depthWrite: false });

  // Straight strips on the ground: the preview's segments and the drag stroke.
  const stripGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const segments = new THREE.InstancedMesh(stripGeo, lineMat, MAX_SEGMENTS);
  segments.count = 0;
  segments.frustumCulled = false;
  const stroke = new THREE.Mesh(stripGeo, strokeMat);
  stroke.frustumCulled = false;
  group.add(segments, stroke);

  // The "x" on the floor just below the ring while the drag is in the cancel zone.
  const cancelMat = new THREE.MeshBasicMaterial({ color: A.cancelColor, transparent: true, opacity: A.cancelActiveOpacity, depthWrite: false });
  const xMark = new THREE.Group();
  for (const angle of [Math.PI / 4, -Math.PI / 4]) {
    const arm = new THREE.Mesh(new THREE.PlaneGeometry(A.cancelXHalfLength * 2, A.cancelXWidth).rotateX(-Math.PI / 2), cancelMat);
    arm.rotation.y = angle;
    xMark.add(arm);
  }
  xMark.rotation.y = yaw;
  xMark.visible = false;
  group.add(xMark);

  // Power ring: on the floor round the hero, where the turn ring was, a faint
  // track and the filled arc.
  const powerMark = new THREE.Group();
  powerMark.rotation.y = yaw;
  const ringIn = A.cancelRadius - A.powerRingWidth / 2;
  const ringOut = A.cancelRadius + A.powerRingWidth / 2;
  const trackMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.aim, transparent: true, opacity: A.powerRingTrackOpacity, depthWrite: false });
  const fillMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.aim, transparent: true, opacity: 0.95, depthWrite: false });
  powerMark.add(new THREE.Mesh(new THREE.RingGeometry(ringIn, ringOut, 64).rotateX(-Math.PI / 2), trackMat));
  const fillArc = new THREE.Mesh(new THREE.BufferGeometry(), fillMat);
  powerMark.add(fillArc);
  group.add(powerMark);
  let shownFill = -1;
  function setFill(fill) {
    if (Math.abs(fill - shownFill) < 0.002) return;
    shownFill = fill;
    fillArc.geometry.dispose();
    // Clockwise on screen from 12 o'clock: from local -z (up the screen) toward +x (right).
    const len = Math.max(1e-4, fill * Math.PI * 2);
    fillArc.geometry = new THREE.RingGeometry(ringIn, ringOut, Math.max(3, Math.ceil(64 * fill)), 1, Math.PI / 2 - len, len).rotateX(-Math.PI / 2);
  }

  // Ghost ring where the preview ends, with its speed disc.
  const ghostMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.aim, transparent: true, opacity: A.ghostOpacity, depthWrite: false });
  const ghost = new THREE.Group();
  ghost.add(new THREE.Mesh(new THREE.RingGeometry(r - A.ringWidth, r, 40).rotateX(-Math.PI / 2), ghostMat));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 32).rotateX(-Math.PI / 2), ghostMat);
  ghost.add(disc);
  group.add(ghost);

  // The split's dots: additive, so fading a dot's colour to black fades it out.
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(A.splitDotRadius, 10).rotateX(-Math.PI / 2), dotMat, MAX_DOTS);
  dots.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DOTS * 3), 3);
  dots.count = 0;
  dots.frustumCulled = false;
  group.add(dots);

  // A path into the exit ends there with no ghost ring: the exit's opening
  // is framed in a bright, pulsing outline instead.
  const exitMat = new THREE.MeshBasicMaterial({ color: A.exitFrameColor, transparent: true, opacity: 0.9, depthWrite: false });
  const exitMark = new THREE.Group();
  {
    const h = CONFIG.render.stairs.opening / 2 + CONFIG.render.stairs.frame;
    const w = A.exitFrameWidth;
    for (const [x, z, sx, sz] of [
      [0, -h, 2 * h + w, w],
      [0, h, 2 * h + w, w],
      [-h, 0, w, 2 * h + w],
      [h, 0, w, 2 * h + w],
    ]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2), exitMat);
      bar.position.set(x, 0, z);
      exitMark.add(bar);
    }
  }
  exitMark.visible = false;
  group.add(exitMark);
  let exitPulse = 0;

  // A path that ends in a pit or lava ends in a red warning: a ring with an X.
  const fallMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.fallWarning, transparent: true, opacity: 0.95, depthWrite: false });
  const fallMark = new THREE.Group();
  fallMark.rotation.y = yaw;
  fallMark.add(new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 28).rotateX(-Math.PI / 2), fallMat));
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.06).rotateX(-Math.PI / 2), fallMat);
    bar.rotation.y = a;
    fallMark.add(bar);
  }
  fallMark.visible = false;
  group.add(fallMark);

  // "Your turn": dashed green ring round the ball, slowly turning.
  const turnRing = createTurnRing(CONFIG.colors.turnRing);
  group.add(turnRing.object);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();

  /** A strip from a to b on the ground, `width` wide, as a matrix. */
  function stripMatrix(a, b, width, y = Y) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    pos.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
    q.setFromAxisAngle(up, Math.atan2(-(b.z - a.z), b.x - a.x));
    scale.set(Math.max(len, 1e-4), 1, width);
    return m.compose(pos, q, scale);
  }

  /** Dots along a polyline, fading from `bright` to nothing at its end. */
  function addDots(n, points, bright) {
    let total = 0;
    for (let i = 0; i + 1 < points.length; i++) total += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
    if (total < 1e-3) return n;
    let walked = 0;
    let next = A.splitDotSpacing; // the first dot a step out from the contact
    for (let i = 0; i + 1 < points.length && n < MAX_DOTS; i++) {
      const a = points[i];
      const b = points[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (; next <= walked + len && n < MAX_DOTS; next += A.splitDotSpacing) {
        const t = (next - walked) / len;
        pos.set(a.x + (b.x - a.x) * t, Y + 0.002, a.z + (b.z - a.z) * t);
        dots.setMatrixAt(n, m.makeTranslation(pos.x, pos.y, pos.z));
        dots.setColorAt(n, color.setScalar(bright * (1 - next / total)));
        n++;
      }
      walked += len;
    }
    return n;
  }

  /** A split line's starting brightness, from its ball's speed after the hit. */
  const brightness = (speed) => Math.min(1, 0.35 + (0.65 * speed) / A.maxLaunchSpeed);

  return {
    object: group,
    hide() {
      group.visible = false;
    },
    /** It's your turn and you haven't started dragging: show only the green ring. */
    showTurn(hero, dt) {
      group.visible = true;
      turnRing.show(hero, dt);
      for (const o of [exitMark, segments, stroke, xMark, powerMark, ghost, dots, fallMark]) o.visible = false;
    },
    /**
     * shot: from shotFromDrag; path: from previewPath, or null (cancel);
     * drag: { from, to }, the press point and the pointer on the ground.
     */
    show(hero, shot, path, drag, dt = 0) {
      group.visible = true;
      // The faint drag stroke, from the press point to the pointer.
      stroke.visible = true;
      stripMatrix(drag.from, drag.to, A.lineWidth * 0.6).decompose(stroke.position, stroke.quaternion, stroke.scale);
      // In the cancel zone: the turn ring, light grey and still, with the "x" below it.
      const cancel = !path;
      if (cancel) turnRing.show(hero, dt, { tint: A.cancelColor, still: true });
      else turnRing.hide();
      xMark.visible = cancel;
      xMark.position.set(hero.x, Y, hero.z + A.cancelRadius + A.cancelXBelow);

      const on = !!path;
      for (const o of [segments, powerMark, ghost, dots]) o.visible = on;
      exitMark.visible = false;
      fallMark.visible = on && path.fell;
      if (!on) return;

      // Past it: the power ring, on the floor where the turn ring was.
      powerMark.position.set(hero.x, Y, hero.z);
      setFill(shot.fill);

      // The solid line, starting just outside the ball.
      let n = 0;
      const pts = path.points;
      for (let s = 0; s + 1 < pts.length && n < MAX_SEGMENTS; s++) {
        let a = pts[s];
        const b = pts[s + 1];
        if (s === 0) {
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          const skip = Math.min(len, r + 0.05);
          a = len > 1e-6 ? { x: a.x + ((b.x - a.x) / len) * skip, z: a.z + ((b.z - a.z) / len) * skip } : a;
        }
        if (Math.hypot(b.x - a.x, b.z - a.z) < 1e-4) continue;
        segments.setMatrixAt(n++, stripMatrix(a, b, A.lineWidth));
      }
      segments.count = n;
      segments.instanceMatrix.needsUpdate = true;

      // The ghost ring where it ends (the fall mark instead, at a pit).
      const end = path.end ?? { ...pts[pts.length - 1], kind: 'stop', arrival: 0 };
      const toExit = end.kind === 'exit';
      ghost.visible = !path.fell && !toExit;
      exitMark.visible = toExit;
      if (toExit) {
        exitPulse += dt;
        exitMark.position.set(end.col + 0.5, CONFIG.render.stairs.frameHeight + 0.01, end.row + 0.5);
        exitMat.opacity = 0.65 + 0.35 * Math.sin(exitPulse * 7);
      }
      ghost.position.set(end.x, Y + 0.001, end.z);
      ghostMat.opacity = end.kind === 'ball' ? A.ghostOpacity : A.ghostDimOpacity;
      const share = end.arrival / A.maxLaunchSpeed;
      const k = share <= A.ghostDiscFrom ? 0 : Math.min(A.ghostDiscMax, A.ghostDiscMin + ((share - A.ghostDiscFrom) / (A.ghostDiscFull - A.ghostDiscFrom)) * (A.ghostDiscMax - A.ghostDiscMin));
      disc.visible = k > 0;
      disc.scale.setScalar(Math.max(k, 1e-3));
      if (path.fell) fallMark.position.set(end.x, Y + 0.002, end.z);

      // The split: both balls' dotted lines.
      let d = 0;
      if (path.split) {
        for (const line of [path.split.hero, path.split.other]) if (line) d = addDots(d, line.points, brightness(line.speed));
      }
      dots.count = d;
      dots.instanceMatrix.needsUpdate = true;
      if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
    },
  };
}
