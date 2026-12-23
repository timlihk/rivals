// Deterministic Package B controller replay & measurement helper.
// Pins gameplay body, eye, aim, player.fov, gameplay camera matrices/FOV, muzzleWorld(),
// grapple origin/dir, shrink-ray muzzle origin, fillState(), and game.noise() BEFORE Package B changes.
import crypto from 'node:crypto';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { createInputHarness, cachedWorld } from './movement_replay.mjs';
import { seedRandom } from './bot_sim.mjs';

const { Player } = await import('../../src/player.js');
const { Physics } = await import('../../src/physics.js');
const { Arsenal } = await import('../../src/weapons.js');
const { GRAPPLE } = await import('../../src/config_specials.js');
const { fillState } = await import('../../src/net_states.js');
const { cleanMsg } = await import('../../src/net_validate.js');
const { setMatchRules } = await import('../../src/rules.js');

const FLAT_FLOOR = { minX: -120, minY: -1, minZ: -120, maxX: 120, maxY: 0, maxZ: 120, surface: 'stone' };
const noop = () => {};

export function createPinGame({ boxes, world, rules = 'standard', weapon = 'ar', seed = 5467 } = {}) {
  seedRandom(seed);
  const noiseLog = [];
  const stepCalls = [];
  let g;
  if (world) {
    g = {
      map: world.map, nav: world.nav, physics: world.physics,
      time: 0, state: 'live', mode: 'duel', round: 1, qualityLevel: 'low',
      myId: 1,
      noise: (x, y, z, loud, id) => noiseLog.push([x, y, z, loud, id]),
      onPlayerHurt: noop, onPlayerDeath: noop,
      squad: { update: noop },
      gadgets: { lock: { locking: false, locked: false }, stickies: { list: [], armed: () => [] } },
      roster: { localId: 1, me: 1, list: [], hostile: () => false },
      audio: {
        jump: noop, land: noop,
        step: (run, pan, dist, ent, foot, hint) => stepCalls.push({ t: g.time, run: !!run, foot, hint: hint ? { ...hint } : null }),
        tone: noop,
      },
    };
  } else {
    g = {
      map: { bounds: { minX: -120, maxX: 120, minZ: -120, maxZ: 120 } },
      nav: null,
      physics: new Physics(boxes || [FLAT_FLOOR]),
      time: 0, state: 'live', mode: 'duel', round: 1, qualityLevel: 'low',
      myId: 1,
      noise: (x, y, z, loud, id) => noiseLog.push([x, y, z, loud, id]),
      onPlayerHurt: noop, onPlayerDeath: noop,
      squad: { update: noop },
      gadgets: { lock: { locking: false, locked: false }, stickies: { list: [], armed: () => [] } },
      roster: { localId: 1, me: 1, list: [], hostile: () => false },
      audio: {
        jump: noop, land: noop,
        step: (run, pan, dist, ent, foot, hint) => stepCalls.push({ t: g.time, run: !!run, foot, hint: hint ? { ...hint } : null }),
        tone: noop,
      },
    };
  }
  setMatchRules(g, { rp: rules });
  g.camera = new PerspectiveCamera(80, 16 / 9, 0.05, 500);
  g.camera.rotation.order = 'YXZ';
  g.vmCamera = new PerspectiveCamera(50, 16 / 9, 0.01, 12);
  const vmGroup = new Group();
  const holder = new Group();
  holder.add(vmGroup);
  g.vmCamera.add(holder);
  const ars = Object.create(Arsenal.prototype);
  ars.game = g;
  ars.current = weapon;
  ars.states = {
    [weapon]: { reloading: false, def: { id: weapon, melee: false } },
    grapple: { reloading: false, def: { id: 'grapple', melee: false } },
    shrink: { reloading: false, def: { id: 'shrink', melee: false } },
  };
  ars.spin = { spin: 0 };
  ars.flameT = 0;
  ars.arcT = 0;
  ars.ads = 0;
  ars.feel = { camP: { x: 0 }, camY: { x: 0 }, camR: { x: 0 } };
  ars.models = {
    [weapon]: { holder, group: vmGroup, muzzle: new Vector3(0.08, -0.06, -0.52), hip: [0.11, -0.12, -0.25], sightY: 0.08, adsZ: -0.19, arms: {}, parts: {} },
    grapple: { holder, group: vmGroup, muzzle: new Vector3(0.06, -0.05, -0.45), hip: [0.11, -0.12, -0.25], sightY: 0.08, adsZ: -0.19, arms: {}, parts: {} },
    shrink: { holder, group: vmGroup, muzzle: new Vector3(0.07, -0.04, -0.48), hip: [0.11, -0.12, -0.25], sightY: 0.08, adsZ: -0.19, arms: {}, parts: {} },
  };
  g.arsenal = ars;
  g.netSync = { pingField: () => 12 };
  const player = new Player(g);
  player.id = 1;
  g.player = player;
  return { g, player, ars, noiseLog, stepCalls };
}

const _eye = new Vector3();
const _aim = new Vector3();
const _muz = new Vector3();
const _gPt = new Vector3();
const _gDir = new Vector3();
const _gOrig = new Vector3();
const _sMuz = new Vector3();
const _hit = {};

export function sampleGameplayFrame(g, player, ars, noiseLog, settings, drawHook = null) {
  const b = player.body;
  const dt = 1 / 60;
  player.applyCamera(g.camera, settings, g.time);
  ars.applyFeel(g.camera);
  g.vmCamera.updateProjectionMatrix();
  g.vmCamera.updateMatrixWorld(true);

  const vm = ars.models[ars.current];
  vm.holder.position.set(0.11 * (1 - player.ads), -0.12 - 0.02 * player.sprintT, -0.25 + 0.02 * player.sprintT);
  vm.holder.rotation.set(-0.16 * player.sprintT, 0.36 * player.sprintT, 0.32 * player.sprintT + Math.sin(player.bobPhase) * 0.02 * player.bobAmt, 'YXZ');
  vm.holder.updateMatrixWorld(true);

  let camPresOn = false;
  if (drawHook) camPresOn = !!drawHook.beforeDraw(g, dt);
  g.camera.updateMatrixWorld(true);

  if (drawHook) drawHook.afterDraw(g, camPresOn);

  // Gameplay reads AFTER drawHook restores camera & holder
  g.camera.updateMatrixWorld(true);
  player.eyePos(_eye);
  player.aimDir(_aim);

  const prevCur = ars.current;
  ars.current = 'ar';
  ars.muzzleWorld(_muz);

  ars.current = 'grapple';
  const grMuz = ars.muzzleWorld(_gOrig);
  const hitOk = g.physics.raycast(_eye.x, _eye.y, _eye.z, _aim.x, _aim.y, _aim.z, GRAPPLE.range, _hit);
  _gPt.copy(_aim).multiplyScalar(hitOk ? _hit.t : GRAPPLE.range).add(_eye);
  _gDir.subVectors(_gPt, grMuz);
  const gDist = _gDir.length();
  if (gDist > GRAPPLE.eps) _gDir.multiplyScalar(1 / gDist);
  else { _gDir.copy(_aim); grMuz.copy(_eye); }

  ars.current = 'shrink';
  ars.muzzleWorld(_sMuz);
  ars.current = prevCur;

  const stOut = {};
  fillState(g, stOut);
  const valid = !!cleanMsg({ ...stOut, ts: Math.round(g.time * 1000) });
  const noises = noiseLog.splice(0, noiseLog.length);

  return {
    body: [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.onGround ? 1 : 0, b.h, b.r],
    state: [player.sprinting ? 1 : 0, player.sprintFov, player.sprintT, player.roll, player.crouching ? 1 : 0, player.eyeCrouch, player.sliding ? 1 : 0, player.vaultPhase, player.moveCode()],
    view: [_eye.x, _eye.y, _eye.z, _aim.x, _aim.y, _aim.z, player.fov],
    cam: [
      g.camera.position.x, g.camera.position.y, g.camera.position.z,
      g.camera.rotation.x, g.camera.rotation.y, g.camera.rotation.z,
      g.camera.fov,
      ...g.camera.projectionMatrix.elements,
      ...g.camera.matrixWorld.elements,
    ],
    muzzle: [_muz.x, _muz.y, _muz.z, _gOrig.x, _gOrig.y, _gOrig.z, _gDir.x, _gDir.y, _gDir.z, _sMuz.x, _sMuz.y, _sMuz.z],
    net: { st: stOut, valid },
    noise: noises,
  };
}

export function runPinScenario({
  hz = 60, boxes = null, world = null, rules = 'standard',
  spawn = [0, 0, 0, 0], frames = 60, settle = true, stepFn = null, drawHook = null,
  settings = { fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false },
} = {}) {
  const dt = 1 / hz;
  const h = createInputHarness({ touch: false });
  try {
    const { g, player, ars, noiseLog, stepCalls } = createPinGame({ boxes, world, rules });
    player.reset(spawn[0], spawn[1], spawn[2], spawn[3]);
    if (settle) {
      for (let i = 0; i < Math.ceil(hz * 0.25); i++) {
        g.time += dt;
        player.update(dt, h.input, settings);
        h.input.endFrame();
      }
      noiseLog.length = 0;
      stepCalls.length = 0;
    }
    const trace = [];
    for (let i = 0; i < frames; i++) {
      h.advanceMs(dt * 1000);
      if (stepFn) stepFn({ frame: i, t: i * dt, dt, h, g, player, input: h.input, settings });
      g.time += dt;
      player.update(dt, h.input, settings);
      trace.push(sampleGameplayFrame(g, player, ars, noiseLog, settings, drawHook));
      h.input.endFrame();
    }
    return { trace, stepCalls };
  } finally {
    h.restore();
  }
}

export function buildPackageBPinScenarios(hz) {
  const nSec = (s) => Math.round(s * hz);
  const school = cachedWorld('school');
  const f0 = school.physics.flights[0];
  const fBot = -0.35;
  const fTop = f0.length + 0.85;
  const fOff = (f0.halfWidth / 2 + 0.5) * Math.sign(f0.x || 1);
  const yawUp = Math.atan2(-f0.dx, -f0.dz);
  const yawDown = Math.atan2(f0.dx, f0.dz);

  return {
    wall_sprint: {
      hz,
      boxes: [FLAT_FLOOR, { minX: -5, maxX: 5, minY: 0, maxY: 3, minZ: -1.35, maxZ: -0.35, surface: 'stone' }],
      spawn: [0, 0, 0, 0],
      frames: nSec(1.0),
      stepFn({ frame, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
      },
    },
    lateral_reversal: {
      hz,
      frames: nSec(1.1),
      stepFn({ frame, t, h }) {
        if (frame === 0) h.keyDown('KeyD');
        if (t >= 0.5 && t - 1 / hz < 0.5) { h.keyUp('KeyD'); h.keyDown('KeyA'); }
      },
    },
    sprint_jump: {
      hz,
      frames: nSec(1.2),
      stepFn({ frame, t, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
        if (t >= 0.5 && t - 1 / hz < 0.5) h.keyDown('Space');
        if (t >= 0.6 && t - 1 / hz < 0.6) h.keyUp('Space');
      },
    },
    vault_1mm: {
      hz,
      boxes: [FLAT_FLOOR, { minX: -2, maxX: 2, minY: 0, maxY: 1.0, minZ: -1.3, maxZ: -1.0, surface: 'stone' }],
      spawn: [0, 0, -1.0 + 0.34 + 0.001, 0],
      frames: nSec(0.9),
      stepFn({ frame, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('Space'); }
        if (frame === 2) h.keyUp('Space');
      },
    },
    school_stairs_sprint_up: {
      hz,
      world: school,
      spawn: [f0.x + fBot * f0.dx + fOff, f0.y, f0.z + fBot * f0.dz, yawUp],
      frames: nSec(1.8),
      stepFn({ frame, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
      },
    },
    school_stairs_sprint_down: {
      hz,
      world: school,
      spawn: [f0.x + fTop * f0.dx + fOff, f0.y + f0.length * f0.grade, f0.z + fTop * f0.dz, yawDown],
      frames: nSec(1.8),
      stepFn({ frame, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
      },
    },
  };
}

export function hashJson(v) {
  return crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
}
