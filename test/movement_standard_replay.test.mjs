// Controller replay regression tests pinning the legacy movement profile (what Standard played until 2026-12-13;
// selected here through the test hook) at 30 / 60 / 120 Hz
// for keyboard, mouse, and touch (acceleration OFF) across all review section 4.3 scenarios.
// Verifies all 8 trace channels: inputs, body, stance/traversal, stamina/landing, eye/aim/fov,
// real muzzleWorld + grapple origin, fillState / fillBotStates + cleanMsg, and AI hearing events.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { runControllerScenario, buildStandardScenarios, firstTraceDiff } from './helpers/movement_replay.mjs';
import { useLegacyStandardProfile } from './helpers/standard_profile.mjs';

// Pins the legacy movement profile (Standard played it until 2026-12-13); Realistic is unaffected.
useLegacyStandardProfile();

const fixtureUrl = new URL('./fixtures/movement_standard_baseline.json.gz', import.meta.url);
const baseline = JSON.parse(zlib.gunzipSync(fs.readFileSync(fixtureUrl)));

const major = (v) => String(v).split('.')[0];
const EXACT = major(baseline.node) === major(process.versions.node);

test('movement baseline records the Node version and covers 30/60/120 Hz', () => {
  assert.match(String(baseline.node), /^\d+\.\d+\.\d+$/);
  assert.deepEqual(baseline.rates, [30, 60, 120]);
});

for (const hz of [30, 60, 120]) {
  const scenarios = buildStandardScenarios(hz);
  for (const [name, cfg] of Object.entries(scenarios)) {
    test(`legacy movement profile controller replay ${name} @ ${hz} Hz matches baseline ${baseline.commit} (${EXACT ? 'bit-exact' : '1e-9 rel'})`, () => {
      const expected = baseline.scenarios[String(hz)][name];
      assert.ok(expected, `missing baseline for ${name} @ ${hz} Hz`);
      const actual = runControllerScenario({ scenario: name, ...cfg });
      const diff = firstTraceDiff(expected.trace, actual, { exact: EXACT, rel: 1e-9 });
      assert.equal(diff, null, `first diff in ${name} @ ${hz} Hz: ${JSON.stringify(diff)}`);
      for (let i = 0; i < actual.length; i++) {
        assert.equal(actual[i].net.valid, true, `frame ${i} failed cleanMsg validation`);
      }
    });
  }
}
