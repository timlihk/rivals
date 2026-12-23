// The stage list of the look-development harness (?show=<name>). Pure: names, one-line
// descriptions and the module that owns each stage; src/lookdev_stages.js binds them to code.

export const STAGES = Object.freeze({
  mats: { file: 'src/lookdev_stage_mats.js', what: 'every world material on a sphere and an upright 1 m panel, sorted by class' },
  props: { file: 'src/lookdev_stage_props.js', what: 'a line-up of every prop builder and prop model, with a 1.8 m soldier for scale' },
  weapon: { file: 'src/lookdev_stage_weapon.js', what: 'one first-person weapon (&w=) at hip and aim, and a soldier holding it at 3 m' },
  hands: { file: 'src/lookdev_stage_hands.js', what: 'close-up of the hand on the fore-end, glove and sleeve under map lighting' },
  soldier: { file: 'src/lookdev_stage_soldier.js', what: 'the soldier at 2, 10, 30 and 60 m, front and three-quarter' },
  enemies: { file: 'src/lookdev_stage_enemies.js', what: 'a match opponent on fixed real-map sightlines' },
  fx: { file: 'src/lookdev_stage_fx.js', what: 'a range of 1.5 m blocks, one per impact material, to shoot from the page' },
  ground: { file: 'src/lookdev_stage_ground.js', what: '40 m strips of every ground and deck material with shadow-casting boxes' },
  map: { file: 'src/lookdev_stage_map.js', what: 'the real map with no HUD and no bots, free camera' },
});
export const STAGE_NAMES = Object.freeze(Object.keys(STAGES));
export const FALLBACK_STAGE = 'mats';

// { name, fallback } - an unknown or missing name falls back to the material gallery and says so.
export function resolveStage(name) {
  const k = typeof name === 'string' ? name.trim().toLowerCase() : '';
  if (Object.hasOwn(STAGES, k)) return { name: k, fallback: false };
  return { name: FALLBACK_STAGE, fallback: true, asked: k };
}
