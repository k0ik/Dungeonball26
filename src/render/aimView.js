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

/** The power colour at `t` (0 no power .. 1 full): green, yellow, orange, red (aim.powerColors). */
const STOPS = A.powerColors.map(([at, hex]) => [at, new THREE.Color(hex)]);
export function powerColor(t, out = new THREE.Color()) {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < STOPS.length; i++) {
    const [a, ca] = STOPS[i - 1];
    const [b, cb] = STOPS[i];
    if (t <= b) return out.copy(ca).lerp(cb, (t - a) / (b - a || 1));
  }
  return out.copy(STOPS[STOPS.length - 1][1]);
}
const Y = 0.02; // just above the floor
const MAX_SEGMENTS = 400;
const MAX_DOTS = 400;

/** "EXIT" in bold green over a down-pointing triangle, drawn once. */
let exitLabelTex = null;
function exitLabelTexture() {
  if (exitLabelTex) return exitLabelTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const g = c.getContext('2d');
  const green = '#' + new THREE.Color(A.exitFrameColor).getHexString();
  g.font = '900 92px system-ui, -apple-system, "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.lineWidth = 12;
  g.strokeStyle = 'rgba(10, 14, 6, 0.85)';
  g.strokeText('EXIT', 128, 100);
  g.fillStyle = green;
  g.fillText('EXIT', 128, 100);
  g.beginPath();
  g.moveTo(104, 128);
  g.lineTo(152, 128);
  g.lineTo(128, 172);
  g.closePath();
  g.lineWidth = 8;
  g.stroke();
  g.fill();
  exitLabelTex = new THREE.CanvasTexture(c);
  exitLabelTex.colorSpace = THREE.SRGBColorSpace;
  return exitLabelTex;
}

export function createAimView(yaw = 0) {
  const group = new THREE.Group();
  group.visible = false;
  const r = CONFIG.ball.diameter / 2;

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }); // coloured per piece (powerColor)
  const strokeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: A.strokeOpacity, depthWrite: false });

  // Straight strips on the ground: the preview's segments and the drag stroke.
  const stripGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const segments = new THREE.InstancedMesh(stripGeo, lineMat, MAX_SEGMENTS);
  segments.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SEGMENTS * 3), 3);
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

  // Power pie: on the floor round the hero, a band from just outside the
  // ball to the cancel radius: a faint track, the filled arc in the power
  // colours, and a white rim.
  const powerMark = new THREE.Group();
  powerMark.rotation.y = yaw;
  const ringIn = r + A.powerPieGap;
  const ringOut = A.cancelRadius;
  const trackMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: A.powerRingTrackOpacity, depthWrite: false });
  const fillMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false });
  const rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: A.powerRimOpacity, depthWrite: false });
  powerMark.add(new THREE.Mesh(new THREE.RingGeometry(ringIn, ringOut, 64).rotateX(-Math.PI / 2), trackMat));
  powerMark.add(new THREE.Mesh(new THREE.RingGeometry(ringOut, ringOut + A.powerRimWidth, 64).rotateX(-Math.PI / 2), rimMat));
  const fillArc = new THREE.Mesh(new THREE.BufferGeometry(), fillMat);
  powerMark.add(fillArc);
  group.add(powerMark);
  let shownFill = -1;
  const pieColor = new THREE.Color();
  function setFill(fill) {
    if (Math.abs(fill - shownFill) < 0.002) return;
    shownFill = fill;
    fillArc.geometry.dispose();
    // Clockwise on screen from 12 o'clock: from local -z (up the screen) toward +x (right).
    const len = Math.max(1e-4, fill * Math.PI * 2);
    const segs = Math.max(3, Math.ceil(96 * fill));
    const geo = new THREE.RingGeometry(ringIn, ringOut, segs, 1, Math.PI / 2 - len, len).rotateX(-Math.PI / 2);
    // Each vertex takes the power colour of its place round the circle: the
    // arc starts at 12 o'clock (angle index segs) and runs clockwise to `fill` (index 0).
    const cols = new Float32Array(geo.attributes.position.count * 3);
    for (let v = 0; v < geo.attributes.position.count; v++) {
      const i = v % (segs + 1);
      powerColor(fill * (1 - i / segs), pieColor);
      cols.set([pieColor.r, pieColor.g, pieColor.b], v * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    fillArc.geometry = geo;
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
  // is framed in bright green, with "EXIT" over a triangle above it, and the
  // line runs on down the stairs, fading (exitRun).
  const S = CONFIG.render.stairs;
  const exitMat = new THREE.MeshBasicMaterial({ color: A.exitFrameColor, depthWrite: false, depthTest: false });
  const exitMark = new THREE.Group();
  {
    const h = S.opening / 2 + A.exitFrameWidth / 2;
    const w = A.exitFrameWidth;
    for (const [x, z, sx, sz] of [
      [0, -h, 2 * h + w, w],
      [0, h, 2 * h + w, w],
      [-h, 0, w, 2 * h + w],
      [h, 0, w, 2 * h + w],
    ]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2), exitMat);
      bar.position.set(x, 0, z);
      bar.renderOrder = 20;
      exitMark.add(bar);
    }
  }
  const exitLabel = new THREE.Sprite(new THREE.SpriteMaterial({ map: exitLabelTexture(), depthWrite: false, depthTest: false }));
  exitLabel.center.set(0.5, 0); // the triangle's tip at its position
  exitLabel.scale.set(A.exitLabelWidth, A.exitLabelWidth * 0.75, 1);
  exitLabel.renderOrder = 21;
  exitMark.add(exitLabel);
  // The run down the stairs: a ribbon whose vertices carry their own alpha.
  const N = A.exitLineSteps + 1;
  const runGeo = new THREE.BufferGeometry();
  runGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
  const runCol = new Float32Array(N * 2 * 4);
  runGeo.setAttribute('color', new THREE.BufferAttribute(runCol, 4));
  const idx = [];
  for (let i = 0; i + 1 < N; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  runGeo.setIndex(idx);
  const exitRun = new THREE.Mesh(runGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  exitRun.frustumCulled = false;
  exitRun.renderOrder = 19;
  const aimColor = new THREE.Color(CONFIG.colors.aim);
  /** Lay the run: from the line's end, over the first step, then down to the back wall's middle. */
  function layRun(end, dir) {
    const cx = end.col + 0.5;
    const cz = end.row + 0.5;
    const h = S.opening / 2 - 0.06;
    // Over the frame and the first step, kept inside the opening.
    const inset = Math.max(Math.abs(end.x - cx), Math.abs(end.z - cz)) - S.opening / 2 + S.opening / S.steps;
    const p1 = { x: Math.min(cx + h, Math.max(cx - h, end.x + dir.x * Math.max(0.1, inset))), z: Math.min(cz + h, Math.max(cz - h, end.z + dir.z * Math.max(0.1, inset))) };
    const back = { x: cx, y: -S.depth * 0.95, z: cz - S.opening / 2 + 0.02 }; // the steps go down the table, north
    const pts = [{ x: end.x, y: Y, z: end.z }, { x: p1.x, y: Y, z: p1.z }];
    for (let i = 1; i < N - 1; i++) {
      const t = i / (N - 2);
      pts.push({ x: p1.x + (back.x - p1.x) * t, y: Y + (back.y - Y) * t, z: p1.z + (back.z - p1.z) * t });
    }
    const posA = runGeo.attributes.position.array;
    for (let i = 0; i < N; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(N - 1, i + 1)];
      let sx = -(b.z - a.z);
      let sz = b.x - a.x;
      const l = Math.hypot(sx, sz) || 1;
      sx = (sx / l) * (A.lineWidth / 2);
      sz = (sz / l) * (A.lineWidth / 2);
      const p = pts[i];
      posA.set([p.x + sx, p.y, p.z + sz, p.x - sx, p.y, p.z - sz], i * 6);
      // Full over the first step, then fading to nothing at the back wall.
      const alpha = 0.9 * (i <= 1 ? 1 : 1 - (i - 1) / (N - 2));
      for (const k of [0, 1]) runCol.set([aimColor.r, aimColor.g, aimColor.b, alpha], (i * 2 + k) * 4);
    }
    runGeo.attributes.position.needsUpdate = true;
    runGeo.attributes.color.needsUpdate = true;
  }
  exitMark.visible = false;
  exitRun.visible = false;
  group.add(exitMark, exitRun);

  // A preview cut short at its second wall: the line carries on along the
  // bounce in its end colour, fading out (it doesn't stop there).
  const ON = 8;
  const onGeo = new THREE.BufferGeometry();
  onGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ON * 2 * 3), 3));
  const onCol = new Float32Array(ON * 2 * 4);
  onGeo.setAttribute('color', new THREE.BufferAttribute(onCol, 4));
  const onIdx = [];
  for (let i = 0; i + 1 < ON; i++) onIdx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  onGeo.setIndex(onIdx);
  const runOn = new THREE.Mesh(onGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  runOn.frustumCulled = false;
  runOn.visible = false;
  group.add(runOn);
  function layRunOn(end, len, col) {
    const sx = -end.out.z * (A.lineWidth / 2);
    const sz = end.out.x * (A.lineWidth / 2);
    const posA = onGeo.attributes.position.array;
    for (let i = 0; i < ON; i++) {
      const t = i / (ON - 1);
      const x = end.x + end.out.x * len * t;
      const z = end.z + end.out.z * len * t;
      posA.set([x + sx, Y, z + sz, x - sx, Y, z - sz], i * 6);
      const alpha = 0.95 * (1 - t) * (1 - t);
      for (const k of [0, 1]) onCol.set([col.r, col.g, col.b, alpha], (i * 2 + k) * 4);
    }
    onGeo.attributes.position.needsUpdate = true;
    onGeo.attributes.color.needsUpdate = true;
  }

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
      for (const o of [exitMark, exitRun, runOn, segments, stroke, xMark, powerMark, ghost, dots, fallMark]) o.visible = false;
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
      exitMark.visible = exitRun.visible = runOn.visible = false;
      fallMark.visible = on && path.fell;
      if (!on) return;

      // Past it: the power ring, on the floor where the turn ring was.
      powerMark.position.set(hero.x, Y, hero.z);
      setFill(shot.fill);

      // The solid line, starting just outside the ball, in the power colours:
      // green at the ball, reaching this shot's power colour at its end.
      let n = 0;
      const pts = path.points;
      let total = 0;
      // (A point with `gap` is where a portal put the ball: no line from the one before.)
      for (let s = 0; s + 1 < pts.length; s++) if (!pts[s + 1].gap) total += Math.hypot(pts[s + 1].x - pts[s].x, pts[s + 1].z - pts[s].z);
      let walked = 0;
      for (let s = 0; s + 1 < pts.length && n < MAX_SEGMENTS; s++) {
        let a = pts[s];
        const b = pts[s + 1];
        if (b.gap) continue;
        const full = Math.hypot(b.x - a.x, b.z - a.z);
        let from = walked;
        walked += full;
        if (s === 0) {
          const skip = Math.min(full, r + 0.05);
          a = full > 1e-6 ? { x: a.x + ((b.x - a.x) / full) * skip, z: a.z + ((b.z - a.z) / full) * skip } : a;
          from += skip;
        }
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 1e-4) continue;
        const pieces = Math.max(1, Math.ceil(len / A.lineColorStep));
        for (let k = 0; k < pieces && n < MAX_SEGMENTS; k++) {
          const t0 = k / pieces;
          const t1 = (k + 1) / pieces;
          const p0 = { x: a.x + (b.x - a.x) * t0, z: a.z + (b.z - a.z) * t0 };
          const p1 = { x: a.x + (b.x - a.x) * t1, z: a.z + (b.z - a.z) * t1 };
          segments.setMatrixAt(n, stripMatrix(p0, p1, A.lineWidth));
          const along = total > 1e-6 ? (from + len * (t0 + t1) / 2) / total : 1;
          segments.setColorAt(n, powerColor(shot.fill * along, color));
          n++;
        }
      }
      segments.count = n;
      segments.instanceMatrix.needsUpdate = true;
      segments.instanceColor.needsUpdate = true;

      // The ghost ring where it ends (the fall mark instead, at a pit).
      const end = path.end ?? { ...pts[pts.length - 1], kind: 'stop', arrival: 0 };
      const toExit = end.kind === 'exit';
      const cutShort = end.kind === 'wall' && !!end.out;
      ghost.visible = !path.fell && !toExit && !cutShort;
      exitMark.visible = exitRun.visible = toExit;
      if (toExit) {
        exitMark.position.set(end.col + 0.5, S.frameHeight + 0.01, end.row + 0.5);
        // The label stands just beyond the frame's far side.
        exitLabel.position.set(0, 0.05, -(S.opening / 2 + S.frame + 0.08));
        const last = pts[pts.length - 2] ?? pts[0];
        const l = Math.hypot(end.x - last.x, end.z - last.z) || 1;
        layRun(end, { x: (end.x - last.x) / l, z: (end.z - last.z) / l });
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
      // Cut short at a wall: the line runs on along the bounce, fading.
      runOn.visible = cutShort;
      if (cutShort) layRunOn(end, A.wallRunOn * Math.max(0.5, Math.min(1, end.out.speed / (0.6 * A.maxLaunchSpeed))), powerColor(shot.fill, color));
      dots.count = d;
      dots.instanceMatrix.needsUpdate = true;
      if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
    },
  };
}
