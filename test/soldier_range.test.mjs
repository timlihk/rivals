// The soldier uniform must not switch looks with camera distance (src/soldier_team_shader.js,
// src/soldier_cloth_shader.js): the only range terms in the fragment shader are the projected-size
// legibility ramp (rangeFade, 9-44 m) and the tablet coverage mask, never a near-only branch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { teamShader } from '../src/soldier_team_shader.js';
import { easySee } from '../src/soldier_aa.js';
import { clothShader } from '../src/soldier_cloth_shader.js';

const chunks = ['common', 'begin_vertex', 'project_vertex', 'color_fragment', 'opaque_fragment',
  'dithering_fragment', 'fog_fragment', 'roughnessmap_fragment', 'normal_fragment_maps'];
function shader() {
  const body = chunks.map((c) => `#include <${c}>`).join('\n');
  return { uniforms: {}, vertexShader: body, fragmentShader: body };
}

test('soldier fragment shading uses the same terms at every range', () => {
  const s = shader();
  teamShader(s);
  clothShader(s);
  const f = s.fragmentShader;
  assert.ok(f.includes('#include <color_fragment>') && f.includes('rangeFade'), 'shader hooks applied');
  assert.ok(!/nearDetail/.test(f), 'no near-only detail switch');
  const uses = f.split('\n').filter((l) => l.includes('vFigureRange') && !/varying/.test(l));
  assert.deepEqual(uses.map((l) => /rangeFade = smoothstep\(9\., 44\., vFigureRange\)|gl_FragColor\.a -= uEasySee\*/.test(l)), uses.map(() => true));
});

test('the visibility aids hang on the one easySee uniform, so switching them compiles nothing', () => {
  const s = shader();
  teamShader(s);
  assert.equal(s.uniforms.uEasySee, easySee, 'the shared object');
  const f = s.fragmentShader, v = s.vertexShader;
  // the fill light, the edge light and the far contrast: one block that runs only with the setting on
  const block = f.slice(f.indexOf('if (uEasySee > 0.) {'), f.indexOf('vec3 clothLight'));
  for (const term of ['sky+bounce', 'dye*recognition*rangeFade', 'edge*graze*graze', 'backlight*rangeFade']) {
    assert.ok(block.includes(term), term);
    assert.equal(f.split(term).length, block.split(term).length, term + ' only inside the block');
  }
  assert.match(f, /vTeam\.rgb\*mark\*\.12\*nearK\*uEasySee/, 'team marks do not glow without it');
  assert.match(v, /gl_Position\.xy \+= uEasySee\*uFigurePixelScale\*pad/, 'the outline keeps its true size without it');
  assert.match(v, /vTeamFade=uTeamFadeGain \* uEasySee \*/, 'the flat far team colour too');
  assert.match(f, /teamOn\*mix\(worn,aided,uEasySee\)/, 'dyed team cloth stays without it');
  assert.match(f, /reflectedLight\.indirectDiffuse\*\(lift\*\(1\.-uEasySee\)\)/, 'the lift in shade scales the scene light');
});

test('the flat night light on soldiers is cut without the aids, and whole with them', async () => {
  const { weatherShader } = await import('../src/weather_surface.js');
  const s = shader();
  s.fragmentShader += '\n#include <emissivemap_fragment>';
  weatherShader(s, 'soldier-skinned', { userData: {} });
  teamShader(s);
  assert.match(s.fragmentShader, /mix\(mix\([\d.]+, [\d.]+, rangeFade\), 1\., uEasySee\) \* diffuseColor\.rgb \* wxSolAmb/);
  assert.match(s.fragmentShader, /mix\([\d.]+, 1\., uEasySee\) \* wxRimCol/);
});

// At 3 m the team marks were flat saturated paint. Inside about 12 m they are dyed
// cloth; from nearK on the distance colour (which reads at 30 and 80 m) is the one it was.
test('team marks are dyed cloth up close and the far team colour is unchanged', async () => {
  const { TEAMS } = await import('../src/soldier_config.js');
  const s = shader();
  teamShader(s);
  const f = s.fragmentShader, C = TEAMS.cloth;
  assert.ok(C.grey > 0.1 && C.grey < 0.4, 'a little grey, still the team hue');
  // brightness over the cloth's value: the mean stays where the paint was, the range is wider
  const old = (v) => 0.46 + 1.4 * v, now = (v) => Math.min(1.1, C.shade[0] + C.shade[1] * v);
  assert.ok(Math.abs(now(0.16) - old(0.16)) < 0.03, 'same brightness at a mid value');
  assert.ok(now(0.3) / now(0.05) > 1.3 * (old(0.3) / old(0.05)), 'folds and print show through');
  assert.ok(now(0.05) > 0.75 * old(0.05), 'a mark in a dark fold stays a mark (10 m, shade)');
  assert.match(f, /vec3 clothDye = mix\(dye, vec3\(dot\(dye, vec3\(\.213,\.715,\.072\)\)\), [\d.]+\)/);
  assert.match(f, /vec3 tape = clothDye\*[\d.]+\*min\(1\.1, [\d.]+\+[\d.]+\*value\);/);
  assert.ok(!/vFigureRange|fwidth/.test(f.slice(f.indexOf('vec3 clothDye'), f.indexOf('float helmetBand'))), 'no range or footprint term in the cloth');
  // the far look: the same expressions as before the change
  assert.ok(f.includes('diffuseColor.rgb = mix(diffuseColor.rgb,mix(tape,farDye,nearK),recognition);'));
  assert.match(f, /vec3 farDye = dye\*mix\([\d.]+\*\(\.7\+\.9\*value\),\.60\+1\.90\*value,uEasySee\);/);
  assert.match(f, /float nearK = smoothstep\(0\., 0\.35, rangeFade\);/);
});
