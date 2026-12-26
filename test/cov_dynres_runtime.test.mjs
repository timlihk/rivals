// Unit tests for src/dynres_runtime.js: probe selection, activation gates, sampling and desktop/touch stepping.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGpuProbe, worldResOn, dynActive, probeBefore, afterDraw, busyMs } from '../src/dynres_runtime.js';
import { DYNRES } from '../src/config_dynres.js';
import { RENDER } from '../src/config_render.js';

function fakeWebGL2() {
  return {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    ALREADY_SIGNALED: 0x911a,
    CONDITION_SATISFIED: 0x911c,
    WAIT_FAILED: 0x911d,
    fenceSync() { return {}; },
    clientWaitSync() { return 0x911a; },
    deleteSync() {},
    flush() {},
    getExtension() { return null; },
  };
}

function makeGame(over = {}) {
  const calls = { setScale: [], setWorldScale: [], setWorldMap: [], measure: [], expectProbe: 0, probeLost: 0 };
  const worldCtl = {
    changes: 1,
    scale: 1,
    holding: false,
    probing: false,
    setFloor(f) { return f > this.scale ? f : null; },
    feed() { return null; },
    measure(ms) { calls.measure.push(ms); },
    expectProbe() { this.probing = true; calls.expectProbe++; },
    probeLost() { this.probing = false; calls.probeLost++; },
    stuck: false,
    takeStuck() { const v = this.stuck; this.stuck = false; return v; },
  };
  const scaleCtl = {
    feed() { return null; },
    measure() { return null; },
  };
  const game = {
    profile: { cls: 'desktop', gpu: 'unknown' },
    qualityLevel: 'high',
    settings: { dynRes: 'on' },
    paused: false,
    mapKey: 'pier',
    perfProbe: false,
    _probeT: 0,
    _probeAt: 0,
    perf: { t: 5, n: 10 },
    post: {
      scaleLocked: false,
      worldScale: 0.92,
      ratios() { return { chainPx: 1e6 }; },
      setScale(s) { calls.setScale.push(s); },
      setWorldScale(w) { calls.setWorldScale.push(w); this.worldScale = w; },
      setWorldMap(m) { calls.setWorldMap.push(m); },
    },
    worldCtl,
    scaleCtl,
    gpuProbe: null,
    _inMatch() { return true; },
    ...over,
  };
  return { game, calls };
}

test('makeGpuProbe picks fence_pair on desktop WebGL2 and falls back on touch or missing GL', () => {
  const gl2 = fakeWebGL2();
  const desk = makeGpuProbe('desktop', gl2);
  assert.equal(desk.mode, 'fence_pair');

  const touch = makeGpuProbe('tablet', gl2);
  assert.notEqual(touch.mode, 'fence_pair');

  const noGl = makeGpuProbe('desktop', null);
  assert.equal(noGl.mode, 'intervals');
});

test('worldResOn and dynActive honour device class, quality preset, pause, match and scale lock', () => {
  const { game } = makeGame();
  assert.equal(worldResOn(game), true);
  assert.equal(dynActive(game), true);

  game.settings.dynRes = 'off';
  assert.equal(worldResOn(game), false);
  assert.equal(dynActive(game), false);

  // Legacy 'auto' setting also maps to off
  game.settings.dynRes = 'auto';
  assert.equal(worldResOn(game), false);
  assert.equal(dynActive(game), false);

  game.settings.dynRes = 'on';
  game.qualityLevel = 'ultra';
  assert.equal(worldResOn(game), false);
  assert.equal(dynActive(game), false);

  // Touch uses whole-chain scaling regardless of worldResOn
  game.profile.cls = 'tablet';
  assert.equal(dynActive(game), true);

  game.paused = true;
  assert.equal(dynActive(game), false);
  game.paused = false;
  game.post.scaleLocked = true;
  assert.equal(dynActive(game), false);
  game.post.scaleLocked = false;
  game._inMatch = () => false;
  assert.equal(dynActive(game), false);
});

test('probeBefore gates by interval, pending flag, dyn/perfProbe and snapshots worldCtl.changes', () => {
  let begins = 0;
  const probe = { pending: false, begin() { begins++; this.pending = true; return true; } };
  const { game } = makeGame({ gpuProbe: probe });

  // Below desktop interval
  assert.equal(probeBefore(game, DYNRES.probeEvery * 0.5, true), false);
  assert.equal(begins, 0);

  // Reaches desktop interval
  assert.equal(probeBefore(game, DYNRES.probeEvery * 0.6, true), true);
  assert.equal(begins, 1);
  assert.equal(game._probeT, 0);
  assert.equal(game._probeAt, game.worldCtl.changes);

  // Pending blocks re-entry
  assert.equal(probeBefore(game, DYNRES.probeEvery * 2, true), false);
  assert.equal(begins, 1);

  // Inactive when !dyn and !perfProbe
  probe.pending = false;
  assert.equal(probeBefore(game, DYNRES.probeEvery * 2, false), false);

  // perfProbe allows probing while in match even when !dyn
  game.perfProbe = true;
  assert.equal(probeBefore(game, DYNRES.probeEvery * 2, false), true);
  assert.equal(begins, 2);

  // Touch uses RENDER.scale.probeEvery
  probe.pending = false;
  game.profile.cls = 'tablet';
  game._probeT = 0;
  assert.equal(probeBefore(game, RENDER.scale.probeEvery - 0.01, true), false);
  assert.equal(probeBefore(game, 0.02, true), true);
});

test('afterDraw when !dyn only records perfProbe readings and caps history at 7200', () => {
  let ended = 0;
  const probe = { end() { ended++; }, take() { return 11.5; } };
  const { game } = makeGame({ gpuProbe: probe, perfProbe: true });
  game.gpuCosts = Array.from({ length: 7200 }, (_, i) => [i, 16, 1]);

  afterDraw(game, 0, 0.016, false);
  assert.equal(ended, 1);
  assert.equal(game.gpuCosts.length, 7200);
  assert.deepEqual(game.gpuCosts.at(-1), [11.5, 16, 0.92]);
  assert.equal(game.gpuCosts[0][0], 1);

  // Without perfProbe, nothing recorded
  const { game: g2 } = makeGame({ gpuProbe: probe, perfProbe: false });
  afterDraw(g2, 0, 0.016, false);
  assert.equal(g2.gpuCosts, undefined);
});

test('afterDraw desktop path syncs probe mode, drops stale readings across changes, applies scale and resets perf', () => {
  const probe = { mode: 'fence_pair', end() {}, take() { return 14; } };
  const { game, calls } = makeGame({ gpuProbe: probe, mapKey: 'town' });
  game._probeAt = 1;
  game.worldCtl.feed = () => 0.85;
  game.worldCtl.scale = 0.92;

  afterDraw(game, 0, 0.016, true);
  assert.deepEqual(calls.setWorldMap, ['town']);
  assert.deepEqual(calls.setWorldScale, [0.85]);
  assert.equal(calls.expectProbe, 1);
  assert.deepEqual(calls.measure, [14]);
  // scale (0.92) > town floor (0.85) and !holding -> perf window reset
  assert.deepEqual(game.perf, { t: 0, n: 0 });

  // Reading taken before a level change is recorded in gpuCosts but NOT fed to worldCtl.measure
  game.worldCtl.changes = 2;
  game.gpuProbe.mode = 'intervals';
  afterDraw(game, 0, 0.016, true);
  assert.equal(calls.probeLost, 1);
  assert.deepEqual(calls.measure, [14]);
  assert.equal(game.gpuCosts.length, 2);
});

test('afterDraw touch path feeds scaleCtl, estimates GPU tier and applies scale updates', () => {
  const probe = { end() {}, take() { return 12; } };
  const { game, calls } = makeGame({
    profile: { cls: 'tablet', gpu: 'unknown' },
    gpuProbe: probe,
    scaleCtl: {
      feed(ms) { return ms > 20 ? 0.8 : null; },
      measure(ms) { return ms > 10 ? 0.75 : null; },
    },
  });

  afterDraw(game, 0, 0.025, true);
  assert.deepEqual(calls.setScale, [0.8, 0.75]);
  assert.equal(game.gpuCosts.length, 1);
  assert.notEqual(game.profile.gpu, 'unknown');
});

test('afterDraw touch path tells the controller when the frame belongs to a countdown', () => {
  const seen = [];
  const { game } = makeGame({
    profile: { cls: 'tablet', gpu: 'unknown' },
    gpuProbe: { end() {}, take() { return 30; } },
    scaleCtl: { feed(ms, strict) { seen.push(['feed', strict]); return null; }, measure(ms, strict) { seen.push(['measure', strict]); return null; } },
  });
  game.state = 'countdown';
  afterDraw(game, 0, 0.05, true);
  game.state = 'live'; game.tdm = { counting: true };
  afterDraw(game, 0, 0.05, true);
  game.tdm = { counting: false };
  afterDraw(game, 0, 0.05, true);
  assert.deepEqual(seen, [['feed', true], ['measure', true], ['feed', true], ['measure', true], ['feed', false], ['measure', false]]);
});

// ---- late frames and what limits them

test('busyMs is the main thread\'s time from the start of the tick, or from the start of the drawing without one', () => {
  assert.equal(busyMs({ _tickT0: 100 }, 104, 112), 12);
  assert.equal(busyMs({}, 104, 112), 8);
  assert.equal(busyMs({ _tickT0: 500 }, 104, 112), 8, 'a tick start after the drawing began is not this frame\'s');
});

test('the controllers are fed the frame\'s busy time, and a stuck report reaches the game once', () => {
  const { game } = makeGame();
  const fed = [];
  let stuck = 0;
  game.worldCtl.feed = (ms, busy) => { fed.push([ms, busy]); return null; };
  game._gpuStuck = () => { stuck++; };
  game._tickT0 = performance.now() - 9;
  afterDraw(game, performance.now(), 1 / 60, true);
  assert.equal(fed.length, 1);
  assert.ok(fed[0][1] >= 9 && fed[0][1] < 60, 'busy ms ' + fed[0][1]);
  assert.equal(stuck, 0);
  game.worldCtl.stuck = true;
  afterDraw(game, performance.now(), 1 / 60, true);
  afterDraw(game, performance.now(), 1 / 60, true);
  assert.equal(stuck, 1);
  const t = makeGame({ profile: { cls: 'tablet', gpu: 'unknown' } });
  const tf = [];
  t.game.scaleCtl.feed = (ms, strict, busy) => { tf.push(busy); return null; };
  t.game._tickT0 = performance.now() - 5;
  afterDraw(t.game, performance.now(), 1 / 60, true);
  assert.ok(tf[0] >= 5);
});

test('desktop: the countdown\'s frames are not fed to the world-scale controller', () => {
  const { game } = makeGame();
  let fed = 0;
  game.worldCtl.feed = () => { fed++; return null; };
  game.state = 'countdown';
  afterDraw(game, performance.now(), 1 / 30, true);
  assert.equal(fed, 0);
  game.state = 'live';
  afterDraw(game, performance.now(), 1 / 30, true);
  assert.equal(fed, 1);
});
