// Arena cover consumes a normalized gameplay budget. Costs refer to collision-box
// dimensions, which often include empty space inside a prop.
import { FLIGHT_CLASSES } from './ballistics_flight.js';

const HARD_STOP = Infinity;

/** Game tuning: cover cost per metre of collider path. HARD_STOP ends the shot on contact. */
export const COVER_MATERIALS = Object.freeze({
  glass: 0.25,
  'thin wood': 0.5,
  'thick wood': 1,
  plasterboard: 0.5,
  'sheet metal': 0.75,
  'car body': 0.75,
  brick: HARD_STOP,
  concrete: HARD_STOP,
  'steel plate': HARD_STOP,
  flesh: HARD_STOP,
  'sandbag/dirt': 1,
  water: HARD_STOP,
});

const GLANCING_COST = 0.5; // game tuning, fractional extra cost at grazing incidence
const MAX_BEND = 0.08; // game tuning, radians
const HALF_PI = Math.PI / 2;
const UINT32_RANGE = 2 ** 32;
// Same integer LCG constants as src/destruct_fx.js. One draw per impact, no shared RNG state.
const RNG_MULTIPLIER = 1664525, RNG_INCREMENT = 1013904223;

function inRange(value, max) {
  if (!Number.isFinite(value) || value < 0 || value > max) {
    throw new RangeError('Impact value outside its finite input range');
  }
  return value;
}

function impactEnergy(impact, profile) {
  if ((impact.speed === undefined) === (impact.energyFraction === undefined)) {
    throw new RangeError('Supply exactly one of speed and energyFraction');
  }
  if (impact.speed === undefined) return inRange(impact.energyFraction, 1);
  return Math.min(1, inRange(impact.speed, Infinity) / profile.muzzleVel) ** 2;
}

/** Resolve one seeded cover encounter into caller-owned out. See the design notes for units. */
export function resolveImpact(impact, out) {
  const { calibre, material, seed } = impact;
  if (typeof calibre !== 'string' || !Object.hasOwn(FLIGHT_CLASSES, calibre)) throw new RangeError('Unknown calibre');
  if (typeof material !== 'string' || !Object.hasOwn(COVER_MATERIALS, material)) throw new RangeError('Unknown material');
  if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32_RANGE) throw new RangeError('Expected a uint32 seed');
  const profile = FLIGHT_CLASSES[calibre], energy = impactEnergy(impact, profile);
  const thickness = inRange(impact.thickness, Infinity);
  const incidence = inRange(impact.incidence, HALF_PI);
  // Path length already includes obliquity. Incidence adds only a bounded gameplay penalty.
  const cost = thickness === 0 ? 0 : COVER_MATERIALS[material] * thickness
    * (1 + GLANCING_COST * incidence / HALF_PI) / profile.coverPower;
  const left = Math.max(0, energy - cost);
  const bend = left > 0 ? MAX_BEND * (energy - left) / energy : 0;
  out.penetrates = left > 0;
  out.exitEnergyFraction = left;
  out.exitSpeedFraction = Math.sqrt(left);
  out.damageMultiplier = left;
  out.deflectionRad = bend;
  out.deflectionTurn = bend > 0 ? ((Math.imul(seed, RNG_MULTIPLIER) + RNG_INCREMENT) >>> 0) / UINT32_RANGE : 0;
  return out;
}
