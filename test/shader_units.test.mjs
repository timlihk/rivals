// Texture units per fragment program on Central (hkcentral). WebGL guarantees 16 (MAX_TEXTURE_IMAGE_UNITS on
// Chrome / Metal); a program over that fails to link and the surface does not draw (the ultra road, beds, kerbs
// and lit paving did until the dead aoVol volume went, the packed ORM set shared one sampler and the ultra
// programs dropped the shadow-map march they never run, src/materials.js, src/pier_air.js). Each world material
// of the real map, GI-hooked as the game hooks it, is compiled to its fragment source the way three.js r170
// would (material defines, the tier's directional shadow maps, chunks resolved) and the samplers its code
// uses are counted, an array by its length. One unit is kept spare.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hookTree, GI_FLAGS } from '../src/gi_shader.js';
import { MAX_UNITS, SPARE, TIERS, mapGroup, programs } from './helpers/shader_units.mjs';

// Central (the most samplers of the procedural maps) and Old Town (its plates also sample their scanned surfaces,
// src/town_real_glsl.js: up to four more maps on the timber and limewash programs).
const CHECK = { hkcentral: 'Central road', town: 'town/limewash' };
for (const [map, probe] of Object.entries(CHECK)) {
  const group = mapGroup(map);
  for (const [tierName, tier] of Object.entries(TIERS)) {
    test(`${map} ${tierName}: every world material's fragment program fits the texture units, one spare`, () => {
      GI_FLAGS.ultra = tier.ultra;
      try {
        hookTree(group);
        const list = programs(group, tier).sort((a, b) => b.units - a.units);
        const road = list.find((p) => p.name === probe);
        assert.ok(road && road.units >= 10, `the counter sees ${probe}'s samplers: ${road && road.units}`);
        if (tier.ultra) assert.ok(road.used.some((u) => u.name === 'uxSS'), 'the ultra programs carry the ultra code');
        if (map === 'town') assert.ok(['pktplaster_c', 'pktbrick_c'].every((n) => road.used.some((u) => u.name === n)), 'the scans are counted');
        const report = (p) => `${p.name} ${p.units}: ${p.used.map((u) => u.name + (u.units > 1 ? '[' + u.units + ']' : '')).join(', ')}`;
        const over = list.filter((p) => p.units > MAX_UNITS);
        assert.deepEqual(over.map(report), [], `over MAX_TEXTURE_IMAGE_UNITS (${MAX_UNITS})`);
        const tight = list.filter((p) => p.units > MAX_UNITS - SPARE);
        assert.deepEqual(tight.map(report), [], 'no unit spare');
      } finally { GI_FLAGS.ultra = false; }
    });
  }
}
