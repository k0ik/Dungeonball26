// Lighting (design doc: "Visuals: warmth and mood"). The floor and walls are
// flat-coloured and unlit, so they get light "pools" in their shader instead
// of real lights: a warm torch pool around your ball, tinted pools under
// enemies, a gold one under each closed chest, a low red one under red
// barrels, and a brief bright flash where something blows up. The rest of
// the board dims a little toward the ambient level. Pools are cheap (a short
// loop in the fragment shader), so only your ball (and each flash) carries a
// real point light, for the round objects it passes.

import * as THREE from 'three';
import { CONFIG } from '../config.js';

const L = CONFIG.lighting;
const MAX = L.maxPools;

const uniforms = {
  uPoolPos: { value: Array.from({ length: MAX }, () => new THREE.Vector3()) }, // x, z, radius
  uPoolCol: { value: Array.from({ length: MAX }, () => new THREE.Vector3()) }, // colour × strength
  uPoolCount: { value: 0 },
  uAmbient: { value: new THREE.Vector3(1, 1, 1) },
};

/**
 * Light a flat (MeshBasicMaterial) floor or wall material by the pools.
 * Chains any onBeforeCompile already set (seeThrough), and keys the program
 * cache so lit and unlit variants never share a shader.
 */
export function litByPools(material) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prev?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPoolWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPoolWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPoolWorld;
uniform vec3 uPoolPos[${MAX}];
uniform vec3 uPoolCol[${MAX}];
uniform int uPoolCount;
uniform vec3 uAmbient;
vec3 poolLight() {
  vec3 light = uAmbient;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uPoolCount) break;
    float d = length(vPoolWorld.xz - uPoolPos[i].xy) / uPoolPos[i].z;
    float k = clamp(1.0 - d, 0.0, 1.0);
    light += uPoolCol[i] * k * k;
  }
  return max(light, uAmbient * 0.35); // (a torch's gain can take light away: see setTorch)
}`,
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= poolLight();');
  };
  material.customProgramCacheKey = () => `pools|${prevKey()}`;
  return material;
}

/**
 * The scene's lights and pools. `update(dt, hero, balls, statics, exits)` each frame
 * gathers the pools nearest your ball (up to lighting.maxPools) and eases
 * any flashes out; `flash(x, z)` marks an explosion.
 */
export function createLighting(scene) {
  scene.add(new THREE.AmbientLight(0xffffff, L.ambientLight));
  const sun = new THREE.DirectionalLight(0xffffff, L.sunLight);
  sun.position.set(-4, 10, 6);
  scene.add(sun);
  // Your ball's torch, for the round objects nearby (barrels, enemies, chests).
  const torch = new THREE.PointLight(L.torchColor, L.torchLight, L.torchRadius, 1.2);
  scene.add(torch);
  // One shared real light for the latest flash.
  const flashLight = new THREE.PointLight(L.flashColor, 0, L.flashRadius, 1.2);
  scene.add(flashLight);

  let ambient = L.ambient; // the level's theme can change it (setAmbient)
  uniforms.uAmbient.value.setScalar(ambient);
  const tint = new THREE.Vector3(1, 1, 1); // its colour
  const torchCol = new THREE.Color(L.torchColor);
  let torchPool = L.torchPool; // the theme can change these (setTorch)
  let poolScale = 1;
  let swordColor = L.itemPools.sword.color;
  let objectLight = 1;
  const bright = torchCol.clone().multiplyScalar(torchPool);
  const dark = bright.clone();
  torchPool = 1;
  const flashCol = new THREE.Color(L.flashColor);
  const exitCol = new THREE.Color(L.exitColor);
  const lavaCol = new THREE.Color(L.lavaColor);
  const tmp = new THREE.Color();
  let flashes = [];
  let clock = 0;
  let cut = 0; // 0 normal .. 1 the kill cam's darkness
  let cutOn = false;
  const chestGlow = new WeakMap(); // chest -> its glow, 1 lit .. 0 out
  const candidates = [];

  function add(x, z, radius, color, strength) {
    if (color !== torchCol) strength *= poolScale;
    candidates.push({ x, z, radius, r: color.r * strength, g: color.g * strength, b: color.b * strength });
  }

  return {
    /** The board's light away from any pool (a level theme's: the dungeon's dark, the meadow's daylight). */
    setAmbient(v, [r, g, b] = [1, 1, 1]) {
      ambient = v;
      tint.set(r, g, b);
      uniforms.uAmbient.value.copy(tint).multiplyScalar(v);
    },
    /**
     * A theme's torchlight: its colour, how strongly your torch lights the
     * floor, and a scale on every other pool (enemies, chests, lava...).
     * Under a brighter board the pools need less to read.
     */
    setTorch({ color = L.torchColor, pool = L.torchPool, pools = 1, light = L.torchColor, gain = null, sword = L.itemPools.sword.color, lightScale = 1 } = {}) {
      objectLight = lightScale; // (the torch on the round objects nearby)
      swordColor = sword;
      // `gain`: the pool's [r, g, b] outright, in linear light. A negative blue
      // soaks up the ambient's blue near the flame, so blue slate turns amber
      // under it instead of mauve.
      if (gain) {
        bright.setRGB(...gain, THREE.LinearSRGBColorSpace);
        pool = 1;
      } else bright.set(color).multiplyScalar(pool);
      // In the dark there's no ambient to work against: the plain torch.
      dark.set(gain ? L.torchColor : color).multiplyScalar(gain ? L.torchPool : pool);
      pool = 1;
      torch.color.set(light); // (on the round objects nearby)
      torchPool = pool;
      poolScale = pools;
    },
    /** How lit the room is: 1, down to nearly 0 in the kill cam's cut. */
    get level() {
      return 1 + (L.cutAmbient / ambient - 1) * cut;
    },
    /** The kill cam's cut: the room's baseline light sinks (eased), leaving the pools. */
    setCut(on) {
      cutOn = on;
    },
    flash(x, z) {
      flashes.push({ x, z, t: 0 });
      flashLight.position.set(x, 1.2, z);
      flashLight.intensity = L.flashLight;
    },
    update(dt, hero, balls, statics, exits = [], lavas = [], items = []) {
      candidates.length = 0;
      dt = Math.max(0, dt);
      cut = cutOn ? Math.min(1, cut + dt / L.cutDarkenSeconds) : Math.max(0, cut - dt / L.cutDarkenSeconds);
      uniforms.uAmbient.value.copy(tint).multiplyScalar(ambient + (L.cutAmbient - ambient) * cut);
      flashes = flashes.filter((f) => (f.t += dt) < L.flashSeconds);
      for (const f of flashes) {
        const k = 1 - f.t / L.flashSeconds;
        add(f.x, f.z, L.flashPoolRadius, flashCol, L.flashPool * k * k);
      }
      flashLight.intensity = Math.max(0, flashLight.intensity - (L.flashLight * dt) / L.flashSeconds);
      torchCol.lerpColors(bright, dark, cut);
      // Your torch, out while you're a skull (knocked out).
      add(hero.x, hero.z, L.torchPoolRadius, torchCol, hero.inert ? 0 : torchPool);
      torch.position.set(hero.x, L.torchHeight, hero.z);
      torch.intensity = hero.inert ? 0 : L.torchLight * (objectLight + (1 - objectLight) * cut);
      for (const b of balls) {
        if (b.kind !== 'enemy' || b.dead) continue;
        const type = b.type && CONFIG.enemy.types[b.type];
        // An attacking Jekyll throws a strong red light round it.
        if (b.jekyllAttack) add(b.x, b.z, type.attackPoolRadius, tmp.set(type.attackColor), type.attackPool * (0.85 + 0.15 * Math.sin(clock * 14)));
        else add(b.x, b.z, L.enemyPoolRadius, tmp.set(type?.color ?? CONFIG.colors.enemy), L.enemyPool);
      }
      // The exit can glow (exitPool), pulsing slowly, so you can spot it from afar.
      clock += dt;
      const pulse = 1 - L.exitPulseDepth * 0.5 * (1 - Math.cos(clock * L.exitPulseHz * Math.PI * 2));
      if (L.exitPool > 0) for (const e of exits) add(e.col + 0.5, e.row + 0.5, L.exitPoolRadius, exitCol, L.exitPool * pulse);
      // Lava glows, flickering a little.
      for (const t of lavas) add(t.col + 0.5, t.row + 0.5, L.lavaPoolRadius, lavaCol, L.lavaPool * (0.85 + 0.15 * Math.sin(clock * 3.1 + t.col * 1.7 + t.row)));
      // Swords and shields on the floor.
      const breath = 1 - L.itemPulseDepth * 0.5 * (1 - Math.cos(clock * L.itemPulseHz * Math.PI * 2));
      for (const it of items) {
        const p = L.itemPools[it.kind];
        if (p) add(it.x, it.z, L.itemPoolRadius, tmp.set(it.kind === 'sword' ? swordColor : p.color), (p.pool * breath) / poolScale);
      }
      for (const s of statics) {
        if (s.kind === 'chest') {
          // An opened chest's light goes out, fading over chestFadeSeconds.
          const g = s.opened ? Math.max(0, (chestGlow.get(s) ?? 1) - dt / L.chestFadeSeconds) : 1;
          chestGlow.set(s, g);
          if (g > 0) add(s.x, s.z, L.chestPoolRadius, tmp.set(CONFIG.colors.chestGold), L.chestPool * g * g);
        }
        else if (s.kind === 'explosive') add(s.x, s.z, L.explosivePoolRadius, tmp.set(CONFIG.colors.explosive), L.explosivePool);
      }
      // Flashes and the torch first (they're added first), then the nearest
      // of the rest to your ball.
      const fixed = flashes.length + 1;
      const rest = candidates.slice(fixed).sort((a, b) => (a.x - hero.x) ** 2 + (a.z - hero.z) ** 2 - ((b.x - hero.x) ** 2 + (b.z - hero.z) ** 2));
      const chosen = candidates.slice(0, fixed).concat(rest).slice(0, MAX);
      chosen.forEach((p, i) => {
        uniforms.uPoolPos.value[i].set(p.x, p.z, p.radius);
        uniforms.uPoolCol.value[i].set(p.r, p.g, p.b);
      });
      uniforms.uPoolCount.value = chosen.length;
    },
  };
}
