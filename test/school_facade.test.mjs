// The relief on the tall blocks' outside walls (src/school_facade.js) is drawn only and stays where a player
// cannot meet it: thinner than a body's radius, or above the heads of anyone on the terraces.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SC_FACADE, finsOf, bandsOf } from '../src/school_facade.js';
import { schoolBlocks } from '../src/school_blocks.js';
import { SC_SHELL, SC_Y } from '../src/school_config.js';

const BODY = 0.34;   // the player's radius
test('columns and slab edges stand less than a body off the wall', () => {
  assert.ok(SC_FACADE.fin[1] < BODY && SC_FACADE.band[2] < BODY && SC_FACADE.pipe[1] + SC_FACADE.pipe[0] < BODY);
});
test('slab edges and condensers start above head height of the highest terrace beside the blocks', () => {
  for (const k of schoolBlocks().filter((b) => ['teachW', 'teachE', 'atrium'].includes(b.key))) {
    const floors = bandsOf(k.box);
    assert.ok(floors.length >= 2, k.key);
    assert.ok(floors[0] - SC_FACADE.band[0] > SC_Y.top + 2.2, k.key + ': lowest slab edge over the top terrace');
    assert.ok(floors[0] + SC_SHELL.storey - SC_FACADE.acDrop > SC_Y.top + 2.2, k.key + ': lowest condenser');
    assert.ok(floors.at(-1) < k.box[3] - 1);
  }
});
test('columns stand inside the face, corners included, about a classroom bay apart', () => {
  const f = { lo: -46, hi: -22 }, fins = finsOf(f);
  assert.ok(fins[0] - SC_FACADE.fin[0] / 2 >= f.lo && fins.at(-1) + SC_FACADE.fin[0] / 2 <= f.hi);
  for (let i = 1; i < fins.length; i++) assert.ok(Math.abs(fins[i] - fins[i - 1] - SC_FACADE.bay) < 1.5);
});
