// A player who joins a running match gets the host's full 'dx' set right after its 'start'. A page that had
// no arena yet (straight from the menu) has no game.destruct when that set arrives: the set must be kept and
// applied once the arena and the map exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Destructibles, earlyDx } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';

const box = (x) => ({ minX: x, minY: 0, minZ: 0, maxX: x + 1, maxY: 1, maxZ: 1 });

// a Destructibles built the way main.js builds it, minus the scene (DxVisuals needs WebGL)
function fresh(game) {
  const d = Object.create(Destructibles.prototype);
  Object.assign(d, { game, state: new DestructState([]), epoch: 0, pending: [], byCollider: new Map() });
  d.takeEarly();
  return d;
}

test('a full set that arrives before the arena exists is applied when the match starts', () => {
  const game = { net: { hostId: 'H', open: true }, state: 'live' };
  earlyDx(game, { t: 'dx', r: 2, a: [0, 1, 2, 2] }, 'H');
  const d = fresh(game);
  assert.equal(game._dxEarly, null, 'the early queue is handed over');
  // onMap (the map's objects) then reset(epoch) of the running match, as mode_tdm.js _tdmSetup does
  d.defs = [{ kind: 'crate', box: box(0) }, { kind: 'crate', box: box(3) }, { kind: 'glass', box: box(6) }];
  d.state = new DestructState(d.defs);
  const applied = [];
  d._apply = (i, l) => applied.push([i, l]);
  d.cars = { reset() {} }; d.fx = { reset() {} }; d.nav = null; d.solids = [];
  game.physics = { solids: [] };
  d.reset(2);
  assert.deepEqual(d.snapshot(), [0, 1, 2, 2]);
});

test('an early set from someone other than the host, or for no round, is not kept', () => {
  const game = { net: { hostId: 'H', open: true } };
  earlyDx(game, { t: 'dx', r: 2, a: [0, 1] }, 'X');
  earlyDx(game, { t: 'dx', a: [0, 1] }, 'H');
  const d = fresh(game);
  assert.equal(d.pending.length, 0);
});
