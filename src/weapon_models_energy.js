// Energy weapon family: ARC CASTER (tesla coil gun, weapon_models_tesla.js), FROSTBITE RAY (cryo
// projector, weapon_models_freeze.js) and RICOCHET DISC (disc launcher, weapon_models_disc.js).
// Shared hardware lives in weapon_energy_kit.js / weapon_energy_common.js; this module re-exports the
// builders and the legacy helpers other modules import.
export { buildTesla } from './weapon_models_tesla.js';
export { buildFreeze } from './weapon_models_freeze.js';
export { buildDiscLauncher } from './weapon_models_disc.js';
export { accents, glowMat, fuseGlow as fuse } from './weapon_energy_common.js';
