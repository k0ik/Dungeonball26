// Freeing a model's GPU memory. Taking a mesh out of the scene doesn't free
// its geometry, materials or textures: three.js keeps them on the GPU until
// they're disposed. Levels, enemies, barrels and the shop's goods were all
// removed without it, so the game's GPU memory grew level after level (37
// geometries at the start, nearly 2,000 ten levels on) until a phone took the
// WebGL context away. Something still in use that shares one of these is
// simply uploaded again when it's next drawn.

const MAPS = ['map', 'alphaMap', 'emissiveMap', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap'];

/** Dispose every geometry, material and texture in `root`'s tree (not shared gradient maps). */
export function disposeTree(root) {
  if (!root) return;
  const geos = new Set();
  const mats = new Set();
  root.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => mats.add(x));
    else if (m) mats.add(m);
  });
  const texs = new Set();
  for (const m of mats) {
    for (const k of MAPS) if (m[k]?.isTexture) texs.add(m[k]);
    for (const u of Object.values(m.uniforms ?? {})) if (u?.value?.isTexture) texs.add(u.value);
  }
  for (const g of geos) g.dispose();
  for (const m of mats) if (!m.userData?.keep) m.dispose();
  for (const t of texs) if (!t.userData?.keep) t.dispose();
}
