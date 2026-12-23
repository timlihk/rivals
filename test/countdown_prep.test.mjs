// Unit tests for fast-deploy countdown weapon prep scheduling, deferral gating, slice budgeting,
// and shortened/skipped countdown flush fallback (src/countdown_prep.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAST_DEPLOY } from '../src/config_prep.js';
const ON = { ...FAST_DEPLOY, deferWeapons: true }; // the deferral switched on (off by default since a smoothness pass)
import {
  shouldDeferWeaponPrep,
  remainingTeamCountdownMs,
  remainingCountdownMs,
  isCountdownActive,
  isCombatLive,
  chooseSliceBudgetMs,
  planWeaponPrep,
  createCountdownPrep,
  flushDeferredPrep,
} from '../src/countdown_prep.js';

test('shouldDeferWeaponPrep: off by default; ?fastdeploy (ctx.fast) or the config flag turns it on', () => {
  assert.equal(FAST_DEPLOY.deferWeapons, false);
  assert.equal(shouldDeferWeaponPrep({ manual: false, forceVeil: false, countdownMs: 5000 }), false);
  assert.equal(shouldDeferWeaponPrep({ manual: false, forceVeil: false, countdownMs: 5000, fast: true }), true);
  assert.equal(shouldDeferWeaponPrep({ manual: false, forceVeil: false, countdownMs: 5000 }, { ...FAST_DEPLOY, deferWeapons: true }), true);
  assert.equal(shouldDeferWeaponPrep({ manual: true, forceVeil: false, countdownMs: 5000, fast: true }), false, 'manual still never defers');
});

test('shouldDeferWeaponPrep (when on): defers only with guaranteed countdown and non-manual, non-forced start', () => {
  assert.equal(shouldDeferWeaponPrep({ manual: false, forceVeil: false, countdownMs: 3000 }, ON), true);
  assert.equal(shouldDeferWeaponPrep({ manual: false, forceVeil: false, countdownMs: FAST_DEPLOY.minCountdownMs }, ON), true);
  assert.equal(shouldDeferWeaponPrep({ manual: false, forceVeil: false, countdownMs: FAST_DEPLOY.minCountdownMs - 1 }, ON), false);
  assert.equal(shouldDeferWeaponPrep({ manual: false, forceVeil: false, countdownMs: 0 }, ON), false);
  assert.equal(shouldDeferWeaponPrep({ manual: false, forceVeil: false }, ON), false);
  assert.equal(shouldDeferWeaponPrep({ manual: true, forceVeil: false, countdownMs: 5000 }, ON), false);
  assert.equal(shouldDeferWeaponPrep({ manual: false, forceVeil: true, countdownMs: 5000 }, ON), false);
});

test('remainingTeamCountdownMs: handles fresh start, late joiner (sc), practice, and elapsed t0', () => {
  assert.equal(remainingTeamCountdownMs({ t0: 15000, rules: {} }, 10000), 5000);
  assert.equal(remainingTeamCountdownMs({ t0: 15000, rules: { practice: true } }, 10000), 0);
  assert.equal(remainingTeamCountdownMs({ t0: 15000, sc: { a: 1 }, rules: {} }, 10000), 0);
  assert.equal(remainingTeamCountdownMs({ t0: 9000, rules: {} }, 10000), 0);
  assert.equal(remainingTeamCountdownMs(null, 10000), 0);
});

test('isCountdownActive, isCombatLive, and remainingCountdownMs cover duel and team modes', () => {
  // Solo duel countdown (countT goes from 3.7 down to 0.7)
  const soloCd = { state: 'countdown', countT: 3.2, _waitRound: false, mp: null };
  assert.equal(isCountdownActive(soloCd), true);
  assert.equal(isCombatLive(soloCd), false);
  assert.equal(Math.round(remainingCountdownMs(soloCd, 1000)), 2500);

  // Duel waiting for host round message behind veil
  const waitRound = { state: 'countdown', countT: 999, _waitRound: true, mp: { role: 'guest' } };
  assert.equal(isCountdownActive(waitRound), false);
  assert.equal(isCombatLive(waitRound), false);
  assert.equal(remainingCountdownMs(waitRound, 1000), Infinity);

  // Online duel countdown uses wall clock countdownEndsAt - duelLiveOffsetMs
  const mpCd = { state: 'countdown', countT: 3.7, countdownEndsAt: 5700, _waitRound: false, mp: { role: 'host' }, manual: false };
  assert.equal(isCountdownActive(mpCd), true);
  assert.equal(remainingCountdownMs(mpCd, 3000), 2000);

  // Team mode countdown: state is 'live' while tdm.counting is true
  const teamCdOffline = { state: 'live', time: 10, tdm: { counting: true, online: false, t0: 14200 } };
  assert.equal(isCountdownActive(teamCdOffline), true);
  assert.equal(isCombatLive(teamCdOffline), false);
  assert.equal(remainingCountdownMs(teamCdOffline, 0), 4200);

  const teamCdOnline = { state: 'live', tdm: { counting: true, online: true, t0: 25000 }, net: { serverNow: () => 22500 } };
  assert.equal(isCountdownActive(teamCdOnline), true);
  assert.equal(isCombatLive(teamCdOnline), false);
  assert.equal(remainingCountdownMs(teamCdOnline, 0), 2500);

  // Truly live combat (duel or team after countdown)
  const liveDuel = { state: 'live', tdm: null };
  assert.equal(isCountdownActive(liveDuel), false);
  assert.equal(isCombatLive(liveDuel), true);
  assert.equal(remainingCountdownMs(liveDuel, 1000), 0);

  const liveTeam = { state: 'live', tdm: { counting: false, online: false, t0: 10000 } };
  assert.equal(isCountdownActive(liveTeam), false);
  assert.equal(isCombatLive(liveTeam), true);
});

test('chooseSliceBudgetMs: normal slice, rush slice near end, Infinity drain right before live', () => {
  assert.equal(chooseSliceBudgetMs(2500), FAST_DEPLOY.sliceMs);
  assert.equal(chooseSliceBudgetMs(FAST_DEPLOY.rushBelowMs + 1), FAST_DEPLOY.sliceMs);
  assert.equal(chooseSliceBudgetMs(FAST_DEPLOY.rushBelowMs), FAST_DEPLOY.rushSliceMs);
  assert.equal(chooseSliceBudgetMs(FAST_DEPLOY.drainBeforeLiveMs + 1), FAST_DEPLOY.rushSliceMs);
  assert.equal(chooseSliceBudgetMs(FAST_DEPLOY.drainBeforeLiveMs), Infinity);
  assert.equal(chooseSliceBudgetMs(0), Infinity);
});

test('planWeaponPrep: splits active weapon for veil and off-hand/specials/optic for countdown', () => {
  const proc = new Set(['ar', 'revolver', 'knife', 'grapple', 'drone', 'shrink']);
  const p1 = planWeaponPrep({
    slots: ['ar', 'revolver', 'knife'],
    specials: ['grapple', 'drone', 'shrink'],
    allowSpecial: false,
    wantHD: true,
    proceduralIds: proc,
  });
  assert.deepEqual(p1.veil.hd, ['ar']);
  assert.deepEqual(p1.veil.fits, []); // active weapon gets HD directly, skipping redundant lite fit
  assert.deepEqual(p1.veil.warm, ['ar']);
  assert.deepEqual(p1.deferred.hd, ['revolver', 'knife']);
  assert.deepEqual(p1.deferred.fits, []);
  assert.deepEqual(p1.deferred.warm, ['revolver', 'knife']);
  assert.equal(p1.deferred.optic, true);

  // With specials enabled: specials go into deferred fits and deferred warm
  const p2 = planWeaponPrep({
    slots: ['ar', 'revolver', 'knife'],
    specials: ['grapple', 'drone', 'shrink'],
    allowSpecial: true,
    wantHD: true,
    proceduralIds: proc,
  });
  assert.deepEqual(p2.deferred.hd, ['revolver', 'knife']);
  assert.deepEqual(p2.deferred.fits, ['grapple', 'drone', 'shrink']);
  assert.deepEqual(p2.deferred.warm, ['revolver', 'knife', 'grapple', 'drone', 'shrink']);

  // Low quality (wantHD: false): active gets lite fit behind veil; off-hand gets deferred fits
  const p3 = planWeaponPrep({
    slots: ['ar', 'revolver', 'knife'],
    specials: ['grapple', 'drone', 'shrink'],
    allowSpecial: false,
    wantHD: false,
    proceduralIds: proc,
  });
  assert.deepEqual(p3.veil.hd, []);
  assert.deepEqual(p3.veil.fits, ['ar']);
  assert.deepEqual(p3.deferred.hd, []);
  assert.deepEqual(p3.deferred.fits, ['revolver', 'knife']);
  assert.deepEqual(p3.deferred.warm, ['revolver', 'knife']);

  // Service weapon primary (not in proceduralIds): active falls back to veil lite fit
  const p4 = planWeaponPrep({
    slots: ['m4a1', 'revolver', 'knife'],
    specials: ['grapple'],
    allowSpecial: false,
    wantHD: true,
    proceduralIds: proc,
  });
  assert.deepEqual(p4.veil.hd, []);
  assert.deepEqual(p4.veil.fits, ['m4a1']);
  assert.deepEqual(p4.deferred.hd, ['revolver', 'knife']);
});

test('createCountdownPrep: steps optic -> hd -> fits -> warm in slices and completes before live', () => {
  const log = [];
  let opticStep = 0, hdStep = 0, fitStep = 0, warmStep = 0;
  let nowVal = 1000;
  const game = { state: 'countdown', countT: 3.0, _waitRound: false };
  const plan = { hd: ['revolver', 'knife'], fits: ['grapple'], warm: ['revolver', 'knife', 'grapple'], optic: true };
  const prep = createCountdownPrep(game, plan, {
    now: () => nowVal,
    stepOptic: () => { log.push('optic:' + opticStep); nowVal += 1; return { done: ++opticStep >= 2, waiting: false }; },
    stepHD: (ids, budget) => { log.push('hd:' + hdStep + ':' + budget); nowVal += 2; return ++hdStep >= 2; },
    stepFits: (ids, budget) => { log.push('fit:' + fitStep + ':' + budget); nowVal += 2; return ++fitStep >= 2; },
    stepWarm: (ids, budget) => { log.push('warm:' + warmStep + ':' + budget); nowVal += 1; return { done: ++warmStep >= 2, waiting: false }; },
    drainAll: () => { log.push('drain'); },
    flushAsync: async () => { log.push('flush'); },
  });

  let guard = 0;
  while (!prep.done && guard++ < 20) prep.step();
  assert.equal(prep.done, true);
  assert.equal(prep.stats.completedBeforeLive, true);
  assert.equal(prep.stats.drained, false);
  const idx = (prefix) => log.findIndex((s) => s.startsWith(prefix));
  assert.ok(idx('optic:0') >= 0 && idx('optic:0') < idx('hd:0:'));
  assert.ok(idx('hd:1:') >= 0 && idx('hd:1:') < idx('fit:0:'));
  assert.ok(idx('fit:1:') >= 0 && idx('fit:1:') < idx('warm:0:'));
  assert.equal(log.includes('drain'), false);
});

test('createCountdownPrep: drains synchronously when remaining countdown <= drainBeforeLiveMs', () => {
  let drained = 0;
  const game = { state: 'countdown', countT: 0.85, _waitRound: false }; // 150 ms left <= 250 ms
  const plan = { hd: ['revolver'], fits: [], warm: ['revolver'], optic: true };
  const prep = createCountdownPrep(game, plan, {
    stepOptic: () => ({ done: false, waiting: false }),
    stepHD: () => false,
    stepFits: () => true,
    stepWarm: () => ({ done: false, waiting: false }),
    drainAll: () => { drained++; },
    flushAsync: async () => {},
  });
  prep.step();
  assert.equal(drained, 1);
  assert.equal(prep.done, true);
  assert.equal(prep.stats.drained, true);
  assert.equal(prep.stats.completedBeforeLive, true);
});

test('createCountdownPrep: flushAsync drains behind the veil for skipped/shortened countdowns', async () => {
  let flushed = 0;
  const game = { state: 'menu' };
  const plan = { hd: ['revolver'], fits: [], warm: ['revolver'], optic: true };
  const prep = createCountdownPrep(game, plan, {
    stepOptic: () => ({ done: false, waiting: false }),
    stepHD: () => false,
    stepFits: () => true,
    stepWarm: () => ({ done: false, waiting: false }),
    drainAll: () => {},
    flushAsync: async () => { flushed++; },
  });
  await prep.flushAsync(1000);
  assert.equal(flushed, 1);
  assert.equal(prep.done, true);
  assert.equal(prep.stats.flushedBehindVeil, true);
  // Idempotent
  await prep.flushAsync(1000);
  assert.equal(flushed, 1);

  // flushDeferredPrep handles null/done games and forwards to game._countdownPrep.flushAsync
  assert.equal(await flushDeferredPrep(null), true);
  assert.equal(await flushDeferredPrep({}), true);
  assert.equal(await flushDeferredPrep({ _countdownPrep: prep }), true);
  let f2 = 0;
  const prep2 = createCountdownPrep(game, plan, {
    stepOptic: () => ({ done: false }), stepHD: () => false, stepFits: () => true,
    stepWarm: () => ({ done: false }), drainAll: () => {}, flushAsync: async () => { f2++; },
  });
  await flushDeferredPrep({ _countdownPrep: prep2 }, 1000);
  assert.equal(f2, 1);
  assert.equal(prep2.done, true);
});
