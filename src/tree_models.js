// Trees a player stands next to at Hillside School and in Headland Park, as models (round 4 props pass): two
// broad-leaved trees and a palm, each a few thousand triangles of trunk, limbs and leaf sprays, in the pack-only
// prop group 'f4near'. (Tried on the Peak in round 4 and taken out, when the tree still stood on its box with the roots in
// the air; back on the Peak's plaza planters since it stands in the bed: src/peak_foliage.js.) A map asks for a
// tree where it used to build one from leaf cards; without the pack (the single-file page, a pack that failed)
// the answer is false and the map builds its own tree as before. Drawn only: trees have no colliders on these maps.
import { hasProp, placeProp } from './assets_props.js';

// h: the model's height in metres at scale 1 (tools/f4-tree-finish.mjs --h); r: how far its crown reaches from the
// trunk; tris: its triangles (the tool prints them); foot: how far the trunk's foot stands above the lowest point of
// the model's box (a few leaf cards of 'f4_tree_a' hang 1.13 m below its roots, and a prop is placed by its box,
// so the tree stood that far above the bed with its root ball in the air); sink: how much of the root ball goes
// into the ground
export const TREE_MODELS = Object.freeze({
  // 'upright': a clear trunk with the crown overhead, for a planter by a wall or a walk; 'broad' adds the low,
  // spreading tree, which needs a lawn's room
  upright: Object.freeze([{ key: 'f4_tree_a', h: 8.5, r: 4.3, tris: 8400, foot: 1.135, sink: 0.3 }]),
  broad: Object.freeze([{ key: 'f4_tree_a', h: 8.5, r: 4.3, tris: 8400, foot: 1.135, sink: 0.3 }, { key: 'f4_tree_b', h: 7, r: 5.1, tris: 2800 }]),
  palm: Object.freeze([{ key: 'f4_palm', h: 8, r: 1.8, tris: 4700 }]),
});
// Triangles of model trees one map may place: each tree is merged into the world's static geometry and drawn again
// into the sun's shadow, and 48 trees of up to 20,000 triangles cost 1.6 ms a frame on Headland Park (High).
export const TREE_MODEL_BUDGET = 60000;
// Model trees are for the full desktop tiers: the tablet and the lower tiers keep the trees built from leaf cards.
export const TREE_MODEL_TIERS = Object.freeze(['high', 'ultra']);
const richNow = () => TREE_MODEL_TIERS.includes(globalThis.__game?.qualityLevel);

const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

// The model for a tree of `kind` at (x, z): the same place always gets the same species. null: none loaded.
export function treeModelFor(kind, x, z, has = hasProp) {
  const list = (TREE_MODELS[kind] || []).filter((m) => has(m.key));
  return list.length ? list[Math.floor(hash(x, z) * list.length) % list.length] : null;
}

// Collects the trees a map wants as models and places them in one go.
// want() -> true when the tree will be a model (the caller then skips its own: past the triangle budget, on a
// lighter tier or without the pack it is false); flush(b) places them.
// height: how tall the tree may stand; reach: how far its crown may spread (a planter by a wall), which wins.
export function treeQueue(budget = TREE_MODEL_BUDGET, has = hasProp, rich = richNow()) {
  const list = [];
  let left = rich ? budget : 0;
  return {
    get count() { return list.length; },
    get placed() { return list.map((t) => ({ ...t })); },
    want(kind, x, y, z, height, ry = 0, reach = Infinity) {
      const model = left > 0 ? treeModelFor(kind, x, z, has) : null;
      if (!model || model.tris > left) return false;
      left -= model.tris;
      const s = Math.min(height / model.h, reach / model.r);
      list.push({ key: model.key, x, y: y - ((model.foot || 0) + (model.sink || 0)) * s, z, s, ry });
      return true;
    },
    flush(b) {
      for (const t of list) placeProp(b, t.key, t.x, t.y, t.z, { s: t.s, ry: t.ry });
      return list.length;
    },
  };
}
