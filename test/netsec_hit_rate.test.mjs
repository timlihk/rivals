// Victim-side hit budget (net_sync.js acceptHit, net_rate.js shotCost / takeBudget). The shooter decides its
// hits and the victim only capped each one at the weapon's best single hit, so a hostile client could send a
// thousand maximum hits in one frame and kill everyone at once. Each accepted hit now costs the shooting time
// it represents (its share of the weapon's best hit x the weapon's interval) from a budget per shooter and
// victim that refills at NET_LIMITS.hitRate seconds per second up to NET_LIMITS.hitBurst: a client can deal no
// more than a perfect-aim player with one weapon, and honest play (even a 1.5 s stall delivered at once) passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NetSync } from '../src/net_sync.js';
import { Roster } from '../src/combatants.js';
import { maxDamage } from '../src/net_validate.js';
import { NET, NET_LIMITS as L } from '../src/config_net.js';
import { WEAPONS } from '../src/config.js';
import { shotCost, takeBudget } from '../src/net_rate.js';

function victimSide() {
  const R = new Roster();
  R.reset(1);
  const clock = { t: 50_000 };
  const me = { life: 3, alive: true, hp: 100, protectedUntil: 0 };
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, name: 'BEN', ent: me });
  R.add({ id: 2, team: 1, kind: 'remote', owner: 2, name: 'STRANGER', ent: { life: 1, alive: true } });
  R.add({ id: 3, team: 1, kind: 'remote', owner: 3, name: 'ADA', ent: { life: 1, alive: true } });
  const game = { roster: R, mode: 'tdm', state: 'live', time: 10, net: { clock: { offset: null }, ping: 40 } };
  const ns = new NetSync(game);
  ns._now = () => clock.t;
  return { ns, clock, local: R.get(1) };
}
const hit = (w, dmg, s = 2) => ({ v: 1, s, l: 3, dmg, w, head: true, lethal: false, x: 0, z: 0, ts: 1 });

test('shotCost is the shooting time a hit stands for', () => {
  assert.equal(shotCost('sniper', maxDamage('sniper', false)), WEAPONS.sniper.interval);
  assert.ok(Math.abs(shotCost('shotgun', maxDamage('shotgun', false) / 9) - WEAPONS.shotgun.interval / 9) < 1e-9); // one pellet
  // a hit for nothing still costs a floor share of a shot (NET_LIMITS.hitMinShare per pellet)
  assert.equal(shotCost('ar', 0), WEAPONS.ar.interval * L.hitMinShare);
  assert.equal(shotCost('nope', 0), 0);
});

test('a flood of tiny or empty hits (each answered with a receipt or a flinch) is cut too', () => {
  const { ns, local } = victimSide();
  let landed = 0;
  for (let i = 0; i < 5000; i++) if (ns.acceptHit({ ...hit('ar', i % 2 ? 0.1 : 0), q: 1 }, local)) landed++;
  assert.ok(landed <= Math.ceil(L.hitBurst / (WEAPONS.ar.interval * L.hitMinShare)), landed + ' landed');
});

test('takeBudget refills at the rate up to the burst', () => {
  const m = new Map();
  assert.equal(takeBudget(m, 'k', 0, 2, 1, 3), true);
  assert.equal(takeBudget(m, 'k', 0, 2, 1, 3), false);
  assert.equal(takeBudget(m, 'k', 1000, 2, 1, 3), true);
});

test('a flood of maximum sniper hits in one moment is cut at the burst', () => {
  const { ns, local } = victimSide();
  const max = maxDamage('sniper', false);
  let landed = 0;
  for (let i = 0; i < 1000; i++) if (ns.acceptHit(hit('sniper', max), local)) landed++;
  assert.equal(landed, Math.floor(L.hitBurst / WEAPONS.sniper.interval));
});

test('a flood from one shooter does not use up the budget of another', () => {
  const { ns, local } = victimSide();
  for (let i = 0; i < 100; i++) ns.acceptHit(hit('ar', maxDamage('ar', false)), local);
  assert.equal(ns.acceptHit(hit('ar', 30, 3), local), true);
});

test('honest perfect-aim minigun fire for 10 s, with a 1.5 s stall delivered at once, all lands', () => {
  const { ns, clock, local } = victimSide();
  const step = WEAPONS.minigun.interval * 1000, max = maxDamage('minigun', false);
  let shots = 0, landed = 0;
  const stall = Math.round(NET.hitWindow / step);
  for (let t = 0; t < 10_000; t += step) {
    shots++;
    if (shots > 20 && shots <= 20 + stall) continue; // held back by the link...
    if (shots === 21 + stall) for (let k = 0; k < stall; k++) if (ns.acceptHit(hit('minigun', max), local)) landed++; // ...then all at once
    clock.t = 50_000 + t;
    if (ns.acceptHit(hit('minigun', max), local)) landed++;
  }
  assert.equal(landed, shots);
});
