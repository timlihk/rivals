// Unit tests for desktop right-click aim toggle, keyboard hold-aim (KeyF), every reset/cancel case,
// settings persistence/validation, and the Magic Mouse click-pattern detector.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/bot_sim.mjs';

const { Input } = await import('../src/input.js');
const { readSettings } = await import('../src/settings_load.js');
const { Player } = await import('../src/player.js');
const { Physics } = await import('../src/physics.js');
const { Arsenal } = await import('../src/weapons.js');
const { WeaponState } = await import('../src/weapon_state.js');
const { WeaponOptics, zoomDirection } = await import('../src/aim_controls.js');
const { RecoilState } = await import('../src/recoil.js');
const { FeelState } = await import('../src/recoil_feel.js');
const { SpinState } = await import('../src/spin_math.js');
const { WEAPONS } = await import('../src/config.js');
const { HELP_SECTIONS } = await import('../src/help_data.js');
const { DuelPart } = await import('../src/mode_duel.js');
const { TdmLifePart } = await import('../src/mode_tdm_life.js');
const { TdmEndPart } = await import('../src/mode_tdm_end.js');
const aimToggleMod = await import('../src/aim_toggle.js');

const {
  AIM_KEY,
  MAGIC_MOUSE_HINT,
  MAGIC_MOUSE_STORAGE_KEY,
  MAGIC_MOUSE_WINDOW_MS,
} = aimToggleMod;

const DT = 1 / 60;
const FLOOR = { minX: -30, minY: -1, minZ: -30, maxX: 30, maxY: 0, maxZ: 30, surface: 'stone' };

function mockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    raw: map,
  };
}

function harness(opts = {}) {
  const bag = { window: {}, document: {} };
  const target = (b) => ({ addEventListener: (t, f) => { (b[t] = b[t] || []).push(f); } });
  const win = target(bag.window), doc = target(bag.document);
  doc.pointerLockElement = null;
  doc.defaultView = win;
  doc.exitPointerLock = () => { doc.pointerLockElement = null; fire('document', 'pointerlockchange', ev()); };
  globalThis.window = win;
  globalThis.document = doc;
  const fire = (where, type, e) => (bag[where][type] || []).forEach((f) => f(e));
  const canvas = { requestPointerLock() {} };
  const input = new Input(canvas);
  let now = 1000;
  input._now = () => now;
  const storage = opts.storage === undefined ? mockStorage() : opts.storage;
  input._storage = storage;
  const ev = (extra) => Object.assign({ preventDefault() {}, stopPropagation() {}, target: canvas }, extra);
  return {
    input, canvas, doc, storage,
    setNow: (t) => { now = t; },
    advance: (dt) => { now += dt; },
    keyDown: (code, extra = {}) => fire('window', 'keydown', ev({ code, repeat: false, ...extra })),
    keyUp: (code, extra = {}) => fire('window', 'keyup', ev({ code, ...extra })),
    blur: () => fire('window', 'blur', ev()),
    mouseDown: (button, targetEl = canvas) => fire('document', 'mousedown', ev({ button, target: targetEl })),
    mouseUp: (button, targetEl = canvas) => fire('document', 'mouseup', ev({ button, target: targetEl })),
    wheel: (d) => fire('document', 'wheel', ev({ deltaY: d })),
    lock: (on) => { doc.pointerLockElement = on ? canvas : null; fire('document', 'pointerlockchange', ev()); },
  };
}

function makePlayer(input) {
  const game = {
    physics: new Physics([FLOOR]),
    map: null,
    audio: { jump() {}, land() {}, step() {} },
    noise() {},
    onPlayerHurt() {},
    onPlayerDeath() {},
    myId: 1,
    state: 'live',
    time: 0,
  };
  const p = new Player(game);
  p.reset(0, 0, 0, 0);
  const settings = { fov: 80, sens: 1, invertY: false, autoLean: false };
  for (let i = 0; i < 20; i++) p.update(DT, input, settings);
  return { p, game, settings };
}

function makeArsenalStub(input, player, current = 'ar') {
  const ars = Object.create(Arsenal.prototype);
  const states = {};
  for (const id of ['ar', 'sniper', 'revolver', 'knife', 'sticky', 'minigun']) {
    states[id] = new WeaponState(id);
  }
  const models = {};
  for (const id of Object.keys(states)) models[id] = { holder: { visible: id === current } };
  let reloads = 0;
  Object.assign(ars, {
    game: {
      input,
      player,
      time: 10,
      matchRules: { id: 'standard', hud: {}, aim: null },
      audio: { swap() {}, dryFire() {}, reload() {}, loop: () => ({ set() {} }) },
      noise() {},
      fx: { shots: null },
      gadgets: { playerMoveMul: () => 1, stickies: { count: () => 0, detonate() {} } },
    },
    states,
    _stateIds: Object.keys(states),
    models,
    slots: ['ar', 'revolver', 'knife'],
    current,
    last: 'revolver',
    pending: null,
    switchT: 0,
    switchDir: 0,
    ads: 0,
    kick: 0, kickRot: 0, kickRoll: 0,
    swayX: 0, swayY: 0,
    readyIn: 0,
    fireQueued: 0,
    throwLock: 0, throwT: 0,
    grenades: 2,
    tl: { name: null, t: 0, dur: 1, ev: 0 },
    reloadIdx: 0,
    reloadEv: [],
    reloadCue: () => { reloads++; },
    cylAngle: 0, cylTarget: 0,
    scopeOn: false,
    optic: new WeaponOptics(),
    _adsMag: -1, _adsMul: 1,
    picture: { equip() {} },
    spreadInput: {},
    lastShot: Object.create(null),
    shots: 0, hits: 0, heads: 0, dealt: 0,
    recoil: new RecoilState(),
    feel: new FeelState(),
    spin: new SpinState(WEAPONS.minigun),
    flameT: 0, spinNoiseT: 0, arcT: 0, chargeOut: 0, detonateT: 0,
    drumAngle: 0, drumTarget: 0,
    muzzleFlash: { fire() {}, update() {}, attach() {} },
    _pose() {},
    _parts() {},
    tryFire() { ars.shots++; return true; },
  });
  ars.optic.equip(current);
  return ars;
}

test('readSettings validates aimMode (defaults to hold, accepts toggle, rejects invalid/prototype)', () => {
  const defaults = { aimMode: 'hold', map: 'pier', rules: 'standard', rulesFF: false };
  assert.equal(readSettings(defaults, null).aimMode, 'hold');
  assert.equal(readSettings(defaults, JSON.stringify({ aimMode: 'hold' })).aimMode, 'hold');
  assert.equal(readSettings(defaults, JSON.stringify({ aimMode: 'toggle' })).aimMode, 'toggle');
  assert.equal(readSettings(defaults, JSON.stringify({ aimMode: 'invalid' })).aimMode, 'hold');
  assert.equal(readSettings(defaults, JSON.stringify({ aimMode: 'toString' })).aimMode, 'hold');
  assert.equal(readSettings(defaults, JSON.stringify({ aimMode: 123 })).aimMode, 'hold');
});

test('Hold mode stays unchanged by default and allows left click while right is held', () => {
  const h = harness();
  assert.equal(h.input.aimToggle, false);
  h.lock(true);
  h.mouseDown(2);
  assert.equal(h.input.btn[2], true);
  assert.equal(h.input.btnPressed[2], true);
  assert.equal(h.input.adsOn, false);
  h.mouseDown(0);
  assert.equal(h.input.btn[0], true);
  assert.equal(h.input.btn[2], true);
  h.input.endFrame();
  assert.equal(h.input.btnPressed[2], false);
  assert.equal(h.input.btn[2], true);
  h.mouseUp(0);
  assert.equal(h.input.btn[0], false);
  assert.equal(h.input.btn[2], true);
  h.mouseUp(2);
  assert.equal(h.input.btn[2], false);
  assert.equal(h.input.adsOn, false);
});

test('Toggle mode: first right click aims on, release keeps aim, left click fires, second right click aims off', () => {
  const h = harness();
  h.input.setAimToggle(true);
  h.lock(true);

  h.mouseDown(2);
  assert.equal(h.input.adsOn, true);
  assert.equal(h.input.btn[2], true);
  assert.equal(h.input.btnPressed[2], true);

  h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  assert.equal(h.input.btn[2], true);
  h.input.endFrame();

  h.mouseDown(0);
  assert.equal(h.input.btn[0], true);
  assert.equal(h.input.btnPressed[0], true);
  assert.equal(h.input.btn[2], true);
  assert.equal(h.input.adsOn, true);
  h.mouseUp(0);
  h.input.endFrame();
  assert.equal(h.input.btn[0], false);
  assert.equal(h.input.btn[2], true);

  h.mouseDown(2);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);
  assert.equal(h.input.btnPressed[2], true);
  h.mouseUp(2);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);
});

test('Momentary alt-fire modes (detonate, recall, none) stay momentary even in Toggle mode', () => {
  const h = harness();
  h.input.setAimToggle(true);
  h.lock(true);

  // Toggled into aim first, then switching to detonate clears aim toggle
  h.mouseDown(2);
  h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  h.input.setAdsMode('detonate');
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);
  h.input.endFrame();

  // Right click in detonate mode is momentary: btnPressed[2] fires, adsOn stays false
  h.mouseDown(2);
  assert.equal(h.input.btnPressed[2], true);
  assert.equal(h.input.btn[2], true);
  assert.equal(h.input.adsOn, false);
  h.mouseUp(2);
  assert.equal(h.input.btn[2], false);
  assert.equal(h.input.adsOn, false);

  // Same for recall and none
  h.input.setAdsMode('recall');
  h.input.endFrame();
  h.mouseDown(2);
  assert.equal(h.input.btnPressed[2], true);
  assert.equal(h.input.adsOn, false);
  h.mouseUp(2);
  assert.equal(h.input.btn[2], false);

  h.input.setAdsMode('none');
  h.mouseDown(2);
  assert.equal(h.input.adsOn, false);
  h.mouseUp(2);
  assert.equal(h.input.btn[2], false);
});

test('Toggle mode works with sniper scopes: zoom steps and hold breath do not cancel aim', () => {
  const h = harness();
  h.input.setAimToggle(true);
  h.lock(true);
  const { p, settings } = makePlayer(h.input);
  const ars = makeArsenalStub(h.input, p, 'sniper');

  h.mouseDown(2);
  h.mouseUp(2);
  h.input.endFrame();
  for (let i = 0; i < 40; i++) {
    p.update(DT, h.input, settings);
    ars.update(DT, h.input, p, true);
  }
  assert.equal(p.scoped, true);
  assert.ok(ars.ads > 0.8);
  assert.equal(ars.optic.target, 4);

  // Wheel / key zoom works while toggled aimed
  h.wheel(-1);
  assert.equal(zoomDirection(h.input), 1);
  ars.update(DT, h.input, p, true);
  assert.equal(ars.optic.target, 8);
  h.input.endFrame();

  // Stationary Shift holds breath without cancelling aim toggle
  h.keyDown('ShiftLeft');
  p.update(DT, h.input, settings);
  ars.update(DT, h.input, p, true);
  assert.equal(h.input.adsOn, true);
  assert.equal(h.input.btn[2], true);
  assert.equal(p.sprinting, false);
});

test('Sprint cancels aim in Toggle mode, does not eat aim in Hold mode, and allows aiming if Shift+W already held', () => {
  // 1. Toggle mode: aiming -> press Shift+W -> clears adsOn and starts sprinting
  const h = harness();
  h.input.setAimToggle(true);
  h.lock(true);
  const { p, settings } = makePlayer(h.input);
  h.mouseDown(2);
  h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  p.update(DT, h.input, settings);
  h.keyDown('KeyW');
  h.keyDown('ShiftLeft');
  p.update(DT, h.input, settings);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);
  assert.equal(p.sprinting, true);

  // 2. If Shift+W was already held, right-click to aim is NOT immediately cancelled on that same frame
  h.mouseDown(2);
  h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  p.update(DT, h.input, settings);
  assert.equal(h.input.adsOn, true);
  assert.equal(h.input.btn[2], true);

  // 3. Hold mode: pressing Shift+W while holding right mouse does NOT clear btn[2]
  const h2 = harness();
  h2.lock(true);
  const { p: p2, settings: s2 } = makePlayer(h2.input);
  h2.mouseDown(2);
  h2.keyDown('KeyW');
  h2.keyDown('ShiftLeft');
  p2.update(DT, h2.input, s2);
  assert.equal(h2.input.btn[2], true);
  assert.equal(p2.sprinting, false);
});

test('Reload and weapon switch cancel aim in Toggle mode, full-mag R ignores, Hold mode unaffected', () => {
  const h = harness();
  h.input.setAimToggle(true);
  h.lock(true);
  const { p } = makePlayer(h.input);
  const ars = makeArsenalStub(h.input, p, 'ar');

  // Full magazine (including chambered round): R does nothing, aim stays on
  ars.states.ar.ammo = ars.states.ar.capacity();
  h.mouseDown(2);
  h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  ars.reload();
  assert.equal(ars.states.ar.reloading, false);
  assert.equal(h.input.adsOn, true);

  // Spent round: reload starts and clears adsOn
  ars.states.ar.ammo = 20;
  ars.reload();
  assert.equal(ars.states.ar.reloading, true);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  // Re-aim and switch weapon: select() clears adsOn
  h.mouseDown(2);
  h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  ars.select('revolver');
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  // Hold mode: reload / switch never drops held btn[2]
  const h2 = harness();
  h2.lock(true);
  const { p: p2 } = makePlayer(h2.input);
  const ars2 = makeArsenalStub(h2.input, p2, 'ar');
  h2.mouseDown(2);
  ars2.states.ar.ammo = 20;
  ars2.reload();
  assert.equal(h2.input.btn[2], true);
  ars2.select('revolver');
  assert.equal(h2.input.btn[2], true);
});

test('Death, respawn, round end, match end, pause, lock loss, blur and mode switch all clear aim', () => {
  // 1. Player death inside Player.update
  const h = harness();
  h.input.setAimToggle(true);
  h.lock(true);
  const { p, settings } = makePlayer(h.input);
  h.mouseDown(2);
  h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  p.alive = false;
  p.update(DT, h.input, settings);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  // 2. Duel endRound, onPlayerDeath, matchEnd
  const d = Object.create(DuelPart.prototype);
  Object.assign(d, {
    mode: 'duel', state: 'live', mp: null, score: [0, 0], round: 1,
    timeScale: 1, taken: 0, lastHurtInfo: null,
    hud: { setScore() {}, banner() {}, show() {}, setScope() {}, showEnd() {}, medals: { noteDeath() {} } },
    audio: { roundEnd() {}, say() {}, silenceLoops() {}, matchEnd() {} },
    arsenal: { shots: 0, hits: 0, heads: 0, dealt: 0, root: { visible: true } },
    input: h.input,
  });
  h.mouseDown(2); h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  d.endRound('player', { weapon: 'ar' });
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  d.state = 'live';
  h.mouseDown(2); h.mouseUp(2);
  d.onPlayerDeath();
  assert.equal(h.input.adsOn, false);

  h.mouseDown(2); h.mouseUp(2);
  d.matchEnd();
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  // 3. TDM death, respawn, and match end
  const tl = Object.create(TdmLifePart.prototype);
  Object.assign(tl, {
    time: 10, mode: 'tdm',
    tdm: { names: new Map(), stats: { shots: 0, hits: 0, heads: 0, dealt: 0 }, pick: 'ar', spawns: [] },
    arsenal: { shots: 0, hits: 0, heads: 0, dealt: 0, root: { visible: true }, setLoadout() {}, reset() {} },
    hud: { setScope() {} },
    hudTeam: { respawn() {} },
    spectate: { begin() {}, end() {} },
    roster: { local: { id: 1, team: 0, kind: 'local', ent: { reset() {}, body: { x: 0, y: 0, z: 0 }, life: 1 } }, list: [] },
    map: { yawA: 0, yawB: Math.PI, teamSpawnsA: [[0, 0, 0]], teamSpawnsB: [[5, 0, 5]] },
    physics: new Physics([FLOOR]),
    settings: { primary: 'ar' },
    input: h.input,
    _tdmPickSpawn: () => [0, 0, 0],
    _tdmSpawnAt() {},
  });
  h.mouseDown(2); h.mouseUp(2);
  tl._tdmDied({ s: 2, v: 1, w: 'ar' }, false);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  h.input.adsOn = true; h.input.btn[2] = true;
  tl._tdmRespawn();
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  const te = Object.create(TdmEndPart.prototype);
  Object.assign(te, {
    tdm: { over: null, stats: { shots: 0, hits: 0, heads: 0, dealt: 0 }, score: { k: [10, 5], tab: {} } },
    player: { alive: true },
    audio: { silenceLoops() {}, matchEnd() {}, say() {} },
    spectate: { end() {} },
    hudTeam: { respawn() {}, scoreboard() {}, protect() {}, end() {} },
    roster: { local: { team: 0 } },
    hud: { show() {}, setScope() {} },
    arsenal: { root: { visible: true } },
    input: h.input,
    _tdmAddStats() {},
    _tdmEndScreen() {},
  });
  h.mouseDown(2); h.mouseUp(2);
  te._tdmEnd(0);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  // 4. Pointer lock loss, blur, resetToggles, setAimToggle(false)
  h.lock(true);
  h.mouseDown(2); h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  h.lock(false);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);
  h.lock(true);
  assert.equal(h.input.adsOn, false, 're-locking never restores stale aim');

  h.mouseDown(2); h.mouseUp(2);
  h.blur();
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  h.mouseDown(2); h.mouseUp(2);
  h.input.resetToggles();
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);

  h.mouseDown(2); h.mouseUp(2);
  assert.equal(h.input.adsOn, true);
  h.input.setAimToggle(false);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);
});

test('Keyboard aim key (KeyF) works in Hold and Toggle modes, ignores form inputs and momentary modes, and is in Help', () => {
  assert.equal(AIM_KEY, 'KeyF');
  const h = harness();
  h.lock(true);

  // Hold mode: F aims while held, left click fires simultaneously
  h.keyDown(AIM_KEY);
  assert.equal(h.input.btn[2], true);
  h.mouseDown(0);
  assert.equal(h.input.btn[0], true);
  assert.equal(h.input.btn[2], true);
  h.mouseUp(0);
  h.keyUp(AIM_KEY);
  assert.equal(h.input.btn[2], false);

  // Toggle mode: F also aims while held without flipping adsOn
  h.input.setAimToggle(true);
  h.keyDown(AIM_KEY);
  assert.equal(h.input.btn[2], true);
  assert.equal(h.input.adsOn, false);
  h.keyUp(AIM_KEY);
  assert.equal(h.input.btn[2], false);

  // Momentary mode blocks F from aiming
  h.input.setAdsMode('detonate');
  h.keyDown(AIM_KEY);
  assert.equal(h.input.btn[2], false);
  h.keyUp(AIM_KEY);
  h.input.setAdsMode('aim');

  // Form field target does not trigger aim
  h.lock(false);
  h.keyDown(AIM_KEY, { target: { tagName: 'INPUT' } });
  assert.equal(h.input.btn[2], false);

  // Help sheet documents KeyF
  const codes = new Set();
  for (const s of HELP_SECTIONS) for (const r of s.rows) for (const c of r.codes) codes.add(c);
  assert.equal(codes.has(AIM_KEY), true, 'Help sheet documents ' + AIM_KEY);
});

test('Touch ADS toggle remains unchanged via shared toggle helper', () => {
  const h = harness();
  h.input.touch = true;
  h.input._act('ads', true);
  assert.equal(h.input.adsOn, true);
  assert.equal(h.input.btn[2], true);
  h.input._act('ads', true);
  assert.equal(h.input.adsOn, false);
  assert.equal(h.input.btn[2], false);
});

test('Magic Mouse detector: 3 rapid R-release -> L-press pairs trigger once, reject overlap/slow/double-click/non-desktop/toggle', () => {
  const storage = mockStorage();
  const h = harness({ storage });
  let hints = 0;
  h.input.setDesktopProfile(true);
  h.input.onMagicMouseHint = () => { hints++; };
  h.lock(true);

  const pair = (gapMs) => {
    h.mouseDown(2);
    h.advance(30);
    h.mouseUp(2);
    h.advance(gapMs);
    h.mouseDown(0);
    h.advance(20);
    h.mouseUp(0);
    h.advance(100);
  };

  // Slow (> 250 ms) does not count
  pair(MAGIC_MOUSE_WINDOW_MS + 1);
  assert.equal(hints, 0);

  // Exact boundary (250 ms) counts (1/3)
  pair(MAGIC_MOUSE_WINDOW_MS);
  assert.equal(hints, 0);

  // Rapid double left-click after one right release counts only once (2/3)
  h.mouseDown(2); h.advance(30); h.mouseUp(2); h.advance(40);
  h.mouseDown(0); h.advance(15); h.mouseUp(0); h.advance(20);
  h.mouseDown(0); h.advance(15); h.mouseUp(0); h.advance(100);
  assert.equal(hints, 0);

  // Momentary alt-fire pair does not count
  h.input.setAdsMode('detonate');
  pair(40);
  assert.equal(hints, 0);
  h.input.setAdsMode('aim');

  // 3rd valid pair triggers once and persists localStorage
  pair(40);
  assert.equal(hints, 1);
  assert.equal(storage.getItem(MAGIC_MOUSE_STORAGE_KEY), '1');
  assert.match(MAGIC_MOUSE_HINT, /Magic Mouse.*Settings/);

  // 4th pair and resetMagicMouseMatch never trigger again once persisted
  pair(40);
  assert.equal(hints, 1);
  h.input.resetMagicMouseMatch();
  pair(40); pair(40); pair(40);
  assert.equal(hints, 1);

  // Overlap (both down at once) disqualifies the match
  const h2 = harness({ storage: mockStorage() });
  let hints2 = 0;
  h2.input.setDesktopProfile(true);
  h2.input.onMagicMouseHint = () => { hints2++; };
  h2.lock(true);
  h2.mouseDown(2);
  h2.advance(20);
  h2.mouseDown(0);
  h2.advance(20);
  h2.mouseUp(0);
  h2.mouseUp(2);
  h2.advance(50);
  for (let i = 0; i < 4; i++) {
    h2.mouseDown(2); h2.advance(20); h2.mouseUp(2); h2.advance(40);
    h2.mouseDown(0); h2.advance(20); h2.mouseUp(0); h2.advance(50);
  }
  assert.equal(hints2, 0, 'simultaneous left+right disqualifies current match');

  // Next match clears bothSeen and can trigger again
  h2.input.resetMagicMouseMatch();
  for (let i = 0; i < 3; i++) {
    h2.mouseDown(2); h2.advance(20); h2.mouseUp(2); h2.advance(40);
    h2.mouseDown(0); h2.advance(20); h2.mouseUp(0); h2.advance(50);
  }
  assert.equal(hints2, 1);

  // Never triggers in Toggle mode, touch mode, or non-desktop profile; throwing storage is safe
  const throwingStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const h3 = harness({ storage: throwingStorage });
  let hints3 = 0;
  h3.input.onMagicMouseHint = () => { hints3++; };
  h3.lock(true);
  for (const setup of [
    () => { h3.input.setDesktopProfile(false); h3.input.setAimToggle(false); h3.input.touch = false; },
    () => { h3.input.setDesktopProfile(true); h3.input.setAimToggle(true); h3.input.touch = false; },
    () => { h3.input.setDesktopProfile(true); h3.input.setAimToggle(false); h3.input.touch = true; },
  ]) {
    setup();
    h3.input.resetMagicMouseMatch();
    for (let i = 0; i < 3; i++) {
      h3.mouseDown(2); h3.advance(20); h3.mouseUp(2); h3.advance(40);
      h3.mouseDown(0); h3.advance(20); h3.mouseUp(0); h3.advance(50);
    }
    assert.equal(hints3, 0);
  }
  // Throwing storage still triggers once in memory when enabled
  h3.input.setDesktopProfile(true);
  h3.input.setAimToggle(false);
  h3.input.touch = false;
  h3.input.resetMagicMouseMatch();
  for (let i = 0; i < 6; i++) {
    h3.mouseDown(2); h3.advance(20); h3.mouseUp(2); h3.advance(40);
    h3.mouseDown(0); h3.advance(20); h3.mouseUp(0); h3.advance(50);
  }
  assert.equal(hints3, 1);
});
