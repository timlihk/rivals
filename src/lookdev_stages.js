// Binds the stage names of src/lookdev_registry.js to their code.
import { stage as mats } from './lookdev_stage_mats.js';
import { stage as props } from './lookdev_stage_props.js';
import { stage as weapon } from './lookdev_stage_weapon.js';
import { stage as hands } from './lookdev_stage_hands.js';
import { stage as soldier } from './lookdev_stage_soldier.js';
import { stage as enemies } from './lookdev_stage_enemies.js';
import { stage as fx } from './lookdev_stage_fx.js';
import { stage as ground } from './lookdev_stage_ground.js';
import { stage as map } from './lookdev_stage_map.js';

export const STAGE_IMPL = Object.freeze({ mats, props, weapon, hands, soldier, enemies, fx, ground, map });
