// Unit tests for match preparation helpers, loading barrier synchronization,
// capped async shader compilation, warmup key invalidation, and ready/prep net validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PREP_CAPS, warmupKey, runWithCap, createLoadingGate, paintTeamReady } from '../src/loading_gate.js';
import { compileAsyncCapped } from '../src/load_warm.js';
import { cleanMsg, senderOk, LOBBY_TYPES } from '../src/net_validate.js';
import { cleanLobbyMsg } from '../src/net_validate_lobby.js';

test('a failed team paint releases the gate, live and manual frames stay independent', async () => {
  let paints = 0;
  const g = { state: 'menu', deploying: true, _paintFrame() {
    assert.ok(this._paintingReady);
    paints++;
    return Promise.reject(new Error('aborted'));
  } };
  await paintTeamReady(g);
  assert.equal(g._paintingReady, false);
  await paintTeamReady({ ...g, manual: true });
  await paintTeamReady({ ...g, deploying: false });
  await paintTeamReady({ ...g, state: 'live' });
  assert.equal(paints, 1);
});

test('team loading drains one extra queued paint only for a stale timestamp', async () => {
  for (const stale of [false, true]) {
    let paints = 0;
    const g = { state: 'menu', deploying: true, _paintFrame() {
      assert.ok(this._paintingReady);
      paints++;
      return Promise.resolve(stale ? -PREP_CAPS.paintMs : performance.now());
    } };
    await paintTeamReady(g);
    assert.equal(g._paintingReady, false);
    assert.equal(paints, stale ? 2 : 1);
  }
});

test('createLoadingGate: resolves on all ready and ignores duplicate/unknown ids', async () => {
  const progress = [];
  const gate = createLoadingGate({ expectedIds: [2, 3], capMs: 500, onProgress: (r, e) => progress.push([r, e]) });
  assert.equal(gate.done, false);
  assert.equal(gate.expectedCount, 2);
  assert.equal(gate.markReady(99), false);
  assert.equal(gate.markReady(2), true);
  assert.equal(gate.markReady(2), false);
  assert.equal(gate.readyCount, 1);
  assert.equal(gate.done, false);
  assert.equal(gate.markReady(3), true);
  const res = await gate.promise;
  assert.equal(res.reason, 'ready');
  assert.deepEqual(res.ready.sort(), [2, 3]);
  assert.deepEqual(res.missing, []);
  assert.equal(gate.done, true);
  assert.deepEqual(progress, [[1, 2], [2, 2]]);
});

test('createLoadingGate: resolves immediately on empty expectedIds and supports abort/removePeer', async () => {
  const empty = createLoadingGate({ expectedIds: [], capMs: 500 });
  assert.equal(empty.done, true);
  assert.equal((await empty.promise).reason, 'ready');

  const g2 = createLoadingGate({ expectedIds: ['peer', 4], capMs: 500 });
  assert.equal(g2.markReady('peer'), true);
  assert.equal(g2.removePeer(4), true);
  assert.equal(g2.removePeer(99), false);
  const res2 = await g2.promise;
  assert.equal(res2.reason, 'ready');
  assert.deepEqual(res2.missing, []);

  const g3 = createLoadingGate({ expectedIds: [5], capMs: 500 });
  g3.abort('disconnect');
  assert.equal((await g3.promise).reason, 'disconnect');
});

test('createLoadingGate: times out at capMs reporting missing peers', async () => {
  const gate = createLoadingGate({ expectedIds: [10, 11], capMs: 25 });
  gate.markReady(10);
  const res = await gate.promise;
  assert.equal(res.reason, 'timeout');
  assert.deepEqual(res.ready, [10]);
  assert.deepEqual(res.missing, [11]);
});

test('runWithCap: resolves completed value or marks timeout', async () => {
  const ok = await runWithCap(Promise.resolve(42), 100);
  assert.deepEqual(ok, { ok: true, timedOut: false, value: 42 });
  const to = await runWithCap(new Promise(() => {}), 20);
  assert.equal(to.ok, false);
  assert.equal(to.timedOut, true);
});

test('compileAsyncCapped: uses compileAsync, falls back to compile, respects cap and restores target', async () => {
  const prevTarget = { id: 'prev' };
  const target = { id: 'warm' };
  let activeTarget = prevTarget, flushed = 0, compiledArgs = null;
  const makeRenderer = (asyncImpl) => ({
    getRenderTarget: () => activeTarget,
    setRenderTarget: (rt) => { activeTarget = rt; },
    getContext: () => ({ flush: () => { flushed++; } }),
    compile: (...args) => { compiledArgs = args; },
    ...(asyncImpl ? { compileAsync: asyncImpl } : {}),
  });

  // compileAsync path
  const r1 = makeRenderer(async (s, c, ts) => { compiledArgs = [s, c, ts]; });
  assert.equal(await compileAsyncCapped(r1, 'scene', 'cam', target, 100, 'tScene'), true);
  assert.deepEqual(compiledArgs, ['scene', 'cam', 'tScene']);
  assert.equal(activeTarget, prevTarget);
  assert.equal(flushed, 1);

  // sync fallback when compileAsync is absent
  compiledArgs = null;
  const r2 = makeRenderer(null);
  assert.equal(await compileAsyncCapped(r2, 's2', 'c2', target, 100), true);
  assert.deepEqual(compiledArgs, ['s2', 'c2']);
  assert.equal(activeTarget, prevTarget);

  // timeout cap + error safety
  const r3 = makeRenderer(() => new Promise(() => {}));
  assert.equal(await compileAsyncCapped(r3, 's3', 'c3', target, 20), false);
  const r4 = makeRenderer(async () => { throw new Error('boom'); });
  assert.equal(await compileAsyncCapped(r4, 's4', 'c4', target, 100), false);
  assert.equal(activeTarget, prevTarget);
});

test('warmupKey: invalidates across map, quality, weather, weapon slots, and specials', () => {
  const baseGame = { qualityLevel: 'tablet', arsenal: { slots: ['ar', 'revolver', 'knife'] }, matchRules: { specials: false } };
  const k0 = warmupKey(baseGame, 'pier', 'clear');
  assert.notEqual(warmupKey(baseGame, 'town', 'clear'), k0);
  assert.notEqual(warmupKey({ ...baseGame, qualityLevel: 'high' }, 'pier', 'clear'), k0);
  assert.notEqual(warmupKey(baseGame, 'pier', 'rain'), k0);
  assert.notEqual(warmupKey({ ...baseGame, arsenal: { slots: ['sniper', 'revolver', 'knife'] } }, 'pier', 'clear'), k0);
  assert.notEqual(warmupKey({ ...baseGame, matchRules: { specials: true } }, 'pier', 'clear'), k0);
  assert.notEqual(warmupKey(baseGame, 'pier', 'clear', { team: true }), k0);
  assert.ok(PREP_CAPS.gateMs > 0);
});

test('net_validate & net_validate_lobby: ready, prep and prepProg messages validate cleanly', () => {
  const okReady = cleanMsg({ t: 'ready', id: 7, ts: 1000, extra: 'drop' });
  assert.deepEqual(okReady, { t: 'ready', id: 7, ts: 1000 });
  assert.equal(cleanMsg({ t: 'ready', id: -1, ts: 1000 }), null);
  assert.equal(senderOk(okReady, 2, null, 1, 'duel'), true);

  assert.ok(LOBBY_TYPES.has('prep'));
  assert.ok(LOBBY_TYPES.has('prepProg'));
  const rawPrep = { t: 'prep', id: 3, mode: 'tdm', map: 'pier', wx: 'clear', ws: 123, n: 7, rp: 'standard', ts: 500 };
  const cleaned = cleanLobbyMsg(rawPrep, 1, 1);
  assert.deepEqual(cleaned, { t: 'prep', id: 3, mode: 'tdm', map: 'pier', wx: 'clear', ws: 123, n: 7, rp: 'standard', ts: 500 });
  // host-only enforcement on prep & prepProg
  assert.equal(cleanLobbyMsg(rawPrep, 2, 1), null);
  assert.equal(senderOk(rawPrep, 2, null, 1, 'tdm'), false);
  assert.equal(cleanLobbyMsg({ ...rawPrep, wx: 'nope' }, 1, 1), null);

  const okProg = cleanLobbyMsg({ t: 'prepProg', id: 3, done: 2, total: 4, ts: 501 }, 1, 1);
  assert.deepEqual(okProg, { t: 'prepProg', id: 3, done: 2, total: 4, ts: 501 });
  assert.equal(cleanLobbyMsg({ t: 'prepProg', id: 3, done: 5, total: 4 }, 1, 1), null);
  assert.equal(cleanLobbyMsg({ t: 'prepProg', id: 3, done: 1, total: 2 }, 2, 1), null);
});

test('preparation key uses the requested primary and room setting before applying the loadout', () => {
  const g = { arsenal: { slots: ['ar', 'revolver', 'knife'] }, rules: { specials: true } };
  const key = o => warmupKey(g, 'town', 'clear', o);
  assert.notEqual(key({ primary: 'sniper' }), key({ primary: 'ar' }));
  assert.notEqual(key({ specials: false }), key({ specials: true }));
  const first = key({ primary: 'sniper' });
  g.arsenal.slots[0] = 'sniper';
  assert.equal(key({}), first);
});

test('parallel compilation returns the render target before yielding to the next frame', async () => {
  let target = 'original', complete;
  const r = { getRenderTarget: () => target, setRenderTarget: v => { target = v; },
    compileAsync: () => new Promise(resolve => { complete = resolve; }) };
  const job = compileAsyncCapped(r, {}, {}, 'warm', 100);
  assert.equal(target, 'original');
  target = 'new';
  complete();
  assert.ok(await job);
  assert.equal(target, 'new');
});
