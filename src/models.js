// Model entry points used by the rest of the game. The weapons, arms and their materials live in
// weapon_*.js and viewmodel_arms.js (the opponent is soldier*.js); this module re-exports them.
export { makeModelMaterials } from './weapon_materials.js';
export { buildArm, poseArm } from './viewmodel_arms.js';
export { WEAPON_BUILDERS, PROCEDURAL_BUILDERS } from './weapon_models.js';
export { buildGrenade, buildRocket, buildBolt, buildGrenade40, buildArrow } from './weapon_models_ammo.js';
export { buildCharge, buildDisc, buildHomingRocket } from './weapon_models_ammo2.js';
