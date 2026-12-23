// A shot at another player's drone (src/hits.js -> src/specials_play.js hurtDrone -> 'hit' with dk: 1)
// must name the weapon that fired it. It used to be tagged 'drone', whose own damage cap is 46, so every
// harder weapon was silently refused by the pilot and the drone survived a sniper round. These tests run
// every weapon of the game through the same cleaner and the same victim-side cap the pilot applies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../src/config.js';
import { DRONE } from '../src/config_specials.js';
import { cleanMsg, maxDamage } from '../src/net_validate.js';
import { NetSync } from '../src/net_sync.js';
import { Roster } from '../src/combatants.js';
import { NET } from '../src/config_net.js';
import { Specials } from '../src/specials_play.js';
import { CombatPart } from '../src/hits.js';

const WEAPON_IDS = Object.keys(WEAPONS);
const LEGIT = (w) => Math.round((WEAPONS[w].dmg || 0) * 10) / 10; // one body hit, rounded like _send does

// a team room with a remote shooter (2) and a pilot (1) whose drone is being shot
function pilotRoom() {
  const R = new Roster();
  R.reset(1);
  const droneOwner = { life: 4, alive: true, hp: 100, protectedUntil: 0, remote: false };
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, name: 'PILOT', ent: droneOwner });
  R.add({ id: 2, team: 1, kind: 'remote', owner: 2, name: 'SHOOTER', ent: { life: 4, alive: true, hp: 100, protectedUntil: 0, remote: true } });
  const game = {
    droneId: 'classic',
    state: 'live', mode: 'tdm', round: 2, time: 100, roster: R,
    net: { ping: 40, peer: true, clock: { offset: 0, n: 5 }, measure() {}, send() {} },
    hud: { setNet() {} },
  };
  const ns = new NetSync(game);
  game.netSync = ns;
  return { game, R, ns, pilot: R.get(1) };
}

const droneHit = (w, dmg) => ({ t: 'hit', v: 1, s: 2, l: 4, dmg, w, dk: 1, x: 0, z: 0, ts: 1 });

test('every weapon that can hit a drone gets a real hit accepted by the pilot', () => {
  const { ns, pilot } = pilotRoom();
  for (const w of WEAPON_IDS.filter((id) => LEGIT(id) > 0)) {
    const dmg = LEGIT(w);
    ns._hitBudgets = null; // a fresh rate budget per weapon: this checks the per-hit cap (test/netsec_hit_rate.test.mjs)
    const clean = cleanMsg(droneHit(w, dmg));
    assert.ok(clean, w + ': the cleaner accepts a drone hit tagged with the weapon');
    assert.equal(clean.dk, 1);
    assert.equal(clean.w, w);
    assert.ok(ns.acceptHit(clean, pilot), w + ': the pilot accepts ' + dmg + ' from ' + w);
  }
  // the cap still refuses an impossible amount from every weapon
  for (const w of WEAPON_IDS) {
    const over = Math.max(1, maxDamage(w)) + 1;
    assert.equal(ns.acceptHit(cleanMsg(droneHit(w, over)), pilot), false, w + ': ' + over + ' is refused');
  }
});

test('the old drone tag capped every drone hit at the drone dive damage', () => {
  assert.equal(Number(maxDamage('drone').toFixed(2)), 46);
  const { ns, pilot } = pilotRoom();
  const hard = WEAPON_IDS.filter((w) => LEGIT(w) > maxDamage('drone'));
  assert.ok(hard.length >= 10, 'weapons refused by the drone tag: ' + hard.join(', '));
  for (const w of hard) {
    // documenting the bug: sent with the 'drone' tag, the real damage of these weapons is refused
    assert.equal(ns.acceptHit(cleanMsg(droneHit('drone', LEGIT(w))), pilot), false, w);
  }
});

test('hurtDrone sends the weapon that fired, not the drone', () => {
  const R = new Roster();
  R.reset(1);
  const shooter = { body: { x: 1, y: 2, z: 3 } };
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, name: 'ME', ent: { ...shooter, life: 1, alive: true } });
  R.add({ id: 2, team: 1, kind: 'remote', owner: 2, name: 'PILOT', ent: { life: 3, alive: true, remote: true } });
  const sent = [];
  const game = {
    roster: R, myId: 1, mode: 'duel', round: 2, time: 1, player: { body: { x: 0, y: 0, z: 0 } },
    net: { send: (m) => sent.push(m) }, netSync: { renderTs: () => 40 },
  };
  const sp = new Specials(game);
  sp.hurtDrone(2, 90, 'm82');
  assert.equal(sent.length, 1);
  const m = sent[0];
  assert.equal(m.t, 'hit');
  assert.equal(m.dk, 1);
  assert.equal(m.w, 'm82', 'the weapon id, not drone');
  assert.equal(m.dmg, 90);
  assert.ok(cleanMsg({ ...m, ts: 1 }), 'the message is a legal hit (Net.send stamps ts)');
  assert.ok(maxDamage(m.w) >= m.dmg);
});

test('hit() forwards the weapon id into the drone path', () => {
  const seen = [];
  const stub = {
    roster: { get: (id) => (id === 7 ? { id: 7, ent: { alive: true } } : null) },
    specials: { dealtMul: () => 1, hurtDrone: (id, dmg, w) => seen.push([id, dmg, w]) },
    time: 1,
  };
  CombatPart.prototype.hit.call(stub, 7, 90, 'drone', null, 'm82', 3, { drone: true });
  assert.deepEqual(seen, [[7, 90, 'm82']]);
});
