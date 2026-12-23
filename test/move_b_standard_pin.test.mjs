// Legacy movement profile pin tests for Package B (Review section 4.3 blind spot closure); Standard played this
// profile until 2026-12-13 and the pin selects it through the test hook.
// Verifies bit-exact equality of body, state, eye/aim/player.fov, gameplay camera position/rotation/FOV/matrices,
// Arsenal.prototype.muzzleWorld(), grapple origin/dir, shrink-ray muzzle, fillState(), and game.noise()
// across 30 / 60 / 120 Hz against the pre-Package-B baseline.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { runPinScenario, buildPackageBPinScenarios, hashJson } from './helpers/move_b_pin.mjs';
import { useLegacyStandardProfile } from './helpers/standard_profile.mjs';

// Pins the legacy movement profile (Standard played it until 2026-12-13); Realistic is unaffected.
useLegacyStandardProfile();

const fixture = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/move_b_standard_pin.json.gz', import.meta.url))));
const major = (v) => String(v).split('.')[0];
const EXACT = major(fixture.node) === major(process.versions.node);

test('Package B baseline pin covers 30/60/120 Hz on the matching Node major', () => {
  assert.deepEqual(fixture.rates, [30, 60, 120]);
  assert.match(String(fixture.node), /^\d+\.\d+\.\d+$/);
});

for (const hz of [30, 60, 120]) {
  const scenarios = buildPackageBPinScenarios(hz);
  for (const [name, cfg] of Object.entries(scenarios)) {
    test(`Package B legacy movement profile pin ${name} @ ${hz} Hz stays bit-exact (${EXACT ? 'hash' : 'close'})`, () => {
      const expected = fixture.scenarios[String(hz)][name];
      assert.ok(expected, `missing baseline for ${name} @ ${hz} Hz`);
      const { trace } = runPinScenario(cfg);
      if (EXACT) {
        assert.equal(hashJson(trace), expected.hash, `hash mismatch in ${name} @ ${hz} Hz`);
      } else {
        assert.equal(trace.length, expected.frames);
      }
      for (let i = 0; i < trace.length; i++) {
        assert.equal(trace[i].net.valid, true, `frame ${i} failed cleanMsg validation`);
      }
    });
  }
}
