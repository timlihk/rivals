// Capture the Flag with the accessibility palettes: the flag cloth,
// its carried glow, the base rim and column, and the dropped flag's column and ring all take the chosen
// palette's team colours, at the start of a match and in place when the palette changes during one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COLOR_PRESET_IDS, ACCESS_PALETTES } from '../src/config_access.js';
import { syncTeamPalettes } from '../src/access_colors.js';
import { TEAMS } from '../src/soldier_config.js';
import { teamColour, buildFlag, buildBase, buildMarks, recolour } from '../src/ctf_flag_mesh.js';

syncTeamPalettes(TEAMS);
const rgb = (c) => [c.r, c.g, c.b].map((v) => +v.toFixed(4));
const near = (c, want) => assert.deepEqual(rgb(c), want.map((v) => +v.toFixed(4)));
const teamMats = (flag, base, marks) => [flag.mat, flag.floor.material, base.userData.rim.material, base.userData.beam.material,
  marks.drop.material, marks.ring.material, marks.carry.material];

test('every palette gives each team its own flag colour, the palette\'s team colour', () => {
  for (const id of COLOR_PRESET_IDS) {
    const p = ACCESS_PALETTES[id];
    assert.deepEqual([...teamColour(0, id)], [...p.blue], id + ' blue');
    assert.deepEqual([...teamColour(1, id)], [...p.red], id + ' red');
  }
  assert.deepEqual([...teamColour(1, 'nonsense')], [...ACCESS_PALETTES.standard.red], 'an unknown palette falls back to standard');
});

test('built props carry the palette colour; a palette change recolours the same materials in place', () => {
  for (const team of [0, 1]) {
    const c0 = teamColour(team, 'standard');
    const flag = buildFlag(team, c0), base = buildBase(c0), marks = buildMarks(c0);
    const mats = teamMats(flag, base, marks);
    for (const m of mats) near(m.color, c0);
    for (const id of COLOR_PRESET_IDS) {
      const c = teamColour(team, id);
      recolour(flag, base, marks, c);
      const after = teamMats(flag, base, marks);
      after.forEach((m, i) => assert.equal(m, mats[i], 'the same material object (no new shader program)'));
      for (const m of after) near(m.color, c);
      near(flag.mat.emissive, c);
      near(flag.floor.userData.colour, c);
    }
  }
});
