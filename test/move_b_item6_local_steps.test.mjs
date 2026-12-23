// Tests for Package B Item 6: local foot contact emphasis, scuff suppression, reversal plant,
// fast-stair rhythm, isolated cosmetic RNG, and unchanged authoritative gait / AI noise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinGame, runPinScenario, buildPackageBPinScenarios } from './helpers/move_b_pin.mjs';
import { createInputHarness, cachedWorld } from './helpers/movement_replay.mjs';

const { AudioSys } = await import('../src/audio.js');
const { STEP_ACTIONS } = await import('../src/config_steps.js');
const { step } = await import('../src/audio_events.js');

const FLAT_FLOOR = { minX: -120, minY: -1, minZ: -120, maxX: 120, maxY: 0, maxZ: 120, surface: 'stone' };
const DEFAULT_SETTINGS = { fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false };

function makeSpyAudio(game) {
  const sys = new AudioSys();
  sys.game = game;
  const fakeParam = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} });
  sys.ctx = {
    currentTime: 0, state: 'running', listener: null,
    createBufferSource: () => ({ buffer: null, loop: false, connect() {}, start() {}, stop() {}, onended: null }),
    createBiquadFilter: () => ({ type: '', Q: { value: 0 }, frequency: fakeParam(), connect() {} }),
    createGain: () => ({ gain: fakeParam(), connect() {} }),
  };
  sys.offline = true;
  sys.noiseBuf = {};
  sys.sfx = { gain: { setTargetAtTime() {} } };
  sys.uiBus = {};
  sys.amb = {};
  sys.steps = {};
  sys.bank = {
    queue: [],
    warm() {},
    plan() {},
    step: (surf, part, i) => ({ surf, part, i }),
    water: (dk, part, i) => ({ surf: 'water:' + dk, part, i }),
    gear: (i) => ({ part: 'gear', i }),
  };
  sys.space = { warm() {}, update() {}, clear() {} };
  const events = [];
  sys.voices = {
    hrtf: false,
    count: 0,
    orient() {},
    refresh() {},
    setQuality() {},
    sweep() {},
    open(o) {
      const rec = { o, layers: [] };
      events.push({ at: game.time, action: sys.lastStep.action, gain: o.gain, gainMul: sys.lastStep.gainMul, prominent: sys.lastStep.prominent, rec });
      return rec;
    },
    layer(v, buf, gain, rate, delay) {
      v.layers.push({ buf, gain, rate, delay });
    },
  };
  sys.world.sync(game);
  // Keep sys.rnd === Math.random so we verify Math.random is never perturbed by local steps
  return { sys, events };
}

function runAudioSim({ world = null, boxes = [FLAT_FLOOR], spawn = [0, 0, 0, 0], hz = 60, frames = 90, stepFn }) {
  const dt = 1 / hz;
  const h = createInputHarness({ touch: false });
  let mathRandCalls = 0;
  const origRand = Math.random;
  Math.random = () => { mathRandCalls++; return 0.37; };
  try {
    const { g, player, noiseLog } = createPinGame({ boxes, world });
    const { sys, events } = makeSpyAudio(g);
    g.audio = sys;
    g.settings = DEFAULT_SETTINGS;
    player.reset(spawn[0], spawn[1], spawn[2], spawn[3]);
    for (let i = 0; i < Math.ceil(hz * 0.2); i++) {
      g.time += dt;
      player.update(dt, h.input, DEFAULT_SETTINGS);
      sys.update(dt, g);
      h.input.endFrame();
    }
    noiseLog.length = 0;
    events.length = 0;
    const randBefore = mathRandCalls;
    for (let i = 0; i < frames; i++) {
      h.advanceMs(dt * 1000);
      if (stepFn) stepFn({ frame: i, t: i * dt, dt, h, g, player });
      g.time += dt;
      sys.ctx.currentTime = g.time;
      player.update(dt, h.input, DEFAULT_SETTINGS);
      sys.update(dt, g);
      h.input.endFrame();
    }
    return {
      events,
      noiseLog,
      mathRandDelta: mathRandCalls - randBefore,
      player,
      sys,
    };
  } finally {
    Math.random = origRand;
    h.restore();
  }
}

test('Item 6 pending fromRest: standing >= 0.3s then walking resolves first contact as "first"', () => {
  const r = runAudioSim({
    frames: 60,
    stepFn({ frame, h }) {
      if (frame === 20) h.keyDown('KeyW'); // waited > 0.3s in settle + 20 frames
    },
  });
  const firstStep = r.events.find((e) => e.action !== 'scuff' && e.action !== 'turn');
  assert.ok(firstStep, 'expected first step event');
  assert.equal(firstStep.action, 'first', `expected first step action="first", got "${firstStep.action}"`);
  assert.equal(r.mathRandDelta, 0, 'local steps must not perturb Math.random');
});

test('Item 6 stop vs jump/slide/vault scuff suppression', () => {
  // Ground stop plays scuff
  const stopRun = runAudioSim({
    frames: 80,
    stepFn({ frame, h }) {
      if (frame === 0) h.keyDown('KeyW');
      if (frame === 30) h.keyUp('KeyW');
    },
  });
  assert.ok(stopRun.events.some((e) => e.action === 'scuff'), 'ground stop should emit scuff');

  // Jump from a run must NOT emit a stopping scuff
  const jumpRun = runAudioSim({
    frames: 50,
    stepFn({ frame, h }) {
      if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
      if (frame === 30) h.keyDown('Space');
      if (frame === 32) h.keyUp('Space');
    },
  });
  const scuffsDuringJump = jumpRun.events.filter((e) => e.at >= 0.49 && e.action === 'scuff');
  assert.equal(scuffsDuringJump.length, 0, 'jump from a run must not emit stopping scuff');

  // Slide from a sprint must NOT emit a stopping scuff
  const slideRun = runAudioSim({
    frames: 55,
    stepFn({ frame, h }) {
      if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
      if (frame === 30) h.keyDown('KeyC');
      if (frame === 32) h.keyUp('KeyC');
    },
  });
  const scuffsDuringSlide = slideRun.events.filter((e) => e.at >= 0.49 && e.action === 'scuff');
  assert.equal(scuffsDuringSlide.length, 0, 'slide from a sprint must not emit stopping scuff');

  // Vault from a run must NOT emit a stopping scuff
  const vaultBoxes = [FLAT_FLOOR, { minX: -2, maxX: 2, minY: 0, maxY: 1.0, minZ: -3.3, maxZ: -3.0, surface: 'stone' }];
  const vaultRun = runAudioSim({
    boxes: vaultBoxes,
    spawn: [0, 0, -1.5, 0],
    frames: 50,
    stepFn({ frame, h }) {
      if (frame === 0) h.keyDown('KeyW');
      if (frame === 15) h.keyDown('Space');
      if (frame === 17) h.keyUp('Space');
    },
  });
  const scuffsDuringVault = vaultRun.events.filter((e) => e.at >= 0.24 && e.action === 'scuff');
  assert.equal(scuffsDuringVault.length, 0, 'vault must not emit stopping scuff');
});

test('Item 6 decisive reversal triggers gated "plant" accent without spamming', () => {
  assert.ok(STEP_ACTIONS.plant, 'STEP_ACTIONS.plant must exist');
  const r = runAudioSim({
    frames: 75,
    stepFn({ frame, h }) {
      if (frame === 0) h.keyDown('KeyD');
      if (frame === 30) { h.keyUp('KeyD'); h.keyDown('KeyA'); }
    },
  });
  const plants = r.events.filter((e) => e.action === 'plant');
  assert.equal(plants.length, 1, `expected exactly 1 plant accent on decisive reversal, got ${plants.length}`);
  assert.equal(r.mathRandDelta, 0, 'plant accent must not perturb Math.random');
});

test('Item 6 School Flight 0 sprint stairs: raw contacts stay ~7.6-8 Hz while prominent audible steps settle to ~3.8-4.0 Hz', () => {
  const school = cachedWorld('school');
  const f0 = school.physics.flights[0];
  const fBot = -0.35;
  const fTop = f0.length + 0.85;
  const fOff = (f0.halfWidth / 2 + 0.5) * Math.sign(f0.x || 1);
  const yawUp = Math.atan2(-f0.dx, -f0.dz);
  const yawDown = Math.atan2(f0.dx, f0.dz);

  for (const [label, spawn] of [
    ['sprint_up', [f0.x + fBot * f0.dx + fOff, f0.y, f0.z + fBot * f0.dz, yawUp]],
    ['sprint_down', [f0.x + fTop * f0.dx + fOff, f0.y + f0.length * f0.grade, f0.z + fTop * f0.dz, yawDown]],
  ]) {
    const r = runAudioSim({
      world: school,
      spawn,
      frames: 108,
      stepFn({ frame, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
      },
    });
    const midAll = r.events.filter((e) => e.at >= 0.4 && e.at <= 1.6 && e.action !== 'scuff' && e.action !== 'turn' && e.action !== 'plant');
    const midProm = midAll.filter((e) => e.prominent !== false);
    const rawHz = (midAll.length - 1) / (midAll[midAll.length - 1].at - midAll[0].at);
    const promHz = (midProm.length - 1) / (midProm[midProm.length - 1].at - midProm[0].at);
    assert.ok(rawHz >= 7.0 && rawHz <= 8.5, `${label} raw contact rate ${rawHz.toFixed(2)} Hz`);
    assert.ok(promHz >= 3.5 && promHz <= 4.3, `${label} prominent stair rate ${promHz.toFixed(2)} Hz`);
    const weak = midAll.filter((e) => e.prominent === false);
    assert.ok(weak.length >= 3, `${label} attenuated intermediate contacts: ${weak.length}`);
    for (const w of weak) assert.ok(w.gainMul <= 0.35, `${label} weak gainMul ${w.gainMul}`);
    assert.equal(r.mathRandDelta, 0, `${label}: Math.random untouched`);
  }

  // Strong contact pulse increments on prominent contacts
  const pulseRun = runAudioSim({
    world: school,
    spawn: [f0.x + fBot * f0.dx + fOff, f0.y, f0.z + fBot * f0.dz, yawUp],
    frames: 90,
    stepFn({ frame, h }) { if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); } },
  });
  assert.ok(pulseRun.sys.localSteps.pulseId >= 3, 'prominent steps emit shoulder pulse');

  // All 12 School flights: authoritative gait count and AI noise events stay bit-identical
  assert.ok(school.physics.flights.length >= 12, `expected 12 School flights, got ${school.physics.flights.length}`);
  for (let fi = 0; fi < 12; fi++) {
    const fl = school.physics.flights[fi];
    const sp = [fl.x - 0.35 * fl.dx, fl.y, fl.z - 0.35 * fl.dz, Math.atan2(-fl.dx, -fl.dz)];
    const withLocal = runAudioSim({
      world: school, spawn: sp, frames: 75,
      stepFn({ frame, h }) { if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); } },
    });
    const plain = runPinScenario({
      world: school, spawn: sp, frames: 75,
      stepFn({ frame, h }) { if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); } },
    });
    const plainNoises = plain.trace.flatMap((row) => row.noise);
    assert.deepEqual(withLocal.noiseLog, plainNoises, `flight ${fi}: AI noise events must stay bit-identical`);
  }
});
