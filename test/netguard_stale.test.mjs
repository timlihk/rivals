// Netguard: stale-timestamp drops in playable() are counted (per direction, per message kind) and drive the
// "hits are not registering" HUD warning (src/net_sync.js _warnSlowHits, config NET.dropWarnCount/Window).
import test from 'node:test';
import assert from 'node:assert/strict';
import { NetSync } from '../src/net_sync.js';
import { playable } from '../src/net_validate_play.js';
import { NET } from '../src/config_net.js';

// a NetSync on a stub game: enough for noteStale / _warnSlowHits, and for playable's timestamp branch
function makeSync() {
  const warnings = [];
  const hud = { setNet: () => {}, setNetWarn: (t) => warnings.push(t) };
  const net = {
    ping: 40, peer: {}, clock: { offset: 0, n: 5 },
    measure: () => {}, serverNow: () => 1_000_000,
  };
  const game = { net, hud, roster: null, mode: 'tdm', state: 'live' };
  const ns = new NetSync(game);
  game.netSync = ns;
  return { game, ns, hud, warnings };
}

const HIT = { t: 'hit', v: 2, s: 1, l: 1, dmg: 10, w: 'ar', ts: 1_000_000 };

test('playable counts a future ts, a stale ts and a future vt drop, per reason and per kind', () => {
  const { game, ns } = makeSync();
  const now = 1_000_000;
  // future ts (applies to every message kind, including non-hit ones; the clock guard, NOT hit acceptance)
  assert.equal(playable({ ...HIT, t: 'st', ts: now + NET.maxRewind + 1 }, game), false);
  assert.equal(ns.stale.futureTs, 1);
  // a hit's ts in the future beyond maxRewind is a clock error and is dropped by the same guard
  assert.equal(playable({ ...HIT, ts: now + NET.maxRewind + 1 }, game), false);
  assert.equal(ns.stale.futureTs, 2);
  // stale ts (hit / pass only): the acceptance window is NET.hitWindow
  assert.equal(playable({ ...HIT, ts: now - NET.hitWindow - 1 }, game), false);
  assert.equal(ns.stale.staleTs, 1);
  // future vt (hit / pass only)
  assert.equal(playable({ ...HIT, ts: now, vt: now + NET.hitWindow + 1 }, game), false);
  assert.equal(ns.stale.futureVt, 1);
  assert.equal(ns.stale.drops, 4);
  assert.deepEqual(ns.stale.byKind, { st: 1, hit: 3 });
  // a pass is counted under its own kind
  assert.equal(playable({ ...HIT, t: 'pass', ts: now - NET.hitWindow - 1 }, game), false);
  assert.equal(ns.stale.byKind.pass, 1);
  assert.equal(ns.stale.staleTs, 2);
});

test('playable accepts a message at exactly the limit and does not count it', () => {
  const { game, ns } = makeSync();
  assert.equal(playable({ ...HIT, ts: 1_000_000 - NET.hitWindow, vt: 1_000_000 + NET.hitWindow }, game), true);
  assert.equal(ns.stale.drops, 0);
  assert.equal(playable({ ...HIT, ts: 1_000_000 + NET.maxRewind }, game), true, 'future ts is still guarded at maxRewind');
  assert.equal(ns.stale.drops, 0);
  // a hit/pass whose ts is within hitWindow but past maxRewind in the future is accepted (only the clock guard caps the future side)
  assert.equal(playable({ ...HIT, ts: 1_000_000 + NET.maxRewind + 1 }, game), false, 'past maxRewind future ts is still a clock error');
});

test('noteStale records a recent drop and _staleHits prunes it out of the window', () => {
  const { ns } = makeSync();
  ns.noteStale('hit', 'staleTs');
  ns.noteStale('pass', 'futureVt');
  ns.noteStale('st', 'futureTs');
  assert.equal(ns._staleHits(), 2, 'hit + pass count, the state message does not');
  // age the hits out of the window
  ns.stale.recent = ns.stale.recent.map((e) => ({ ...e, t: e.t - NET.dropWarnWindow - 1 }));
  assert.equal(ns._staleHits(), 0, 'drops outside the window are pruned');
});

test('_warnSlowHits shows the warning after dropWarnCount hit drops and clears when they age out', () => {
  const { ns, warnings } = makeSync();
  assert.equal(ns._slowHits, false);
  ns.noteStale('hit', 'staleTs');
  ns.noteStale('hit', 'futureVt');
  ns._warnSlowHits(100);
  assert.equal(ns._slowHits, false, 'two drops are not enough');
  ns.noteStale('hit', 'staleTs');
  ns._warnSlowHits(100);
  assert.equal(ns._slowHits, true);
  assert.equal(warnings.at(-1), 'Connection too slow: hits are not registering');
  // the hits age out: the warning clears
  ns.stale.recent = [];
  ns._warnSlowHits(100);
  assert.equal(ns._slowHits, false);
  assert.equal(warnings.at(-1), '');
});

test('_warnSlowHits shows the warning on a round trip past NET.hitWindow and clears on recovery', () => {
  const { ns, warnings } = makeSync();
  ns._warnSlowHits(NET.hitWindow + 1);
  assert.equal(ns._slowHits, true);
  assert.equal(warnings.at(-1), 'Connection too slow: hits are not registering');
  ns._warnSlowHits(NET.hitWindow);
  assert.equal(ns._slowHits, false);
  assert.equal(warnings.at(-1), '');
  // a round trip inside hitWindow but past the old 600 ms limit no longer warns by itself
  ns._warnSlowHits(NET.maxRewind + 1);
  assert.equal(ns._slowHits, false);
  // a state-message drop alone never triggers it
  ns.noteStale('st', 'futureTs');
  ns._warnSlowHits(100);
  assert.equal(ns._slowHits, false);
});

test('_clearSlowHits clears the warning whatever the drop count', () => {
  const { ns, warnings } = makeSync();
  ns.noteStale('hit', 'staleTs');
  ns.noteStale('hit', 'staleTs');
  ns.noteStale('hit', 'staleTs');
  ns._warnSlowHits(100);
  assert.equal(ns._slowHits, true);
  ns._clearSlowHits();
  assert.equal(ns._slowHits, false);
  assert.equal(warnings.at(-1), '');
});
