// Building damage online (src/damage.js through src/destruct.js and the 'dx' message): the client that owns
// a burst makes its marks and sends them; every other client draws the same set in the same order; the host
// hands a late joiner the whole set; a new round clears it everywhere; malformed lists are dropped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';
import { cleanMsg } from '../src/net_validate.js';
import { DAMAGE, MARK_FIELDS } from '../src/config_damage.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, bulletPass: false, surface: 'concrete', ...o });
const world = () => [box(-20, -1, -20, 20, 0, 20), box(-0.3, 0, -5, 0.3, 6, 5, { impactFinish: 'plaster' }), box(-5, 0, 6, 5, 6, 6.4, { impactFinish: 'brick' })];

// one page: a Destructibles as main.js builds it, minus the scene; its net delivers through `bus`
function page(id, bus, clock) {
  const game = {
    state: 'live', mp: true, myId: id, physics: new Physics(world()),
    roster: { isMine: (o) => o === id },
    net: { open: true, hostId: 'H', me: id, serverNow: () => clock.t, send: (m, to) => bus.push({ from: id, to, m: JSON.parse(JSON.stringify(m)) }) },
  };
  const d = Object.create(Destructibles.prototype);
  Object.assign(d, { game, state: new DestructState([]), epoch: 0, pending: [], byCollider: new Map(), defs: [], solids: game.physics.solids.slice() });
  d.cars = { reset() {} }; d.fx = { reset() {} }; d.nav = null; d.heavy = null; d.shade = null;
  d.initDamage();
  d.marks.onMap();
  game.destruct = d;
  return d;
}
// deliver every queued message through the validator, as net_game.js does
function deliver(bus, pages) {
  while (bus.length) {
    const { from, to, m } = bus.shift();
    const clean = cleanMsg({ ...m, ts: m.ts ?? 1 });
    for (const [id, p] of Object.entries(pages)) if (id !== from && (!to || to === id) && clean) p.onNet(clean, from);
  }
}
const marks = (p) => JSON.stringify(p.marks.store.list);

test('a host rocket and a client grenade reach every page; a late joiner gets the same set; a reset clears it', () => {
  const bus = [], clock = { t: 1.7e12 };
  const P = { H: page('H', bus, clock), A: page('A', bus, clock) };
  P.H.surface({ x: 0.33, y: 1.2, z: 0 }, { weapon: 'bazooka', owner: 'H', radius: 4.5 });
  P.H.marks.update(1); // the batched send
  clock.t += 1500;
  P.A.surface({ x: 0, y: 1.4, z: 5.95 }, { weapon: 'grenade', owner: 'A', frag: true, radius: 7.5 });
  P.A.marks.update(1);
  deliver(bus, P);
  assert.ok(P.H.marks.store.list.length >= 3, `marks on the host: ${P.H.marks.store.list.length}`);
  assert.equal(marks(P.A), marks(P.H), 'both pages have the same marks in the same order');
  // a burst somebody else owns is not marked twice: the owner's message is the only source
  P.A.surface({ x: 0.33, y: 1.2, z: 0 }, { weapon: 'bazooka', owner: 'H', radius: 4.5 });
  P.A.marks.update(1);
  assert.equal(bus.length, 0, 'no message for a burst this page does not own');
  // late joiner: the host answers with its whole set
  P.J = page('J', bus, clock);
  P.H.sendSet('J');
  deliver(bus, P);
  assert.equal(marks(P.J), marks(P.H), 'the late joiner draws the same set');
  // a new round: every page clears
  for (const p of Object.values(P)) p.reset(1);
  for (const p of Object.values(P)) assert.equal(p.marks.store.list.length, 0);
});

test('marks from an earlier round are dropped; marks for a later round wait for it', () => {
  const bus = [], clock = { t: 5e11 };
  const P = { H: page('H', bus, clock), A: page('A', bus, clock) };
  P.H.surface({ x: 0.33, y: 1.2, z: 0 }, { weapon: 'bazooka', owner: 'H' });
  P.H.marks.update(1);
  const [msg] = bus.splice(0);
  P.A.onNet(cleanMsg({ ...msg.m, r: 0, ts: 1 }), 'H');
  assert.ok(P.A.marks.store.list.length > 0);
  P.A.reset(2);
  P.A.onNet(cleanMsg({ ...msg.m, r: 1, ts: 1 }), 'H');
  assert.equal(P.A.marks.store.list.length, 0, 'round 1 is over on this page');
  P.A.onNet(cleanMsg({ ...msg.m, r: 3, ts: 1 }), 'H');
  assert.equal(P.A.marks.store.list.length, 0, 'round 3 has not started here');
  P.A.reset(3);
  assert.ok(P.A.marks.store.list.length > 0, 'applied when round 3 starts');
});

test('the validator takes a mark list within the limit and drops a malformed one', () => {
  const ok = new Array(MARK_FIELDS).fill(0);
  assert.ok(cleanMsg({ t: 'dx', r: 0, m: ok, ts: 1 }).m);
  assert.equal(cleanMsg({ t: 'dx', r: 0, m: [1.5], ts: 1 }), null);
  assert.equal(cleanMsg({ t: 'dx', r: 0, m: new Array((DAMAGE.marks.cap + 1) * MARK_FIELDS).fill(0), ts: 1 }), null);
  // a list that passes the shape check but not the record check changes nothing
  const bus = [], P = { A: page('A', bus, { t: 1 }) };
  P.A.onNet({ t: 'dx', r: 0, m: [...ok.slice(0, 3), 9, ...ok.slice(4)] }, 'H');
  assert.equal(P.A.marks.store.list.length, 0);
});

test('sustained fire by the shooter grows one chip, sent once per level', () => {
  const bus = [], clock = { t: 9e11 };
  const P = { H: page('H', bus, clock), A: page('A', bus, clock) };
  const wall = P.H.game.physics.solids[1];
  for (let i = 0; i < 30; i++) {
    P.H.marks.bullet(wall, { x: 0.3, y: 1.5, z: 0.2 }, { x: -1, y: 0, z: 0 }, 30);
    P.H.marks.update(0.1);
  }
  deliver(bus, P);
  assert.equal(P.A.marks.store.list.length, 1, 'one chip on the other page');
  assert.equal(P.A.marks.store.list[0].r, DAMAGE.chips.radius[DAMAGE.chips.radius.length - 1], 'at its largest size');
  assert.equal(marks(P.A), marks(P.H));
});
