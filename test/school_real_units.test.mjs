// Texture units per fragment program on Hillside School (school), with the scanned surfaces bound
// (src/school_real_config.js): every world material, GI-hooked as the game hooks it, on the ultra and high
// tiers, fits MAX_TEXTURE_IMAGE_UNITS with one unit spare (counter: test/helpers/shader_units.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { hookTree, GI_FLAGS } from '../src/gi_shader.js';
import { MAX_UNITS, SPARE, TIERS, mapGroup, programs } from './helpers/shader_units.mjs';

const group = mapGroup('school');
for (const [tierName, tier] of Object.entries(TIERS)) {
  test(`school ${tierName}: every world material's fragment program fits the texture units, one spare`, () => {
    GI_FLAGS.ultra = tier.ultra;
    try {
      hookTree(group);
      const list = programs(group, tier).sort((a, b) => b.units - a.units);
      const report = (p) => `${p.name} ${p.units}: ${p.used.map((u) => u.name + (u.units > 1 ? '[' + u.units + ']' : '')).join(', ')}`;
      if (process.env.SC_UNITS_REPORT) for (const p of list.slice(0, 30)) process.stdout.write('# ' + tierName + ' ' + report(p) + '\n');
      assert.ok(list.length > 10, 'the counter sees the School programs');
      assert.deepEqual(list.filter((p) => p.units > MAX_UNITS).map(report), [], `over MAX_TEXTURE_IMAGE_UNITS (${MAX_UNITS})`);
      assert.deepEqual(list.filter((p) => p.units > MAX_UNITS - SPARE).map(report), [], 'no unit spare');
    } finally { GI_FLAGS.ultra = false; }
  });
}
