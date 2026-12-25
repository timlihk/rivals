// Iron Bridge signs and lane arrows (src/bridge_signs.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { BRIDGE_SIGNS, portalSigns, laneArrows } from '../src/bridge_signs.js';
import { BRIDGE_GEO } from '../src/config_bridge_geo.js';
import { nodeTop } from '../src/bridge_truss.js';

const builder = () => { const parts = []; return { parts, add: (mat, g) => { g.computeBoundingBox(); parts.push(g); }, collider: () => { throw new Error('no colliders'); } }; };

test('without a canvas (node, a page that cannot draw one) the signs are simply left out', () => {
  const b = builder();
  assert.equal(portalSigns(b, -19.4, 6, -1), false);
  assert.equal(b.parts.length, 0);
});

test('the signs hang clear of a lorry and of a player on the footbridge', () => {
  const T = BRIDGE_GEO.ties, foot = nodeTop(3) - T.size / 2 - T.portalDepth;
  const low = foot - BRIDGE_SIGNS.drop + 0.1 - BRIDGE_SIGNS.roundel / 2;
  assert.ok(low > 4.4, 'lowest sign edge at ' + low.toFixed(2) + ' m: above the 4.4 m it posts');
});

test('an arrow in every lane, flat on the deck, pointing with its lane', () => {
  const b = builder();
  laneArrows(b, {});
  assert.equal(b.parts.length, BRIDGE_SIGNS.arrowX.length * BRIDGE_SIGNS.lanes.length);
  for (const g of b.parts) {
    const box = g.boundingBox;
    assert.ok(box.max.y < 0.01 && box.min.y > 0, 'paint thickness only');
    assert.ok(Math.abs(box.min.x) < 32 && Math.abs(box.max.x) < 32 && Math.abs(box.max.z) < 10.8, 'on the carriageway');
    const p = g.attributes.position, tipX = p.getX(6), tailX = p.getX(0), z = p.getZ(6);
    assert.equal(Math.sign(tipX - tailX), z > 0 ? 1 : -1);
  }
});
