// The kill replay after a lost duel round: the plan (src/killcam_plan.js), how much
// longer the round end gets and who decides it (src/mode_duel.js, src/net_game.js), the two wire fields
// (src/net_validate.js) and the proof that KILLCAM.duel = false is the round end as it was.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { KILLCAM } = await import('../src/config_killcam.js');
const { RULES } = await import('../src/config.js');
const { duelReplayOn, planDuelReplay, clipDuel, cleanDuelExtra, duelGrant, replayClock } = await import('../src/killcam_plan.js');
const { DuelPart } = await import('../src/mode_duel.js');
const { NetGamePart } = await import('../src/net_game.js');
const { cleanMsg } = await import('../src/net_validate.js');

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
const base = { on: true, kind: 'shot', killer: 101, victim: 1, roundEnd: RULES.roundEnd };
const OFF = { ...KILLCAM, duel: false };

// the flag off for the length of fn (the game code reads the one KILLCAM object)
function flagOff(fn) {
  const was = KILLCAM.duel;
  KILLCAM.duel = false;
  try { return fn(); } finally { KILLCAM.duel = was; }
}

test('on: the flag and the player\'s own setting', () => {
  assert.equal(KILLCAM.duel, true, 'on by default');
  assert.equal(duelReplayOn({}), true);
  assert.equal(duelReplayOn({ killcam: true }), true);
  assert.equal(duelReplayOn({ killcam: false }), false, 'the player switched replays off');
  assert.equal(duelReplayOn(null), false);
  assert.equal(duelReplayOn({ killcam: true }, OFF), false);
});

test('plan: about 1.5 s of lead (3 s in team play), the fall, the slow end; it says how much the round end grows', () => {
  const p = planDuelReplay(base);
  near(p.lead, KILLCAM.duelLead);
  assert.ok(p.lead < KILLCAM.lead / 2 + 1e-9, 'half the team replay or less');
  near(p.tail, KILLCAM.tail);
  near(p.wall, p.lead + p.tail + p.slowLast * (1 / p.slowRate - 1));
  near(p.extra, p.wall + KILLCAM.margin - RULES.roundEnd);
  assert.ok(p.extra > 0 && p.extra <= KILLCAM.duelExtraMax);
  near(replayClock(p, 0), -p.lead);
  near(replayClock(p, p.wall), p.tail);
});

test('plan: the growth is bounded by duelExtraMax whatever the other numbers are; the replay shrinks to fit', () => {
  for (const duelExtraMax of [0, 0.1, 0.3, 0.6, 1, 5]) {
    for (const duelLead of [1.2, 1.5, 3, 6]) {
      const cfg = { ...KILLCAM, duelExtraMax, duelLead };
      const p = planDuelReplay(base, cfg);
      if (!p) continue;
      assert.ok(p.extra >= 0 && p.extra <= duelExtraMax + 1e-9, `extra ${p.extra} max ${duelExtraMax}`);
      assert.ok(p.wall + cfg.margin <= RULES.roundEnd + p.extra + 1e-9, 'it ends before the round end does');
      assert.ok(p.lead >= cfg.minLead - 1e-9);
    }
  }
  const tight = planDuelReplay(base, { ...KILLCAM, duelExtraMax: 0 });
  near(tight.extra, 0);
  assert.ok(tight.lead < KILLCAM.duelLead, 'no growth allowed: a shorter replay inside the round end');
  assert.equal(planDuelReplay({ ...base, roundEnd: 1 }, { ...KILLCAM, duelExtraMax: 0 }), null, 'too short to be worth it');
});

test('plan: nothing to show for a fall, an own grenade, no killer, a switched-off replay or flag', () => {
  assert.equal(planDuelReplay({ ...base, kind: 'fall' }), null);
  assert.equal(planDuelReplay({ ...base, kind: 'self' }), null);
  assert.equal(planDuelReplay({ ...base, killer: 0 }), null);
  assert.equal(planDuelReplay({ ...base, killer: 1 }), null, 'killed by myself');
  assert.equal(planDuelReplay({ ...base, on: false }), null);
  assert.equal(planDuelReplay(base, OFF), null);
  assert.equal(planDuelReplay({ ...base, roundEnd: NaN }), null);
});

test('a round shorter than the lead: the replay is cut to the recorded seconds and the growth with it', () => {
  const p = planDuelReplay(base);
  assert.equal(clipDuel(p, 5, RULES.roundEnd), p);
  const c = clipDuel(p, 1.3, RULES.roundEnd);
  near(c.lead, 1.3);
  near(c.extra, Math.max(0, c.wall + KILLCAM.margin - RULES.roundEnd));
  assert.ok(c.extra < p.extra);
  assert.equal(clipDuel(p, 0.8, RULES.roundEnd), null);
  assert.equal(clipDuel(null, 5, RULES.roundEnd), null);
});

test('the growth on the wire: only a number inside the bound counts, and none when the flag is off', () => {
  near(cleanDuelExtra(0.4), 0.4);
  near(cleanDuelExtra(KILLCAM.duelExtraMax), KILLCAM.duelExtraMax);
  for (const bad of [undefined, null, NaN, -1, 0, '0.4', KILLCAM.duelExtraMax + 0.01, Infinity, {}]) assert.equal(cleanDuelExtra(bad), 0, String(bad));
  assert.equal(cleanDuelExtra(0.4, OFF), 0);
  near(duelGrant(1), planDuelReplay(base).extra);
  assert.equal(duelGrant(0), 0);
  assert.equal(duelGrant(undefined), 0);
  assert.equal(duelGrant(1, RULES.roundEnd, OFF), 0);
});

test('wire: a guest\'s death may carry kc, the host\'s verdict may carry x inside the bound', () => {
  const dead = { t: 'dead', v: 2, s: 1, r: 3, l: 1, ts: 5 };
  assert.equal(cleanMsg({ ...dead, kc: 1 }).kc, 1);
  assert.equal('kc' in cleanMsg(dead), false);
  assert.equal('kc' in (cleanMsg({ ...dead, kc: 'yes' }) || {}), false);
  const end = { t: 'end', w: 'host', n: 3, ts: 5 };
  near(cleanMsg({ ...end, x: 0.55 }).x, 0.55);
  assert.equal('x' in cleanMsg(end), false);
  for (const bad of [-0.1, KILLCAM.duelExtraMax + 0.5, 60, 'a', NaN]) assert.equal('x' in (cleanMsg({ ...end, x: bad }) || {}), false, 'x ' + bad);
});

// ---- the round end itself: the real DuelPart.endRound and onPlayerDeath with the page's parts stubbed
function duelGame(over = {}) {
  const calls = { death: 0, begin: 0, drop: 0 }, sent = [];
  const g = Object.assign(Object.create(DuelPart.prototype), {
    mode: 'duel', state: 'live', round: 2, score: [0, 0], winsNeeded: 5, mp: null, settings: {}, time: 10,
    input: null, lastHurtInfo: { weapon: 'ar', by: 101 },
    hud: { setScore() {}, banner() {}, medals: null },
    audio: { roundEnd() {}, say() {} },
    player: { alive: false, hp: 0, life: 1 }, bot: { id: 101, hp: 40 }, myId: 1,
    net: { send: (m) => sent.push(m) },
    killcam: { duelDeath: () => { calls.death++; return over.extra ?? 0.55; }, duelBegin: () => { calls.begin++; return true; }, duelDrop: () => { calls.drop++; } },
  }, over.game || {});
  return { g, calls, sent };
}

test('solo: a round lost to a kill grows by the replay\'s extra and the replay starts; a won round does not grow', () => {
  const { g, calls } = duelGame();
  g.onPlayerDeath();
  assert.equal(g.state, 'roundEnd');
  near(g.roundEndT, RULES.roundEnd + 0.55);
  assert.deepEqual(calls, { death: 1, begin: 1, drop: 0 });
  const w = duelGame();
  w.g.endRound('player', { weapon: 'ar' });
  assert.equal(w.g.roundEndT, RULES.roundEnd);
  assert.equal(w.calls.begin, 0);
});

test('solo: no replay to show (extra 0) leaves the round end as it is', () => {
  const { g, calls } = duelGame({ extra: 0 });
  g.onPlayerDeath();
  assert.equal(g.roundEndT, RULES.roundEnd);
  assert.equal(calls.begin, 0);
});

test('the growth can never pass the bound, whatever the replay or the host says', () => {
  const { g } = duelGame({ extra: 30 });
  g.onPlayerDeath();
  assert.equal(g.roundEndT, RULES.roundEnd, 'a number outside the bound is not used');
  const e = duelGame();
  e.g.endRound('player', {}, 99);
  assert.equal(e.g.roundEndT, RULES.roundEnd);
  const ok = duelGame();
  ok.g.endRound('player', {}, KILLCAM.duelExtraMax);
  near(ok.g.roundEndT, RULES.roundEnd + KILLCAM.duelExtraMax);
});

test('online, the host lost: it decides the growth and tells the guest in its verdict', () => {
  const { g, sent, calls } = duelGame({ game: { mp: { role: 'host' } } });
  g.onPlayerDeath();
  near(g.roundEndT, RULES.roundEnd + 0.55);
  assert.equal(sent[0].t, 'end'); assert.equal(sent[0].w, 'guest');
  near(sent[0].x, 0.55);
  assert.equal(calls.begin, 1);
});

test('online, the guest lost: it only asks (kc); the round goes on until the host\'s verdict', () => {
  const { g, sent, calls } = duelGame({ game: { mp: { role: 'guest' } } });
  g.onPlayerDeath();
  assert.equal(g.state, 'live', 'the guest never ends a round itself');
  assert.equal(sent[0].t, 'dead'); assert.equal(sent[0].kc, 1);
  assert.equal(calls.begin, 0);
  // the host's verdict with its number: both pages now count the same round end
  const net = Object.assign(new NetGamePart(), { mode: 'duel', state: 'live', round: 2, mp: { role: 'guest' }, endRound: (w, info, x) => g.endRound(w, info, x) });
  net._mpEnd({ t: 'end', w: 'host', n: 2, info: { weapon: 'ar' }, x: 0.55 });
  near(g.roundEndT, RULES.roundEnd + 0.55);
  assert.equal(calls.begin, 1);
});

test('online, the host hears the guest died: kc grants the full plan\'s growth, no kc grants none', () => {
  const run = (kc) => {
    const ends = [], sent = [];
    const h = Object.assign(new NetGamePart(), { mode: 'duel', state: 'live', round: 2, mp: { role: 'host' }, player: { alive: true },
      endRound: (w, info, x) => ends.push([w, x]), net: { send: (m) => sent.push(m) } });
    h._mpDead({ t: 'dead', v: 2, s: 1, r: 2, ts: 1, ...(kc === undefined ? {} : { kc }) });
    return { ends, sent };
  };
  const yes = run(1);
  near(yes.ends[0][1], planDuelReplay(base).extra);
  near(yes.sent[0].x, planDuelReplay(base).extra);
  const no = run(undefined);
  assert.equal(no.ends[0][1], 0);
  assert.equal('x' in no.sent[0], false);
});

test('a guest that lost without the host\'s grant shows no replay; the winner never shows one', () => {
  const { g, calls } = duelGame({ game: { mp: { role: 'guest' } } });
  g.onPlayerDeath();
  g.endRound('bot', { weapon: 'ar' }, undefined);
  assert.equal(g.roundEndT, RULES.roundEnd);
  assert.deepEqual([calls.begin, calls.drop], [0, 1]);
  const w = duelGame({ game: { mp: { role: 'guest' } } });
  w.g.endRound('player', { weapon: 'ar' }, 0.55);
  near(w.g.roundEndT, RULES.roundEnd + 0.55); // the winner waits with the loser
  assert.equal(w.calls.begin, 0);
});

test('KILLCAM.duel off: the round end is exactly as before, in every path', () => flagOff(() => {
  // solo
  const s = duelGame();
  s.g.onPlayerDeath();
  assert.equal(s.g.roundEndT, RULES.roundEnd);
  assert.deepEqual(s.calls, { death: 0, begin: 0, drop: 0 }, 'the replay is never asked');
  // host lost
  const h = duelGame({ game: { mp: { role: 'host' } } });
  h.g.onPlayerDeath();
  assert.equal(h.g.roundEndT, RULES.roundEnd);
  assert.deepEqual(h.sent, [{ t: 'end', w: 'guest', info: { weapon: 'ar', by: 101 }, n: 2 }], 'the message as it was');
  // guest lost
  const c = duelGame({ game: { mp: { role: 'guest' } } });
  c.g.onPlayerDeath();
  assert.deepEqual(c.sent, [{ t: 'dead', info: { weapon: 'ar', by: 101 }, r: 2, v: 1, s: 101, l: 1 }]);
  c.g.endRound('bot', { weapon: 'ar' }, 0.55);
  assert.equal(c.g.roundEndT, RULES.roundEnd, 'a host with the flag on cannot stretch this page');
  assert.equal(c.calls.begin, 0);
  // the host hears a guest that asks
  const ends = [], sent = [];
  const host = Object.assign(new NetGamePart(), { mode: 'duel', state: 'live', round: 2, mp: { role: 'host' }, player: { alive: true },
    endRound: (w, info, x) => ends.push([w, x]), net: { send: (m) => sent.push(m) } });
  host._mpDead({ t: 'dead', v: 2, s: 1, r: 2, ts: 1, kc: 1 });
  assert.equal(ends[0][1], 0);
  assert.equal('x' in sent[0], false);
}));
