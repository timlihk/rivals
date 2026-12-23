import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHT_CLASSES } from '../src/ballistics_flight.js';
import { resolveImpact, COVER_MATERIALS } from '../src/penetration.js';

const impact = { calibre: 'pistol', material: 'glass', thickness: 0.1,
  incidence: 0, energyFraction: 0.8, seed: 4 };

test('each game class loses energy monotonically through every cover tag', () => {
  for (const calibre of Object.keys(FLIGHT_CLASSES)) {
    for (const material of Object.keys(COVER_MATERIALS)) {
      for (const incidence of [0, Math.PI / 4, Math.PI / 2]) {
        let last = impact.energyFraction;
        for (const thickness of [0, 0.02, 0.25, 1, 4, 100]) {
          const hit = resolveImpact({ ...impact, calibre, material, thickness, incidence }, {});
          assert.ok(hit.exitEnergyFraction <= last);
          assert.equal(hit.penetrates, hit.exitEnergyFraction > 0);
          assert.equal(hit.exitSpeedFraction, Math.sqrt(hit.exitEnergyFraction));
          assert.equal(hit.damageMultiplier, hit.exitEnergyFraction);
          for (const key of ['exitEnergyFraction', 'exitSpeedFraction', 'damageMultiplier',
            'deflectionRad', 'deflectionTurn']) assert.ok(hit[key] >= 0 && hit[key] <= 1, key);
          if (thickness === 0) assert.equal(hit.exitEnergyFraction, impact.energyFraction);
          if (!hit.penetrates || thickness === 0) assert.equal(hit.deflectionRad, 0);
          last = hit.exitEnergyFraction;
        }
        assert.equal(last, 0);
      }
    }
  }
});

test('identical impacts replay exactly, seed only changes direction', () => {
  const out = {};
  assert.equal(resolveImpact(impact, out), out);
  assert.deepEqual(resolveImpact(impact, {}), out);
  const other = resolveImpact({ ...impact, seed: impact.seed + 1 }, {});
  assert.ok(out.deflectionRad > 0 && out.deflectionRad < 0.1);
  assert.notEqual(other.deflectionTurn, out.deflectionTurn);
  assert.equal(other.exitEnergyFraction, out.exitEnergyFraction);
  assert.ok(resolveImpact({ ...impact, incidence: Math.PI / 2 }, {}).exitEnergyFraction < out.exitEnergyFraction);
});

test('speed and energy inputs use the same class reference, with a full-energy ceiling', () => {
  const { energyFraction, ...base } = impact;
  const speed = FLIGHT_CLASSES.pistol.muzzleVel;
  assert.deepEqual(resolveImpact({ ...base, speed: speed / 2 }, {}),
    resolveImpact({ ...base, energyFraction: 0.25 }, {}));
  assert.deepEqual(resolveImpact({ ...base, speed: 2 * speed }, {}),
    resolveImpact({ ...base, energyFraction: 1 }, {}));
  assert.equal(resolveImpact({ ...base, energyFraction: 0 }, {}).penetrates, false);
});

test('invalid tags, conflicting inputs and invalid numbers are rejected', () => {
  for (const fields of [{ material: 'unknown' }, { calibre: 'toString' }, { speed: 1 },
    { energyFraction: undefined }, { energyFraction: 1.1 }, { incidence: Math.PI },
    { seed: 0.5 }, { seed: 2 ** 32 }]) {
    assert.throws(() => resolveImpact({ ...impact, ...fields }, {}), RangeError);
  }
  for (const bad of [NaN, Infinity, -Infinity, -1]) {
    for (const key of ['thickness', 'incidence', 'energyFraction', 'seed']) {
      assert.throws(() => resolveImpact({ ...impact, [key]: bad }, {}), RangeError);
    }
    assert.throws(() => resolveImpact({ ...impact, energyFraction: undefined, speed: bad }, {}), RangeError);
  }
});
