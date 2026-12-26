// Blast debris takes the colour of what was hit and is never pure white or a box (src/fx_look.js debrisTint,
// src/fx_blast.js, src/fx_heavy.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEBRIS_LOOK, debrisTint, FRAG_BLAST, ROCKET_BLAST } from '../src/fx_look.js';
import { IMPACT } from '../src/config_gunfeel.js';

test('debris colour: between the chip and dust colour of the material, never near white, never black', () => {
  for (const [mat, r] of Object.entries(IMPACT)) {
    if (!r.chips || !r.dust) continue;
    const chip = r.chips[4], dust = r.dust[5];
    for (const a of [0, 0.5, 1]) for (const b of [0, 0.5, 1]) {
      const c = debrisTint(chip, dust, a, b);
      assert.ok(Math.max(...c) <= DEBRIS_LOOK.max + 1e-9, `${mat}: ${c}`);
      assert.ok(Math.min(...c) >= DEBRIS_LOOK.min - 1e-9, `${mat}: ${c}`);
    }
    // the darkest roll is the chip colour dimmed; the hue follows the material (brick stays redder than concrete)
    const d = debrisTint(chip, dust, 0, 0);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(d[i] - Math.max(DEBRIS_LOOK.min, chip[i] * DEBRIS_LOOK.shade[0])) < 1e-9);
  }
  const brick = debrisTint(IMPACT.brick.chips[4], IMPACT.brick.dust[5], 0.5, 0.5), conc = debrisTint(IMPACT.concrete.chips[4], IMPACT.concrete.dust[5], 0.5, 0.5);
  assert.ok(brick[0] / brick[2] > conc[0] / conc[2] + 0.2);
  // white plaster dust does not make a white chip
  assert.ok(Math.max(...debrisTint([0.95, 0.95, 0.95], [1, 1, 1], 1, 1)) <= DEBRIS_LOOK.max + 1e-9);
});

test('debris size: a piece is a chip, not a slab', () => {
  assert.ok(FRAG_BLAST.chipSizeHigh[0] + FRAG_BLAST.chipSizeHigh[1] <= 0.11);
  assert.ok(ROCKET_BLAST.debrisSize[0] + ROCKET_BLAST.debrisSize[1] <= 0.13);
  assert.ok(DEBRIS_LOOK.flat[0] > 0.2 && DEBRIS_LOOK.flat[0] + DEBRIS_LOOK.flat[1] <= 0.9);
});
