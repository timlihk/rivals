// Deterministic controller replay harness for first-person movement (keyboard, mouse, and touch).
// Uses the real Input, Player, Physics, THREE.PerspectiveCamera, Arsenal.prototype.muzzleWorld,
// grapple origin convergence, fillState / fillBotStates, cleanMsg, and AI hearing events.
import crypto from 'node:crypto';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { build, simulation, seedRandom } from './bot_sim.mjs';

const { Input } = await import('../../src/input.js');
const { Player } = await import('../../src/player.js');
const { Physics } = await import('../../src/physics.js');
const { Arsenal } = await import('../../src/weapons.js');
const { movementAxis } = await import('../../src/touch_look.js');
const { TOUCH, MOBILE } = await import('../../src/config_touch.js');
const { GRAPPLE } = await import('../../src/config_specials.js');
const { fillState, fillBotStates } = await import('../../src/net_states.js');
const { cleanMsg } = await import('../../src/net_validate.js');

const DOWN_CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'KeyC', 'KeyQ', 'KeyE', 'Space'];
const HIT_CODES = ['Space', 'KeyC', 'KeyR', 'KeyG', 'swap'];
const FLAT_FLOOR = { minX: -120, minY: -1, minZ: -120, maxX: 120, maxY: 0, maxZ: 120, surface: 'stone' };
const worlds = new Map();
export const cachedWorld = (key) => worlds.get(key) || worlds.set(key, build(key)).get(key);
const noop = () => {};

function bitMask(fn, codes) {
  let m = 0;
  for (let i = 0; i < codes.length; i++) if (fn(codes[i])) m |= 1 << i;
  return m;
}

function makeFakeElement(tag = 'div') {
  const classes = new Set();
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    id: '',
    dataset: {},
    style: { setProperty() {} },
    textContent: '',
    scrollWidth: 20,
    clientWidth: 40,
    children,
    ownerDocument: null,
    classList: {
      add: (...cs) => cs.forEach((c) => classes.add(c)),
      remove: (...cs) => cs.forEach((c) => classes.delete(c)),
      toggle: (c, on) => {
        const next = on === undefined ? !classes.has(c) : !!on;
        if (next) classes.add(c); else classes.delete(c);
        return next;
      },
      contains: (c) => classes.has(c),
    },
    _classes: classes,
    set className(v) { classes.clear(); for (const c of String(v).split(/\s+/)) if (c) classes.add(c); },
    get className() { return [...classes].join(' '); },
    setAttribute() {},
    addEventListener() {},
    appendChild(c) { children.push(c); c.ownerDocument = el.ownerDocument; return c; },
    getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; },
  };
  return el;
}

export function createInputHarness({ touch = false, touchPrefs = null, width = 1180, height = 820 } = {}) {
  const bag = { window: {}, document: {} };
  const target = (b) => ({ addEventListener: (t, f) => { (b[t] = b[t] || []).push(f); } });
  const win = target(bag.window);
  win.innerWidth = width;
  win.innerHeight = height;
  const doc = target(bag.document);
  const rootBag = {};
  const touchRoot = Object.assign(makeFakeElement('div'), {
    addEventListener: (t, f) => { (rootBag[t] = rootBag[t] || []).push(f); },
  });
  doc.pointerLockElement = null;
  doc.defaultView = win;
  doc.documentElement = makeFakeElement('html');
  doc.body = makeFakeElement('body');
  doc.head = makeFakeElement('head');
  doc.hidden = false;
  doc.elementFromPoint = () => null;
  doc.getElementById = () => null;
  doc.querySelector = () => null;
  doc.querySelectorAll = () => [];
  doc.createElement = (tag) => {
    const el = makeFakeElement(tag);
    el.ownerDocument = doc;
    return el;
  };
  win.getComputedStyle = () => ({ paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px' });
  doc.exitPointerLock = () => {
    doc.pointerLockElement = null;
    (bag.document.pointerlockchange || []).forEach((f) => f(ev()));
  };
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevPerfNow = performance.now;
  let nowMs = 1000;
  performance.now = () => nowMs;
  globalThis.window = win;
  globalThis.document = doc;
  const canvas = { requestPointerLock() {} };
  const prefs = { ...MOBILE.prefs, hints: MOBILE.hintMatches, layout: {}, ...(touchPrefs || {}) };
  const touchControls = { p: prefs, room: { announce() {}, local: () => prefs.preset } };
  win.__game = { touchControls, hud: { toast() {} } };

  const input = new Input(canvas);
  input._now = () => nowMs;
  if (touch) {
    touchRoot.ownerDocument = doc;
    input.setupTouch(touchRoot);
    input.setTouchVisible(true);
    input.touchPointer = true;
    input.touchSlow = 1;
  } else {
    doc.pointerLockElement = canvas;
    (bag.document.pointerlockchange || []).forEach((f) => f(ev()));
  }

  function ev(extra = {}) {
    return Object.assign({ preventDefault() {}, stopPropagation() {}, target: canvas }, extra);
  }
  const fire = (where, type, e) => (bag[where][type] || []).forEach((f) => f(e));
  const fireTouch = (type, changedTouches) =>
    (rootBag[type] || []).forEach((f) => f({ preventDefault() {}, type, changedTouches }));

  return {
    input,
    prefs,
    touchRoot,
    setNowMs(ms) { nowMs = ms; },
    advanceMs(ms) { nowMs += ms; },
    keyDown(code) { fire('window', 'keydown', ev({ code, repeat: false })); },
    keyUp(code) { fire('window', 'keyup', ev({ code })); },
    mouseMove(dx, dy) { fire('document', 'mousemove', ev({ movementX: dx, movementY: dy })); },
    mouseDown(button) { fire('document', 'mousedown', ev({ button })); },
    mouseUp(button) { fire('document', 'mouseup', ev({ button })); },
    touchStart(id, clientX, clientY) { fireTouch('touchstart', [{ identifier: id, clientX, clientY }]); },
    touchMove(id, clientX, clientY) { fireTouch('touchmove', [{ identifier: id, clientX, clientY }]); },
    touchEnd(id, clientX, clientY) { fireTouch('touchend', [{ identifier: id, clientX, clientY }]); },
    restore() {
      performance.now = prevPerfNow;
      if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
      if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    },
  };
}

function createHarnessGame({ boxes, world, bots = 0, weapon = 'ar', botGun = 'm4a1', seed = 4385, mode = 'duel' }) {
  seedRandom(seed);
  const noiseLog = [];
  let g;
  if (world) {
    const sim = simulation(world, bots, 'hard');
    g = sim.g;
    g.mode = mode;
    g.round = 1;
    g.botGun = botGun;
    g.gadgets.lock = { locking: false, locked: false };
    const origNoise = g.noise;
    g.noise = (x, y, z, loud, id) => {
      noiseLog.push([x, y, z, loud, id]);
      origNoise(x, y, z, loud, id);
    };
  } else {
    const physics = new Physics(boxes || [FLAT_FLOOR]);
    g = {
      physics, map: null, nav: null, time: 0, mode, round: 1, qualityLevel: 'low', state: 'live',
      audio: { jump: noop, land: noop, step: noop, tone: noop },
      noise: (x, y, z, loud, id) => noiseLog.push([x, y, z, loud, id]),
      onPlayerHurt: noop, onPlayerDeath: noop,
      squad: { update: noop },
      gadgets: { lock: { locking: false, locked: false }, stickies: { list: [], armed: () => [] } },
      roster: { localId: 1, me: 1, list: [], hostile: () => false },
      myId: 1,
    };
  }
  g.camera = new PerspectiveCamera(80, 16 / 9, 0.05, 500);
  g.vmCamera = new PerspectiveCamera(55, 16 / 9, 0.02, 10);
  const vmGroup = new Group();
  g.vmCamera.add(vmGroup);
  const ars = Object.create(Arsenal.prototype);
  ars.game = g;
  ars.current = weapon;
  ars.states = { [weapon]: { reloading: false } };
  ars.spin = { spin: 0 };
  ars.flameT = 0;
  ars.arcT = 0;
  ars.ads = 0;
  ars.models = { [weapon]: { group: vmGroup, muzzle: new Vector3(0.08, -0.06, -0.52) } };
  g.arsenal = ars;
  g.netSync = { pingField: () => 12 };
  const player = new Player(g);
  g.player = player;
  if (g.roster?.get) {
    const me = g.roster.get(1);
    if (me) { me.ent = player; me.team = mode === 'duel' ? -1 : 0; }
  }
  player.id = 1;
  return { g, player, ars, noiseLog };
}

function measureFrame(g, player, input, ars, noiseLog, settings, hasBots) {
  const b = player.body;
  const f = movementAxis(input, input.moveY, 'KeyW', 'ArrowUp', 'KeyS', 'ArrowDown');
  const s = movementAxis(input, input.moveX, 'KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft');
  const eye = new Vector3();
  const aim = new Vector3();
  const muz = new Vector3();
  const gOrig = new Vector3();
  const gDir = new Vector3();
  const gPt = new Vector3();
  const hit = {};
  const stOut = {};
  const botOut = [];
  const botSpare = [];

  player.applyCamera(g.camera, settings, g.time);
  g.camera.updateMatrixWorld(true);
  g.vmCamera.fov = 55;
  g.vmCamera.updateProjectionMatrix();
  g.vmCamera.updateMatrixWorld(true);
  const vm = ars.models[ars.current].group;
  vm.position.set(0.14 * (1 - player.ads), -0.14 - 0.05 * player.sprintT, -0.35);
  vm.rotation.set(-0.25 * player.sprintT, 0, Math.sin(player.bobPhase) * 0.02 * player.bobAmt);

  player.eyePos(eye);
  player.aimDir(aim);
  ars.muzzleWorld(muz);

  const hitOk = g.physics.raycast(eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, GRAPPLE.range, hit);
  gPt.copy(aim).multiplyScalar(hitOk ? hit.t : GRAPPLE.range).add(eye);
  gDir.subVectors(gPt, muz);
  const gDist = gDir.length();
  if (gDist > GRAPPLE.eps) {
    gDir.multiplyScalar(1 / gDist);
    gOrig.copy(muz);
  } else {
    gDir.copy(aim);
    gOrig.copy(eye);
  }

  fillState(g, stOut);
  const stValid = !!cleanMsg({ ...stOut, ts: Math.round(g.time * 1000) });
  let botsSnap = null;
  if (hasBots) {
    fillBotStates(g, botOut, botSpare);
    botsSnap = botOut.map((rec) => ({ ...rec }));
  }
  const noises = noiseLog.splice(0, noiseLog.length);

  return {
    in: [input.moveX, input.moveY, f, s, bitMask((c) => input.down(c), DOWN_CODES), bitMask((c) => input.hit(c), HIT_CODES), input.mdx, input.mdy],
    body: [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.onGround ? 1 : 0, b.r, b.h],
    state: [player.sprinting ? 1 : 0, player.crouching ? 1 : 0, player.crouchT, player.eyeCrouch, player.sliding ? 1 : 0, player.slide, player.lean, player.leanX, player.leanZ, player.vaultPhase, player.moveCode()],
    stam: [player.stamina.value, player.stamina.exhausted ? 1 : 0, player.landSlow, player.landSettle, player.landDip, player.landDipGoal || 0],
    view: [eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, player.fov],
    muzzle: [muz.x, muz.y, muz.z, gOrig.x, gOrig.y, gOrig.z, gDir.x, gDir.y, gDir.z],
    net: { st: { ...stOut }, valid: stValid, bots: botsSnap },
    noise: noises,
  };
}

export function runControllerScenario({
  scenario,
  hz = 60,
  touch = false,
  touchPrefs = null,
  boxes = null,
  world = null,
  bots = 0,
  spawn = [0, 0, 0, 0],
  settings = { fov: 80, sens: 1, invertY: false, autoLean: false, autoVault: false },
  frames,
  stepFn,
}) {
  const dt = 1 / hz;
  const h = createInputHarness({ touch, touchPrefs });
  try {
    const { g, player, ars, noiseLog } = createHarnessGame({ boxes, world, bots });
    player.reset(spawn[0], spawn[1], spawn[2], spawn[3]);
    // Settle onto ground before recording unless caller starts airborne
    for (let i = 0; i < Math.ceil(hz * 0.25); i++) {
      g.time += dt;
      player.update(dt, h.input, settings);
      h.input.endFrame();
    }
    noiseLog.length = 0;

    const trace = [];
    for (let i = 0; i < frames; i++) {
      h.advanceMs(dt * 1000);
      if (stepFn) stepFn({ frame: i, t: i * dt, dt, h, g, player, input: h.input, settings });
      g.time += dt;
      player.update(dt, h.input, settings);
      if (bots > 0 && g.squad) g.squad.update(dt);
      trace.push(measureFrame(g, player, h.input, ars, noiseLog, settings, bots > 0));
      h.input.endFrame();
    }
    return trace;
  } finally {
    h.restore();
  }
}

// Standard scenario suite pinned at 30 / 60 / 120 Hz for controller replay verification.
export function buildStandardScenarios(hz) {
  const nSec = (s) => Math.round(s * hz);
  const school = cachedWorld('school');
  const pier = cachedWorld('pier');
  const f0 = school.physics.flights[0];
  const fTop = f0.length + 0.85;
  const fOff = f0.y < 8 ? (f0.halfWidth / 2 + 0.5) * Math.sign(f0.x || 1) : 0;

  return {
    walk_stop_kb: {
      hz, touch: false, frames: nSec(2.0),
      stepFn({ frame, t, h }) {
        if (frame === 0) h.keyDown('KeyW');
        if (t >= 0.7 && t - 1 / hz < 0.7) h.keyUp('KeyW');
        if (t >= 1.3 && t - 1 / hz < 1.3) h.keyDown('KeyS');
      },
    },
    reversal_alt_kb: {
      hz, touch: false, frames: nSec(3.0),
      stepFn({ frame, dt, h }) {
        const idx = Math.floor((frame * dt) / 0.1) % 2;
        if (idx === 0) { h.keyUp('KeyA'); h.keyDown('KeyD'); }
        else { h.keyUp('KeyD'); h.keyDown('KeyA'); }
      },
    },
    diagonal_kb: {
      hz, touch: false, frames: nSec(1.5),
      stepFn({ frame, t, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('KeyD'); }
        if (t >= 0.6 && t - 1 / hz < 0.6) h.keyDown('ShiftLeft');
      },
    },
    touch_stick_sweep: {
      hz, touch: true, frames: nSec(2.2),
      stepFn({ frame, h }) {
        const steps = [4, 8, 20, 46.5, 58, 59, 62, 58, 59, 58, 59];
        const seg = Math.min(steps.length - 1, Math.floor((frame / hz) * 5));
        const ox = 200, oy = 300;
        if (frame === 0) h.touchStart(1, ox, oy);
        else if (frame === nSec(2.2) - 1) h.touchEnd(1, ox, oy);
        else h.touchMove(1, ox, oy - steps[seg]);
      },
    },
    ads_look_touch: {
      hz, touch: true, touchPrefs: { acceleration: false }, frames: nSec(0.5),
      stepFn({ frame, h }) {
        const lx = 700, ly = 250;
        if (frame === 0) {
          h.input._act('ads', true);
          h.touchStart(2, lx, ly);
        } else if (frame <= Math.round(0.1 * hz)) {
          const frac = frame / Math.round(0.1 * hz);
          h.touchMove(2, lx + 150 * frac, ly);
        } else if (frame === Math.round(0.1 * hz) + 1) {
          h.touchEnd(2, lx + 150, ly);
        }
      },
    },
    jump_drop: {
      hz, touch: false,
      boxes: [FLAT_FLOOR, { minX: -4, minY: 0, minZ: -6, maxX: 4, maxY: 0.25, maxZ: 2, surface: 'stone' }],
      spawn: [0, 0.25, 0, 0],
      frames: nSec(1.4),
      stepFn({ frame, t, h }) {
        if (frame === 0) h.keyDown('KeyW');
        if (t >= 0.3 && t - 1 / hz < 0.3) h.keyDown('Space');
        if (t >= 0.4 && t - 1 / hz < 0.4) h.keyUp('Space');
      },
    },
    school_stairs: {
      hz, touch: false, world: school,
      spawn: [f0.x + fTop * f0.dx + fOff, f0.y + f0.length * f0.grade, f0.z + fTop * f0.dz, Math.atan2(f0.dx, f0.dz)],
      frames: nSec(2.0),
      stepFn({ frame, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
      },
    },
    corner_collision: {
      hz, touch: false,
      boxes: [FLAT_FLOOR, { minX: 0, minY: 0, minZ: 0, maxX: 10, maxY: 2.5, maxZ: 10, surface: 'stone' }],
      spawn: [-0.364, 0, -0.360, 0],
      frames: nSec(0.5),
      stepFn({ frame, h }) {
        if (frame === 0) { h.keyDown('KeyS'); h.keyDown('KeyD'); }
      },
    },
    vault_1m: {
      hz, touch: false,
      boxes: [FLAT_FLOOR, { minX: -2, minY: 0, minZ: -1.3, maxX: 2, maxY: 1.0, maxZ: -1.0, surface: 'stone' }],
      spawn: [0, 0, -1.0 + 0.34 + 0.03, 0],
      frames: nSec(1.0),
      stepFn({ frame, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('Space'); }
        if (frame === 2) h.keyUp('Space');
      },
    },
    low_entrance: {
      hz, touch: false,
      boxes: [FLAT_FLOOR, { minX: -2, minY: 1.28, minZ: -6, maxX: 2, maxY: 3.0, maxZ: -1.0, surface: 'stone' }],
      spawn: [0, 0, 0, 0],
      frames: nSec(1.2),
      stepFn({ frame, t, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('KeyC'); }
        if (t >= 0.8 && t - 1 / hz < 0.8) h.keyUp('KeyC');
      },
    },
    net_with_bot: {
      hz, touch: false, world: pier, bots: 1,
      spawn: [pier.map.spawnsA[0][0], pier.map.spawnsA[0][1], pier.map.spawnsA[0][2], pier.map.yawA],
      frames: nSec(0.5),
      stepFn({ frame, h }) {
        if (frame === 0) h.keyDown('KeyW');
        h.mouseMove(2, 0);
      },
    },
  };
}

export function hashTrace(trace) {
  return crypto.createHash('sha256').update(JSON.stringify(trace)).digest('hex');
}

const closeVal = (a, b, rel) => {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b));
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => closeVal(x, b[i], rel));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && closeVal(a[k], b[k], rel));
  }
  return a === b;
};

export function firstTraceDiff(a, b, { exact = true, rel = 1e-9 } = {}) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const ok = exact ? JSON.stringify(a[i]) === JSON.stringify(b[i]) : closeVal(a[i], b[i], rel);
    if (!ok) return { frame: i, expected: a[i], actual: b[i] };
  }
  return null;
}
