// Unit tests for team start countdown helpers and sweep match-advancement check (tools/verify-lib.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEAM_COUNTDOWN_DONE,
  waitForTeamCountdown,
  matchAdvanced,
  simWaitCountdownExpr,
} from '../tools/verify-lib.mjs';

test('TEAM_COUNTDOWN_DONE is false during countdown and true once counting ends', () => {
  const prev = globalThis.__game;
  const check = new Function('return ' + TEAM_COUNTDOWN_DONE);
  try {
    globalThis.__game = { tdm: null };
    assert.equal(check(), false);
    globalThis.__game = { tdm: { counting: true } };
    assert.equal(check(), false);
    globalThis.__game = { tdm: { counting: false } };
    assert.equal(check(), true);
    // Older builds without `counting` on tdm proceed immediately
    globalThis.__game = { tdm: {} };
    assert.equal(check(), true);
  } finally {
    if (prev === undefined) delete globalThis.__game; else globalThis.__game = prev;
  }
});

test('waitForTeamCountdown resolves once countdown ends and throws loudly on timeout', async () => {
  let polls = 0;
  const page = {
    label: 'sweep pier',
    async ev(expr) {
      if (expr === TEAM_COUNTDOWN_DONE) return ++polls >= 3;
      return { state: 'live', counting: true };
    },
  };
  assert.equal(await waitForTeamCountdown(page, 500, 'sweep pier', 10), true);
  assert.equal(polls, 3);

  const stuck = {
    label: 'stuck map',
    async ev(expr) {
      if (expr === TEAM_COUNTDOWN_DONE) return false;
      return { state: 'live', mode: 'tdm', counting: true };
    },
  };
  await assert.rejects(
    () => waitForTeamCountdown(stuck, 60, 'stuck map', 10),
    /stuck map: team start countdown did not end/,
  );
});

test('matchAdvanced requires the match clock to move or at least one shot fired', () => {
  assert.deepEqual(matchAdvanced({ clockBefore: 300000, clockAfter: 296000, shots: 0 }), {
    ok: true, clockMoved: true, shotsFired: false,
  });
  assert.deepEqual(matchAdvanced({ clockBefore: 300000, clockAfter: 300000, shots: 5 }), {
    ok: true, clockMoved: false, shotsFired: true,
  });
  assert.deepEqual(matchAdvanced({ clockBefore: 300000, clockAfter: 300000, shots: 0 }), {
    ok: false, clockMoved: false, shotsFired: false,
  });
  assert.deepEqual(matchAdvanced({ clockBefore: null, clockAfter: null, shots: 0 }), {
    ok: false, clockMoved: false, shotsFired: false,
  });
  assert.deepEqual(matchAdvanced({ clockBefore: null, clockAfter: null, shots: 1 }), {
    ok: true, clockMoved: false, shotsFired: true,
  });
});

test('simWaitCountdownExpr steps g.sim until countdown finishes and throws loudly if stuck', () => {
  const run = new Function('g', simWaitCountdownExpr(10));
  let steps = 0;
  const gOk = {
    tdm: { counting: true },
    sim() { steps++; if (steps >= 4) this.tdm.counting = false; },
  };
  run(gOk);
  assert.equal(steps, 4);
  assert.equal(gOk.tdm.counting, false);

  const gStuck = { tdm: { counting: true }, sim() {} };
  assert.throws(() => run(gStuck), /countdown did not end/);
});
