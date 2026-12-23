// Nam Wai, scene pass: what stands outside a village house (scanned CC0 models, src/scene_props.js): gas bottles,
// crates, planters, a watering can, a loaded hand truck. They go where the bicycles already lean on walls
// (NW_PROPS.bikes), in line with each bicycle and as close to the wall as it is, and bags beside the litter
// bins. Nothing has a collider; a spot that falls inside something solid is left out. On High and Ultra only.
import { NW_PROPS as P } from './namwai_props_tune.js';
import { sceneProp, sceneLevel, sceneHas, crateStack, boxStack, handTruck, bagPile, frameAt } from './scene_props.js';

const REACH = 1.45;                           // from a bicycle's middle to the first thing beyond its wheel (m)
const solidAt = (cols, x, y, z) => cols.some((c) => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && c.maxY > y + 0.2 && c.minY < y + 0.8);

// One household's things beside bicycle i, on the ground line `h`.
const SETS = [
  (b, at, h, ry) => { for (const [u, t] of [[REACH, 0.8], [REACH + 0.46, 2.3]]) { const [x, z] = at(u, 0); sceneProp(b, 'sc_lpg', x, h(x, z), z, { ry: t }); } const [x, z] = at(-REACH, 0); sceneProp(b, 'sc_jerry', x, h(x, z), z, { ry: ry + 0.4 }); },
  (b, at, h, ry) => { const [x, z] = at(REACH, 0); crateStack(b, x, h(x, z), z, ry, 3, x); const [x2, z2] = at(-REACH - 0.1, 0); boxStack(b, x2, h(x2, z2), z2, ry, 3, z2, 1); },
  (b, at, h, ry) => {
    const [x, z] = at(REACH + 0.2, 0), y = h(x, z);
    sceneProp(b, 'sc_planter', x, y, z, { ry, s: 1.1 });
    for (const d of [-0.26, 0.04, 0.3]) { const [px, pz] = at(REACH + 0.2 + d, 0); sceneProp(b, 'pot_plant', px, y + 0.38, pz, { s: 2.2, ry: d * 7 }); }
    const [cx, cz] = at(-REACH + 0.1, 0); sceneProp(b, 'sc_wateringcan', cx, h(cx, cz), cz, { ry: ry + 1 });
  },
  (b, at, h, ry) => { const [x, z] = at(-REACH - 0.1, 0); handTruck(b, x, h(x, z), z, ry + Math.PI / 2, 2, x); const [x2, z2] = at(REACH, 0); crateStack(b, x2, h(x2, z2), z2, ry + 0.2, 2, z2); const [x3, z3] = at(REACH + 0.6, 0); sceneProp(b, 'sc_jerry', x3, h(x3, z3), z3, { ry: 1 }); },
];

export function namwaiScene(b, g) {
  if (!sceneLevel() || !sceneHas('sc_lpg')) return 0;
  const cols = b.colliders;
  let n = 0;
  (P.bikes || []).forEach(([x, z, yaw], i) => {
    const free = (px, pz) => !solidAt(cols, px, g.heightAt(px, pz), pz);
    const at = frameAt(x, z, yaw), ends = [at(REACH, 0), at(-REACH, 0), at(REACH + 0.6, 0)];
    if (!ends.every(([px, pz]) => free(px, pz))) return;
    SETS[i % SETS.length](b, at, (px, pz) => g.heightAt(px, pz) - 0.01, yaw);
    n++;
  });
  for (const [i, [x, z]] of P.bin.entries()) if (!solidAt(cols, x + 0.7, g.heightAt(x + 0.7, z), z)) bagPile(b, x + 0.7, g.heightAt(x + 0.7, z) - 0.01, z + 0.1, 2 + (i % 2), 40 + i);
  return n;
}
