// The team HUD's alive dots: the flags must be rebuilt in id order every frame, but with the same two
// arrays, and hudTeam.setAlive() (which builds a JSON key) must only be called when they changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TdmHudPart } from '../src/mode_tdm_hud.js';

function hud() {
  const h = Object.create(TdmHudPart.prototype);
  const list = [
    { id: 12, team: 1, ent: { alive: true } },
    { id: 4, team: 0, ent: { alive: false } },
    { id: 9, team: 0, ent: { alive: true } },
  ];
  h.roster = { list };
  const calls = [];
  h.hudTeam = { setAlive: (blue, red) => calls.push([blue.slice(), red.slice()]) };
  return { h, list, calls };
}

test('alive flags are rebuilt in id order into the same two arrays', () => {
  const { h } = hud();
  const a = h._tdmAlive();
  assert.deepEqual(a[0], [false, true]);
  assert.deepEqual(a[1], [true]);
  h.roster.list[1].ent.alive = true;
  const b = h._tdmAlive();
  assert.equal(b, a, 'the outer array is reused');
  assert.equal(b[0], a[0]);
  assert.equal(b[1], a[1]);
  assert.deepEqual(b[0], [true, true], 'team 0 in id order (4 before 9)');
  assert.deepEqual(b[1], [true]);
});

test('setAlive is called only when the flags or the roster change', () => {
  const { h, list, calls } = hud();
  assert.equal(h._tdmAliveChanged(h._tdmAlive()), true);
  assert.equal(calls.length, 0, 'the check does not call setAlive; the frame does');
  assert.equal(h._tdmAliveChanged(h._tdmAlive()), false, 'nothing changed: no call, no JSON key');
  list[2].ent.alive = false;
  assert.equal(h._tdmAliveChanged(h._tdmAlive()), true, 'a death');
  assert.equal(h._tdmAliveChanged(h._tdmAlive()), false);
  // a join replaces the roster array: the sorted copy is rebuilt and the dots are sent again even when the
  // flags happen to be identical (hudTeam.reset() has cleared its own key by then)
  h.roster.list = [...h.roster.list, { id: 20, team: 1, ent: { alive: true } }];
  const order = h._tdmAliveOrder();
  assert.deepEqual(order.map((c) => c.id), [4, 9, 12, 20]);
  assert.equal(h._tdmAliveChanged(h._tdmAlive()), true);
  // in place: same ids, same flags
  assert.equal(h._tdmAliveChanged(h._tdmAlive()), false);
  assert.deepEqual(h._tdmAlive(), [[false, false], [true, true]]);
});
