// Two copies of a finish for the Hillside School map: one that only the high and ultra tiers draw and one
// that only the tiers below them draw (src/school_fx.js: fx.sunIn > 1). A prop can then have a richer body on
// the desktop tiers while the tablet tier keeps the plain one it had and pays for neither. The copies share
// the original's shader hooks and userData flags. The switch is made on the meshes that use a copy, not on
// the material, so every pass honours it.
// The passes that run once, at load, cannot: they take every mesh they find for the whole map. A high-tier
// copy left in one of them reaches the tablet tier, so the high-tier copies are kept out of all three:
//   - the planar mirror of the wet paving is built once from every world mesh whose material is not flagged
//     noMirror, and its scene is never switched with the tier (src/pier_mirrors.js);
//   - the baked bounce light paints every mesh whose material is not flagged noAO into its voxels
//     (src/gi_albedo.js);
//   - the rain-cover height map is a top-down render of whatever is drawn at load (src/weather_cover_gpu.js),
//     so a high-tier copy is not drawn until the frame hook below shows it.
// The plain copies stay in all three, as the plain props always were.
import { SC_FRAME } from './school_fx.js';

const HI = new Set(), LO = new Set();
const copy = (m, list) => {
  const c = m.clone();
  c.onBeforeCompile = m.onBeforeCompile;
  c.customProgramCacheKey = m.customProgramCacheKey;
  // Own flags, not the original's: the baked-light hook (src/gi_shader.js) skips a material whose userData
  // already says it is hooked, and a copy that shared the original's userData would never receive it.
  c.userData = { ...m.userData };
  if (m.userData.aoHooks) c.userData.aoHooks = m.userData.aoHooks;
  if (list === HI) { c.userData.noMirror = true; c.userData.noAO = true; c.visible = false; }
  list.add(c);
  return c;
};
// A copy drawn on the high and ultra tiers only.
export const scHi = (m) => copy(m, HI);
// A copy drawn on the tablet, medium and low tiers only.
export const scLo = (m) => copy(m, LO);
// Both copies of one finish (one pair per finish, however often it is asked for).
const SPLIT = new Map();
export const scSplit = (m) => {
  let s = SPLIT.get(m);
  if (!s) { s = { hi: scHi(m), lo: scLo(m) }; SPLIT.set(m, s); }
  return s;
};
// The copies made so far, for the triangle budget test (test/school_tier.test.mjs).
export const scTierCopies = () => ({ hi: [...HI], lo: [...LO] });
// When the running tier changes (fx.sunIn > 1: the high and ultra tiers), show that tier's meshes and hide
// the other's. Until the first call the plain copies are drawn and the high-tier ones are not.
let shown = null, lastScope = null;
export const scTierFrame = (game, fx) => {
  const on = fx.sunIn > 1;
  const scope = game.world ?? game.scene;
  if (on === shown && scope === lastScope) return;
  shown = on;
  lastScope = scope;
  for (const m of HI) m.visible = on;
  game.scene?.traverse((o) => {
    const m = o.material;
    if (m && !Array.isArray(m)) { if (HI.has(m)) o.visible = on; else if (LO.has(m)) o.visible = !on; }
  });
};
SC_FRAME.push(scTierFrame);
