// SAVIOUR for a remote teammate: the 'hit' the relay already broadcasts names the
// victim and the shooter, so a client can attribute the hurt even though it does not simulate the teammate.
// No new message, no new bytes. A simulated three-client exchange: the enemy's client reports the hit, this
// client receives it (NetGamePart._mpHit, the same entry point the real dispatch uses), and this client's
// kill of that enemy either earns the medal or does not. The negative cases are the checks the proposal
// mirrors from net_sync.js acceptHit (live, life, protection, dead victim, hostile shooter) plus a hurt the
// sender was never entitled to report and a message that is malformed or delivered twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Roster } from '../src/combatants.js';
import { NetGamePart } from '../src/net_game.js';
import { MedalBanner } from '../src/hud_medals.js';
import { MEDAL } from '../src/medal_rules.js';

const NOW = 1_000_000;   // the relay clock the touch-free test game reports
const T0 = 10;           // game time of the hit

function ent(extra = {}) {
  return { life: 1, alive: true, hp: 100, protectedUntil: 0, remote: true, body: { x: 4, y: 0, z: 0 }, ...extra };
}

// This client (id 1, blue) holds: itself, a remote human teammate (2, blue, another client's player), an
// enemy human (3, red, another client's player) and a bot teammate it simulates itself (100, blue).
function client(o = {}) {
  const R = new Roster();
  R.reset(1);
  const me = ent({ remote: false, body: { x: 0, y: 0, z: 0 } });
  const mate = ent();
  const foe = ent();
  const bot = o.botEnt || ent({ remote: false });
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, name: 'ME', ent: me });
  R.add({ id: 2, team: 0, kind: 'remote', owner: 2, name: 'MATE', ent: mate });
  R.add({ id: 3, team: 1, kind: 'remote', owner: 3, name: 'FOE', ent: foe });
  R.add({ id: 100, team: 0, kind: 'bot', owner: 1, name: 'BOT', ent: bot });
  const game = Object.assign(new NetGamePart(), {
    roster: R, mode: o.mode || 'tdm', state: 'live', time: T0, myId: 1, round: 1, score: [0, 0],
    player: { hp: 100, body: { x: 0, y: 0, z: 0 } },
    arsenal: { shots: 0, hits: 0, heads: 0, dealt: 0 },
    tdm: { kills: [], stats: { shots: 0, hits: 0, heads: 0, dealt: 0 } },
    net: { peer: true, hostId: 1, ping: 40, ws: null, clock: { offset: 0, n: 5 }, serverNow: () => NOW },
    accepted: [], calls: [],
  });
  game.netSync = { acceptHit: (d, c) => { game.accepted.push(d.v); return !!c && !!c.ent.alive; } };
  game.hit = (...args) => game.calls.push(args);
  const banner = new MedalBanner(game);
  game.hud = { medals: banner };
  game.banner = banner;
  game.state = 'live';
  banner.update(0); // the per-frame call that pins the match signature, as the game does before any kill
  return { game, R, banner, me, mate, foe, bot };
}

// the message the enemy's own client broadcasts for one hit on the teammate (src/bot.js damage)
const hitOnMate = (o = {}) => ({
  t: 'hit', v: 2, s: 3, l: 1, dmg: 35, w: 'ar', head: false, lethal: false,
  x: 0, z: 0, ts: NOW, ...o,
});

// this client kills the enemy at game time `at` (a scoring kill, as mode_tdm.js does it)
function killFoe(c, at) {
  c.game.time = at;
  c.banner.noteKill(c.R.get(3), {});
  return c.banner.state;
}

test('saviour: an enemy hits a remote teammate, this client kills it inside the window', () => {
  const c = client();
  c.game._mpHit(hitOnMate());
  assert.equal(c.banner.state.allyHurt[3], T0, 'the hit armed the enemy, at the game time it arrived');
  const state = killFoe(c, T0 + 1);
  assert.equal(state.medals.SAVIOUR, 1, 'SAVIOUR is awarded for the remote teammate');
  assert.equal(state.allyHurt[3], T0);
  assert.deepEqual(c.game.calls, [], 'a hit on a teammate this client does not own applies no damage here');
  assert.deepEqual(c.game.accepted, [], 'acceptHit is not consulted for a victim this client does not own');
});

test('saviour: exactly MEDAL.SAVIOUR_S counts, one millisecond more does not', () => {
  const inside = client();
  inside.game._mpHit(hitOnMate());
  assert.equal(killFoe(inside, T0 + MEDAL.SAVIOUR_S).medals.SAVIOUR, 1, 'exactly 2.0 s');
  const outside = client();
  outside.game._mpHit(hitOnMate());
  assert.equal(killFoe(outside, T0 + MEDAL.SAVIOUR_S + 0.001).medals.SAVIOUR, undefined, '2.001 s is too late');
});

test('saviour: a hurt recorded after the kill does not count', () => {
  const c = client();
  c.game.time = T0 + 1;
  c.game._mpHit(hitOnMate());          // arrives after the kill below, in real time
  c.game.time = T0;
  c.banner.noteKill(c.R.get(3), {});   // the kill happened first
  assert.equal(c.banner.state.medals.SAVIOUR, undefined, 'the rule refuses a negative age');
});

test('saviour: a teammate shooting the teammate arms nothing', () => {
  const c = client();
  c.game._mpHit(hitOnMate({ s: 100 })); // the bot teammate this client owns (friendly fire off)
  c.game._mpHit(hitOnMate({ s: 2 }));   // the victim itself
  assert.deepEqual(c.banner.state.allyHurt, {});
  assert.equal(killFoe(c, T0 + 1).medals.SAVIOUR, undefined);
});

test('saviour: spawn-protected and dead victims arm nothing; the exact moment of protection ending does', () => {
  const prot = client();
  prot.mate.protectedUntil = T0 + 0.001;
  prot.game._mpHit(hitOnMate());
  assert.deepEqual(prot.banner.state.allyHurt, {}, 'still protected, as acceptHit would refuse it');
  assert.equal(killFoe(prot, T0 + 1).medals.SAVIOUR, undefined);

  const edge = client();
  edge.mate.protectedUntil = T0;
  edge.game._mpHit(hitOnMate());
  assert.equal(edge.banner.state.allyHurt[3], T0, 'protection is over at the exact moment');

  const dead = client();
  dead.mate.alive = false;
  dead.game._mpHit(hitOnMate());
  assert.deepEqual(dead.banner.state.allyHurt, {});
  assert.equal(killFoe(dead, T0 + 1).medals.SAVIOUR, undefined);
});

test('saviour: a hit of another life, zero damage, or a match that is not live arms nothing', () => {
  const stale = client();
  stale.game._mpHit(hitOnMate({ l: 2 })); // the teammate is on life 1 here
  assert.deepEqual(stale.banner.state.allyHurt, {}, 'a hit on an older life is refused by the victim owner');

  const zero = client();
  zero.game._mpHit(hitOnMate({ dmg: 0 })); // a grapple ping / shrink tag: not a hurt
  assert.deepEqual(zero.banner.state.allyHurt, {});

  const idle = client();
  idle.game.state = 'countdown';
  idle.game._mpHit(hitOnMate());
  assert.deepEqual(idle.banner.state.allyHurt, {}, 'acceptHit needs a live match');
});

test('saviour: in a duel (teams -1) a hit on the opponent puppet arms nothing', () => {
  const R = new Roster();
  R.reset(1);
  const me = ent({ remote: false, body: { x: 0, y: 0, z: 0 } });
  const foe = ent();
  R.add({ id: 1, kind: 'local', owner: 1, ent: me });
  R.add({ id: 2, kind: 'remote', owner: 2, ent: foe });
  const game = Object.assign(new NetGamePart(), {
    roster: R, mode: 'duel', state: 'live', time: T0, myId: 1, round: 1,
    net: { peer: true, clock: { offset: 0 }, serverNow: () => NOW }, accepted: [], calls: [],
  });
  game.netSync = { acceptHit: () => true };
  const banner = new MedalBanner({ roster: R, mode: 'duel', state: 'live', time: T0, player: { hp: 100 }, arsenal: {}, tdm: null, round: 1, score: [0, 0] });
  game.hud = { medals: banner };
  game._mpHit({ t: 'hit', v: 2, s: 1, l: 1, dmg: 35, w: 'ar', x: 0, z: 0, ts: NOW });
  assert.deepEqual(banner.state.allyHurt, {}, 'no team, no teammate');
});

test('saviour: a malformed or duplicated hit message never throws and never invents an award', () => {
  const c = client();
  for (const d of [{}, { v: '2', s: 3 }, { v: 99, s: 3 }, { v: 2 }, hitOnMate({ s: NaN }),
    hitOnMate({ dmg: 'x' }), hitOnMate({ l: undefined })]) {
    assert.doesNotThrow(() => c.game._mpHit(d), 'malformed: ' + JSON.stringify(d));
  }
  // a null or undefined body never reaches _mpHit: the dispatch drops it first (checked in the test below)
  assert.deepEqual(c.banner.state.allyHurt, {}, 'nothing was recorded from a malformed message');

  c.game._mpHit(hitOnMate());
  const armed = c.banner.state;
  c.game._mpHit(hitOnMate()); // the same message delivered twice
  assert.equal(c.banner.state, armed, 'the second delivery changes nothing (same time, same enemy)');
  assert.deepEqual(Object.keys(c.banner.state.allyHurt), ['3']);
  assert.equal(killFoe(c, T0 + 1).medals.SAVIOUR, 1, 'one kill, one medal');
});

test('saviour: hits on entities this client owns behave exactly as before', () => {
  const c = client();
  c.game.time = T0;
  // an enemy hits this client's own player: applied, not an ally hurt
  c.game._mpHit({ t: 'hit', v: 1, s: 3, l: 1, dmg: 30, w: 'ar', head: false, x: 1.5, z: -2, ts: NOW });
  assert.deepEqual(c.game.accepted, [1], 'acceptHit is consulted for a victim this client owns');
  assert.deepEqual(c.game.calls, [[1, 30, 'body', null, 'ar', 3, { confirmed:true, leg:false, pressure:undefined, flame: false, chill: false, from: { x: 1.5, z: -2 }, lethal: undefined }]]);
  assert.deepEqual(c.banner.state.allyHurt, {}, 'the local player is not a teammate of itself');
  // an enemy hits the bot teammate this client simulates: applied, and not armed from the message either
  // (its own BotSenses.hurt is the local feed there, so nothing is counted twice)
  c.game._mpHit({ t: 'hit', v: 100, s: 3, l: 1, dmg: 12, w: 'ar', head: true, x: 0, z: 0, ts: NOW });
  assert.deepEqual(c.game.accepted, [1, 100]);
  assert.equal(c.game.calls.length, 2);
  assert.deepEqual(c.game.calls[1].slice(0, 6), [100, 12, 'head', null, 'ar', 3]);
  assert.deepEqual(c.banner.state.allyHurt, {}, 'a locally simulated teammate is fed by _watchAlly, not here');
});

test('saviour: through the real dispatch, a hit the sender may not report is dropped upstream', () => {
  const c = client();
  // f = 2 owns the teammate but not the shooter 3: senderOk refuses, so nothing reaches _mpHit
  c.game._onNet(hitOnMate(), 2);
  assert.deepEqual(c.banner.state.allyHurt, {});
  // a truncated message never survives cleanMsg, and an empty one never reaches _mpHit
  assert.doesNotThrow(() => c.game._onNet({ t: 'hit', v: 2, s: 3 }, 3));
  assert.doesNotThrow(() => c.game._onNet(null, 3));
  assert.doesNotThrow(() => c.game._onNet(undefined, 3));
  assert.deepEqual(c.banner.state.allyHurt, {});
  // the legal report of the enemy's own client (f = 3, s = 3) arrives and arms the medal
  c.game._onNet(hitOnMate(), 3);
  assert.equal(c.banner.state.allyHurt[3], T0);
  assert.equal(killFoe(c, T0 + 0.5).medals.SAVIOUR, 1);
});
