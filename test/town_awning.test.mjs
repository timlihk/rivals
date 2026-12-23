// Old Town's market awnings: the canvas and its valance stay above head height, have finite vertices, and the
// desktop subdivision costs more than the tablet one (the tablet never gets heavier than the desktop stall).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { WorldBuilder } from '../src/geo.js';
import { townMaterials } from '../src/town_surface.js';
import { tintFamilies } from '../src/town_tint.js';
import { marketStall } from '../src/town_market.js';

function stall(tier) {
  globalThis.__game = { qualityLevel: tier };
  const b = tintFamilies(new WorldBuilder()), M = townMaterials({}), add = b.add;
  let tris = 0, minCloth = Infinity, maxCloth = 0, bad = 0;
  b.add = function (mat, geo) {
    if (mat && mat.name === 'town/striped linen') {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (!Number.isFinite(y)) bad++;
        minCloth = Math.min(minCloth, y); maxCloth = Math.max(maxCloth, y);
      }
      tris += (geo.index ? geo.index.count : p.count) / 3;
    }
    return add.call(this, mat, geo);
  };
  marketStall(b, M, 0, 10.5, 2);
  return { tris, minCloth, maxCloth, bad };
}

test('the awning canvas keeps clear of heads and the tablet uses no more cloth triangles', () => {
  const hi = stall('high'), tab = stall('tablet');
  assert.equal(hi.bad, 0);
  assert.equal(tab.bad, 0);
  assert.ok(hi.minCloth > 2.15, `valance bottom ${hi.minCloth}`);
  assert.ok(hi.maxCloth < 3.0 && hi.maxCloth > 2.7, `ridge ${hi.maxCloth}`);
  assert.ok(tab.tris <= hi.tris, `tablet ${tab.tris} > high ${hi.tris}`);
  assert.ok(hi.tris < 9000, `${hi.tris} cloth triangles`);
});
