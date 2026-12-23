// Motion trails (design doc: Effects): a fast ball leaves a short streak
// behind it, a tapered ribbon at the height of its middle that fades out
// along its length, fainter the slower the ball (none below
// render.trails.minSpeed). Your ball's is white; an enemy's is its colour.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const MAX = 48; // points per trail (a 120 Hz screen lays 36 in its 0.3 s: at 24 the tail was cut off mid-fade, bluntly)

export function createTrails(scene) {
  const T = CONFIG.render.trails;
  const trails = new Map(); // ball -> { points: [{ x, z, t }], mesh, pos, col, color }
  const white = new THREE.Color(0xffffff);

  function make(ball) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(MAX * 2 * 3);
    const col = new Float32Array(MAX * 2 * 4);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    const index = [];
    for (let i = 0; i < MAX - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    const color = ball.kind === 'hero' ? white.clone() : new THREE.Color((ball.type && CONFIG.enemy.types[ball.type]?.color) ?? CONFIG.colors.enemy).lerp(white, 0.35);
    return { points: [], mesh, pos, col, color, time: 0 };
  }

  return {
    /**
     * Follow `balls` (the world's), `dt` seconds on. `hidden` (a kill cam):
     * no trails at all (its close-up cropped them oddly), and each starts
     * afresh once it's over.
     */
    update(balls, dt, hidden = false) {
      if (!T.on) return;
      if (hidden) {
        for (const tr of trails.values()) {
          tr.points.length = 0;
          tr.mesh.geometry.setDrawRange(0, 0);
        }
        return;
      }
      const live = new Set(balls);
      for (const [ball, tr] of trails) {
        if (live.has(ball)) continue;
        scene.remove(tr.mesh);
        tr.mesh.geometry.dispose();
        tr.mesh.material.dispose();
        trails.delete(ball);
      }
      for (const ball of balls) {
        let tr = trails.get(ball);
        const speed = Math.hypot(ball.vx, ball.vz);
        if (!tr) {
          if (speed < T.minSpeed) continue;
          tr = make(ball);
          trails.set(ball, tr);
        }
        tr.time += dt;
        // A point each frame while it's moving fast (and its centre's over the floor).
        if (!ball.fallen && !ball.inert && speed >= T.minSpeed) tr.points.unshift({ x: ball.x, z: ball.z, t: tr.time, s: Math.min(1, (speed - T.minSpeed) / (T.fullSpeed - T.minSpeed)) });
        // Old points fade away; a ball that stops lets its trail run out.
        // (While it's fast it keeps at least the last frame's point, so a slow frame rate still shows a streak.)
        const keep = speed >= T.minSpeed ? 2 : 0;
        while (tr.points.length > keep && (tr.points.length > MAX || tr.time - tr.points[tr.points.length - 1].t > T.seconds)) tr.points.pop();
        const n = tr.points.length;
        if (n < 2) {
          tr.mesh.geometry.setDrawRange(0, 0);
          continue;
        }
        // The head follows the ball where it is now.
        tr.points[0].x = ball.x;
        tr.points[0].z = ball.z;
        const r = ball.radius;
        const y = r;
        for (let i = 0; i < n; i++) {
          const p = tr.points[i];
          const q = tr.points[Math.min(n - 1, i + 1)];
          const o = tr.points[Math.max(0, i - 1)];
          let dx = o.x - q.x;
          let dz = o.z - q.z;
          const len = Math.hypot(dx, dz) || 1;
          dx /= len;
          dz /= len;
          // 0 at the head, 1 at the tail: by how old the point is, and always
          // by how far along the trail it is, so the trail narrows to a point
          // and fades to nothing at its end however few points it has (it used
          // to end in a blunt, bright edge, your report).
          const age = Math.min(1, Math.max((tr.time - p.t) / T.seconds, i / (n - 1)));
          const w = r * T.width * (1 - age) ** T.taper;
          const a = T.opacity * (1 - age) ** T.fade * p.s;
          for (let side = 0; side < 2; side++) {
            const sgn = side ? -1 : 1;
            const k = (i * 2 + side) * 3;
            tr.pos[k] = p.x - dz * w * sgn;
            tr.pos[k + 1] = y;
            tr.pos[k + 2] = p.z + dx * w * sgn;
            const c = (i * 2 + side) * 4;
            tr.col[c] = tr.color.r;
            tr.col[c + 1] = tr.color.g;
            tr.col[c + 2] = tr.color.b;
            tr.col[c + 3] = a;
          }
        }
        const g = tr.mesh.geometry;
        g.attributes.position.needsUpdate = true;
        g.attributes.color.needsUpdate = true;
        g.setDrawRange(0, (n - 1) * 6);
      }
    },
    /** Break `ball`'s trail (it went through a portal: no streak across the map). */
    cut(ball) {
      const tr = trails.get(ball);
      if (!tr) return;
      tr.points.length = 0;
      tr.mesh.geometry.setDrawRange(0, 0);
    },
    /** Drop every trail (a level change). */
    clear() {
      for (const tr of trails.values()) {
        scene.remove(tr.mesh);
        tr.mesh.geometry.dispose();
        tr.mesh.material.dispose();
      }
      trails.clear();
    },
  };
}
