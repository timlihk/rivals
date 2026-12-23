// Compact duel / 2v2 zone stays 45–70 m; the wide duel lists stay at least 90 m (large-map rule).
import test from 'node:test';
import assert from 'node:assert/strict';
import { NW_SPAWNS, NW_DUEL_ZONE } from '../src/namwai_mapdef.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const closest = (A, B) => {
  let n = Infinity;
  for (const a of A) for (const b of B) n = Math.min(n, dist(a, b));
  return n;
};

test('namwai compact zone: closest opposing pair is 45–70 m, zone holds those points', () => {
  const near = closest(NW_SPAWNS.compactA, NW_SPAWNS.compactB);
  assert.ok(near >= 45 && near <= 70, `closest compact pair ${near.toFixed(2)} m`);
  const box = NW_DUEL_ZONE.bounds;
  for (const s of [...NW_SPAWNS.compactA, ...NW_SPAWNS.compactB]) {
    assert.ok(s[0] > box.minX && s[0] < box.maxX && s[2] > box.minZ && s[2] < box.maxZ, `compact spawn ${s} inside the zone`);
  }
  assert.equal(NW_DUEL_ZONE.spawnsA, NW_SPAWNS.compactA);
  assert.equal(NW_DUEL_ZONE.spawnsB, NW_SPAWNS.compactB);
});

test('namwai wide duel spawns stay at least 90 m apart', () => {
  for (const a of NW_SPAWNS.A) for (const b of NW_SPAWNS.B) {
    assert.ok(dist(a, b) >= 90, `${a} / ${b} = ${dist(a, b).toFixed(2)}`);
  }
});
