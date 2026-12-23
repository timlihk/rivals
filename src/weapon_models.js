// Weapon model registry: id -> builder(M). Each builder returns
// { group, muzzle, sightY, parts: { mag, bolt, pump, cyl, hammer, rocket, carrier, ocular, spin, drum, arrow,
//   string, pilot, glow, disc, rockets, screen, charge, button, light }, hands: { r, l },
//   grip: { r, l } (arm grip styles), follow (hand poses carried by moving parts), port (ejection port),
//   hip, hipRot, adsZ, kick, magDrop, flashCol, pumpTravel, boltTravel, stringTravel, brass }.
// spin (minigun barrels, tesla / freeze rings) and drum (launcher) have their origin on their rotation axis
// (rotate about z); string (crossbow) rests drawn and moves stringTravel towards -Z when released.
// glow (tesla, freeze, disc, homing) is ONE mesh with its own emissive material (the game drives its
// emissiveIntensity); screen (homing lock panel) and light (limpet blinker) also own their materials.
// disc: the loaded disc, origin at its centre, turns about its own y axis. rockets: array of 4 nose meshes.
// charge (held limpet group), button (detonator button, pressed by moving it down a few mm).
// follow.l = { part, pose }: during a reload the left hand blends onto that part (e.g. the mag) and rides it.
// hands.r / hands.l: [gripX, gripY, gripZ, elbowX, elbowY, elbowZ, axisX, axisY, axisZ, palmX, palmY, palmZ]
// in gun space (see viewmodel_arms.js); the opponent (soldier_pose.js) uses the first three as grip points.
import { SERVICE_BASE } from './config_service.js';
import { buildAR } from './weapon_models_ar.js';
import { buildShotgun, buildSniper } from './weapon_models_long.js';
import { buildRevolver, buildKnife } from './weapon_models_side.js';
import { buildBazooka, buildRailgun, buildPlasma } from './weapon_models_heavy.js';
import { buildMinigun, buildFlamer } from './weapon_models_minigun.js';
import { buildGrenadeLauncher, buildCrossbow } from './weapon_models_launch.js';
import { buildTesla, buildFreeze, buildDiscLauncher } from './weapon_models_energy.js';
import { buildSticky, buildHoming } from './weapon_models_gadget.js';
import { buildGrapple, buildDrone, buildShrink } from './specials_models.js';
import { finishWeapon } from './weapon_markings.js';

const RAW_BUILDERS = {
  ar: buildAR, shotgun: buildShotgun, sniper: buildSniper, bazooka: buildBazooka,
  railgun: buildRailgun, plasma: buildPlasma, revolver: buildRevolver, knife: buildKnife,
  minigun: buildMinigun, gl: buildGrenadeLauncher, crossbow: buildCrossbow, flamer: buildFlamer,
  tesla: buildTesla, freeze: buildFreeze, sticky: buildSticky, disc: buildDiscLauncher, homing: buildHoming,
  grapple: buildGrapple, drone: buildDrone, shrink: buildShrink,
};

// Every builder gets the engraved markings and the red-dot reticle data (weapon_markings.js); the
// signature and return value are unchanged: builder(M) -> { group, muzzle, ... }.
export const PROCEDURAL_BUILDERS = Object.fromEntries(Object.entries(RAW_BUILDERS).map(([id, b]) => [id, finishWeapon(id, b)]));
export const WEAPON_BUILDERS = { ...PROCEDURAL_BUILDERS, ...Object.fromEntries(
  Object.entries(SERVICE_BASE).map(([id, base]) => [id, PROCEDURAL_BUILDERS[base]])),
  dronegun: PROCEDURAL_BUILDERS.drone, // the drone's own gun is never held: its icon is the drone controller
};
