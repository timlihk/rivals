// The crouched stance (src/soldier_math.js) and the close-range team marks
// (src/soldier_team_shader.js). The drone's airframe: test/drone_look.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crouchStance } from '../src/soldier_math.js';
import { LEGS, TEAMS } from '../src/soldier_config.js';
import { teamShader } from '../src/soldier_team_shader.js';

test('crouched stance widens and staggers the feet, and nothing standing', () => {
  const S = LEGS.crouchStance;
  const t = crouchStance({ x: 0, y: 0, z: 0 }, 1, true, 0, 1, S);
  assert.ok(Math.abs(t.x - S.width) < 1e-12 && Math.abs(t.z + S.lead) < 1e-12);
  const r = crouchStance({ x: 0, y: 0, z: 0 }, -1, false, 0, 1, S);
  assert.ok(Math.abs(r.x + S.width) < 1e-12 && Math.abs(r.z + S.trail) < 1e-12);
  assert.deepEqual(crouchStance({ x: 0.1, y: 0.2, z: 0.3 }, 1, true, 0.7, 0, S), { x: 0.1, y: 0.2, z: 0.3 });
  const turned = crouchStance({ x: 0, y: 0, z: 0 }, 1, true, Math.PI / 2, 1, S);
  assert.ok(Math.abs(turned.x + S.lead) < 1e-12 && Math.abs(turned.z + S.width) < 1e-12);
});

test('close-range team marks hand over to the distance look on the range ramp', () => {
  const body = ['common', 'begin_vertex', 'project_vertex', 'color_fragment', 'opaque_fragment', 'dithering_fragment', 'fog_fragment'].map((c) => `#include <${c}>`).join('\n');
  const s = { uniforms: {}, vertexShader: body, fragmentShader: body };
  teamShader(s);
  const f = s.fragmentShader;
  assert.ok(f.includes(`float nearK = smoothstep(0., ${TEAMS.near.nearK}, rangeFade);`));
  assert.ok(/vTeam\.rgb\*mark\*\.12\*nearK/.test(f), 'no glow on the marks up close');
  assert.ok(Number(TEAMS.near.nearK) > 0 && Number(TEAMS.near.nearK) < 1);
});
