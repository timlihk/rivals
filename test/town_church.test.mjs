// Old Town's ochre-rendered church: the high tiers get the weathered limewash finish the houses wear, the
// tablet keeps the plain plaster finish (no extra shader cost there), and its gable follows the wall material.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { townMaterials } from '../src/town_surface.js';
import { metals } from '../src/town_monuments.js';

function ochre(tier) {
  globalThis.__game = { qualityLevel: tier };
  return metals(townMaterials({})).ochre;
}

test('the ochre church render is weathered limewash on desktop tiers and plain plaster on tablet', () => {
  for (const tier of ['high', 'ultra']) assert.equal(ochre(tier).name, 'town/limewash');
  for (const tier of ['tablet', 'medium', 'low']) assert.equal(ochre(tier).name, 'town/plaster');
});
