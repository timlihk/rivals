// Regression guard for placed prop overlaps (> 5 cm), floating bases (> 5 cm), sunk bases (> 10 cm)
// and out-of-bounds props across every map. All allow-lists are now empty (propfix2 cleared every
// collider-bearing placement issue on the audited maps). Any new issue fails this test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditMap, issueKey } from '../tools/prop-overlap-audit.mjs';

const COLLIDER_ALLOWLIST = {
  pier: {},
  bridge: {},
  port: {},
  town: {},
  hkcentral: {},
  namwai: {},
  oceanpark: {},
  school: {},
  peak: {},
};

const auditCache = new Map();
const getAudit = async (mapKey) => {
  if (!auditCache.has(mapKey)) auditCache.set(mapKey, await auditMap(mapKey));
  return auditCache.get(mapKey);
};

for (const [mapKey, allowed] of Object.entries(COLLIDER_ALLOWLIST)) {
  test(`${mapKey}: no new prop overlaps (>5cm), floats (>5cm), sinks (>10cm), or OOB`, async () => {
    const r = await getAudit(mapKey);
    const unexpected = [];
    for (const o of r.overlaps) {
      const k = issueKey('overlap', o);
      if (!allowed[k]) unexpected.push(`${k} (pen=${o.pen}m, noCol=${o.fixableNoCollider})`);
      else assert.equal(o.fixableNoCollider, false, `${mapKey}: allow-listed entry ${k} has no collider and should be fixed`);
    }
    for (const f of r.floats) {
      const k = issueKey('float', f);
      if (!allowed[k]) unexpected.push(`${k} (gap=+${f.gap}m)`);
    }
    for (const s of r.sinks) {
      const k = issueKey('sink', s);
      if (!allowed[k]) unexpected.push(`${k} (sink=-${s.depth}m)`);
    }
    for (const x of r.oob) {
      const k = issueKey('oob', x);
      if (!allowed[k]) unexpected.push(k);
    }
    assert.deepEqual(unexpected, [], `${mapKey}: unexpected prop placement issues:\n  ${unexpected.join('\n  ')}`);
  });
}

test('oceanpark: audit tool runs cleanly without throwing', async () => {
  const r = await getAudit('oceanpark');
  assert.ok(r.counts.objects > 0, 'oceanpark produced placed objects');
});
