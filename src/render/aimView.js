// Aim preview drawn in the 3D scene (design doc: Aiming rework). While you
// drag: a stroke from where you pressed to the pointer; a dashed cancel
// circle round the press point with a faint "x" above its centre; a power
// ring round the hero that fills clockwise from 12 o'clock; and the preview:
// a solid line from the hero (one wall bounce, drawn as a sharp corner) to a
// ghost ring where it ends, whose disc grows with the ball's speed on
// arrival. After a ball contact, dotted lines show where both balls go,
// fading to nothing. A path into a pit or lava ends in a red ring with an X.
// Before you start dragging, a dashed green ring round the ball says it's
// your turn.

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
  const elev = THREE.MathUtils.degToRad(CONFIG.camera.elevationDeg);
  const r = CONFIG.ball.diameter / 2;
  // Ground shapes stretched along the view direction come out round on screen.
  const unsquash = 1 / Math.sin(elev);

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

  // Cancel circle, centred on the press point, turned with the camera so its
  // "x" sits above the centre on screen, and stretched to read round.
  const cancelMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.aim, transparent: true, opacity: A.cancelOpacity, depthWrite: false });
  const cancelMark = new THREE.Group();
  cancelMark.rotation.y = yaw;
  cancelMark.position.y = Y;
  const cancelBody = new THREE.Group();
  cancelBody.scale.z = unsquash;
  cancelMark.add(cancelBody);
  const slot = (Math.PI * 2) / A.cancelDashes;
  for (let i = 0; i < A.cancelDashes; i++) {
    const dash = new THREE.RingGeometry(A.cancelRadius - A.ringWidth / 2, A.cancelRadius + A.ringWidth / 2, 6, 1, i * slot, slot * A.cancelDashFill);
    cancelBody.add(new THREE.Mesh(dash.rotateX(-Math.PI / 2), cancelMat));
  }
  const xMark = new THREE.Group();
  xMark.position.z = -A.cancelRadius * A.cancelXAbove; // local -z is up the screen
  cancelBody.add(xMark);
  for (const angle of [Math.PI / 4, -Math.PI / 4]) {
    const arm = new THREE.Mesh(new THREE.PlaneGeometry(A.cancelXHalfLength * 2, A.cancelXWidth).rotateX(-Math.PI / 2), cancelMat);
    arm.rotation.y = angle;
    xMark.add(arm); // stretched with the body, so the "x" reads square on screen
  }
  group.add(cancelMark);

  // Power ring: level with the ball's centre and stretched, so it reads as a
  // circle round the ball on screen. A faint track, and the filled arc.
  const powerMark = new THREE.Group();
  powerMark.rotation.y = yaw;
  const powerBody = new THREE.Group();
  powerBody.scale.z = unsquash;
  powerMark.add(powerBody);
  const ringIn = r + A.powerRingGap - A.powerRingWidth / 2;
  const ringOut = r + A.powerRingGap + A.powerRingWidth / 2;
  const trackMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.aim, transparent: true, opacity: A.powerRingTrackOpacity, depthTest: false, depthWrite: false });
  const fillMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.aim, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
  powerBody.add(new THREE.Mesh(new THREE.RingGeometry(ringIn, ringOut, 64).rotateX(-Math.PI / 2), trackMat));
  const fillArc = new THREE.Mesh(new THREE.BufferGeometry(), fillMat);
  fillArc.renderOrder = 12;
  powerBody.add(fillArc);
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
      for (const o of [segments, stroke, cancelMark, powerMark, ghost, dots, fallMark]) o.visible = false;
    },
    /**
     * shot: from shotFromDrag; path: from previewPath, or null (cancel);
     * drag: { from, to }, the press point and the pointer on the ground.
     * `uiScale` grows the cancel circle as the camera zooms out, so it keeps
     * its size on screen and always matches where releasing cancels.
     */
    show(hero, shot, path, drag, uiScale = 1) {
      group.visible = true;
      turnRing.hide();
      // The drag stroke and the cancel circle, at the press point.
      stroke.visible = true;
      stripMatrix(drag.from, drag.to, A.lineWidth * uiScale * 0.6).decompose(stroke.position, stroke.quaternion, stroke.scale);
      cancelMark.visible = true;
      cancelMark.scale.set(uiScale, 1, uiScale);
      cancelMark.position.set(drag.from.x, Y, drag.from.z);
      cancelMat.opacity = shot.cancel ? A.cancelActiveOpacity : A.cancelOpacity;

      const on = !!path;
      for (const o of [segments, powerMark, ghost, dots]) o.visible = on;
      fallMark.visible = on && path.fell;
      if (!on) return;

      // Power ring round the hero.
      powerMark.position.set(hero.x, r, hero.z);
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
      ghost.visible = !path.fell;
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
