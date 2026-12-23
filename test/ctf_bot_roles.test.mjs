// Capture the Flag bot roles (src/ctf_bot_roles.js): who attacks, defends, escorts, chases and returns.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assignRoles, defenders, situation, ROLE } from '../src/ctf_bot_roles.js';
import { FLAG } from '../src/ctf_rules.js';
import { CTF } from '../src/config_ctf.js';

const bases = [[-40, 0, 0], [40, 0, 0]];
const home = (b) => ({ s: FLAG.home, x: b[0], y: b[1], z: b[2], by: 0 });
const bot = (id, x, z = 0, cur = null) => ({ id, x, z, alive: true, cur });
const roles = (m) => [...m.values()].map((r) => r.role);
const count = (m, role) => roles(m).filter((r) => r === role).length;

test('defenders: a share of the team, at least one from three up, never more than the bots', () => {
  assert.equal(defenders(1, 1), 0, 'a lone bot attacks');
  assert.equal(defenders(2, 2), Math.min(2, Math.round(2 * CTF.defendShare)));
  assert.equal(defenders(3, 3), Math.max(1, Math.round(3 * CTF.defendShare)));
  assert.equal(defenders(4, 1), 1);
  assert.equal(defenders(8, 0), 0);
});

test('both flags home: defenders near home, the rest attack the enemy base', () => {
  const bots = [bot(1, -38), bot(2, -10), bot(3, 0), bot(4, 10)];
  const m = assignRoles({ team: 0, bots, flags: [home(bases[0]), home(bases[1])], bases, now: 0, size: 4 });
  assert.equal(m.size, 4);
  assert.equal(count(m, ROLE.defend), defenders(4, 4));
  assert.equal(m.get(1).role, ROLE.defend, 'the bot nearest home defends');
  for (const r of m.values()) if (r.role === ROLE.attack) assert.deepEqual([r.x, r.z], [40, 0]);
});

test('our carrier goes home, escorts stay with it', () => {
  const bots = [bot(1, 30), bot(2, 25), bot(3, -30), bot(4, 0)];
  const foe = { s: FLAG.carried, x: 30, y: 0, z: 0, by: 1 };
  const m = assignRoles({ team: 0, bots, flags: [home(bases[0]), foe], bases, carrier: { id: 1, x: 30, y: 0, z: 0 }, now: 0, size: 4 });
  assert.equal(m.get(1).role, ROLE.home);
  assert.deepEqual([m.get(1).x, m.get(1).z], [-40, 0]);
  assert.equal(m.get(2).role, ROLE.escort, 'the nearest bot escorts');
});

test('our flag dropped: the nearest returners go to it; carried: chasers follow the known position', () => {
  const bots = [bot(1, -20), bot(2, -15), bot(3, 30), bot(4, 35)];
  const dropped = { s: FLAG.dropped, x: -18, y: 0, z: 5, by: 0 };
  const m = assignRoles({ team: 0, bots, flags: [dropped, home(bases[1])], bases, now: 0, size: 4 });
  assert.equal(count(m, ROLE.ret), Math.min(CTF.returners, 4));
  assert.equal(m.get(1).role, ROLE.ret); assert.equal(m.get(2).role, ROLE.ret);
  const carried = { s: FLAG.carried, x: 10, y: 0, z: 0, by: 99 };
  const c = assignRoles({ team: 0, bots, flags: [carried, home(bases[1])], bases, now: 0, size: 4 });
  assert.equal(count(c, ROLE.chase), Math.min(CTF.chasers, 4));
  for (const r of c.values()) if (r.role === ROLE.chase) assert.deepEqual([r.x, r.z], [10, 0]);
});

test('the enemy flag dropped: the nearest free bot picks it up', () => {
  const bots = [bot(1, 0), bot(2, 20), bot(3, -30)];
  const foe = { s: FLAG.dropped, x: 22, y: 0, z: 0, by: 0 };
  const m = assignRoles({ team: 0, bots, flags: [home(bases[0]), foe], bases, now: 0, size: 3 });
  assert.equal(m.get(2).role, ROLE.pick);
});

test('roles hold while the situation is the same and young, and change with the situation', () => {
  const flags = [home(bases[0]), home(bases[1])];
  const key = situation(flags, null);
  // bot 2 sits at home but attacked last time: it keeps attacking inside rethink
  const bots = [bot(1, -10, 0, { role: ROLE.defend, at: 0, key }), bot(2, -39, 0, { role: ROLE.attack, at: 0, key }), bot(3, 0)];
  const m = assignRoles({ team: 0, bots, flags, bases, now: CTF.rethink / 2, size: 3 });
  assert.equal(m.get(1).role, ROLE.defend); assert.equal(m.get(1).at, 0, 'kept, with its start time');
  assert.equal(m.get(2).role, ROLE.attack);
  const dropped = [{ s: FLAG.dropped, x: -39, y: 0, z: 0, by: 0 }, home(bases[1])];
  const n = assignRoles({ team: 0, bots, flags: dropped, bases, now: CTF.rethink / 2, size: 3 });
  assert.equal(n.get(2).role, ROLE.ret, 'a new situation re-decides at once');
});

test('dead bots and bad input get no role', () => {
  const bots = [bot(1, 0), { ...bot(2, 5), alive: false }];
  const m = assignRoles({ team: 0, bots, flags: [home(bases[0]), home(bases[1])], bases, now: 0, size: 2 });
  assert.ok(m.has(1) && !m.has(2));
  assert.equal(assignRoles({ team: 3, bots, flags: [], bases }).size, 0);
  assert.equal(assignRoles().size, 0);
});
