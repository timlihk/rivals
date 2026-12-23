// Unit tests for colour-blind safe team & marker colour mapping (src/access_colors.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { COLOR_PRESET_IDS, ACCESS_PALETTES } from '../src/config_access.js';
import {
  resolvePaletteId, cleanColorPreset, paletteFor, paletteCssVars, minimapPalette,
  syncTeamPalettes, applyColorPalette,
} from '../src/access_colors.js';
import { TEAMS } from '../src/soldier_config.js';

function rgbDist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

test('all four colour presets exist, register into TEAMS.palettes, and separate team 0 vs team 1', () => {
  assert.deepEqual([...COLOR_PRESET_IDS], ['standard', 'deutan', 'tritan', 'contrast']);
  syncTeamPalettes(TEAMS);
  for (const id of COLOR_PRESET_IDS) {
    const p = paletteFor(id);
    assert.equal(p.id, id);
    assert.ok(TEAMS.palettes[id], `TEAMS.palettes.${id} registered`);
    assert.deepEqual(TEAMS.palettes[id].blue, [...p.blue]);
    assert.deepEqual(TEAMS.palettes[id].red, [...p.red]);
    assert.ok(rgbDist(p.blue, p.red) > 0.75, `${id}: team 0 and team 1 must be well separated`);
  }
  // Legacy alias maps to deutan
  assert.equal(resolvePaletteId(true), 'deutan');
  assert.equal(resolvePaletteId('colorblind'), 'deutan');
  assert.equal(resolvePaletteId(false), 'standard');
  assert.equal(resolvePaletteId('toString'), 'standard');
  assert.equal(cleanColorPreset('constructor'), 'standard');
  assert.equal(cleanColorPreset('tritan'), 'tritan');
});

test('paletteCssVars emits complete team, duel, hitmarker and damage CSS variables', () => {
  const required = [
    '--tm-blue', '--tm-red', '--tm-blue-rgb', '--tm-red-rgb',
    '--tm-blue-deep', '--tm-red-deep', '--you', '--foe',
    '--hm-hit', '--hm-head', '--hm-kill', '--dmg-col',
  ];
  for (const id of COLOR_PRESET_IDS) {
    const vars = paletteCssVars(id);
    for (const k of required) {
      assert.equal(typeof vars[k], 'string', `${id} missing ${k}`);
      assert.ok(vars[k].length > 0, `${id} empty ${k}`);
    }
    assert.notEqual(vars['--tm-blue'], vars['--tm-red']);
    assert.notEqual(vars['--hm-hit'], vars['--hm-kill']);
  }
  assert.equal(ACCESS_PALETTES.contrast.highContrast, true);
  assert.equal(ACCESS_PALETTES.standard.highContrast, false);
});

test('minimapPalette resolves every preset and legacy boolean flag', () => {
  const std = minimapPalette(false);
  const deu = minimapPalette('deutan');
  const tri = minimapPalette('tritan');
  const con = minimapPalette('contrast');
  assert.equal(minimapPalette(true), deu);
  assert.notEqual(std.team1, deu.team1);
  assert.notEqual(deu.team0, tri.team0);
  assert.notEqual(tri.team1, con.team1);
  assert.notEqual(con.team0, con.team1);
});

test('applyColorPalette updates CSS vars, TEAMS.palette, body class, minimap and live soldiers', () => {
  const props = new Map();
  const classes = new Set();
  const doc = {
    documentElement: { style: { setProperty: (k, v) => props.set(k, v) } },
    body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } },
  };
  const refreshed = [];
  const bot0 = { team: 0, setTeam(t) { refreshed.push(['bot0', t]); } };
  const bot1 = { team: 1, setTeam(t) { refreshed.push(['bot1', t]); } };
  const plain = { team: -1, setTeam(t) { refreshed.push(['plain', t]); } };
  const game = {
    hudTeam: { palette: 'standard' },
    hud: { minimap: { _acc: 0 } },
    pool: { all: [bot0, bot1, plain] },
    roster: { list: [{ ent: bot0 }, { ent: bot1 }] },
  };
  const id = applyColorPalette('contrast', game, doc);
  assert.equal(id, 'contrast');
  assert.equal(TEAMS.palette, 'contrast');
  assert.equal(game.hudTeam.palette, 'contrast');
  assert.equal(classes.has('cb-contrast'), true);
  assert.equal(props.get('--hm-kill'), ACCESS_PALETTES.contrast.kill);
  assert.equal(game.hud.minimap._acc, 1);
  // Each team soldier refreshed once (no duplicates, plain -1 untouched)
  assert.deepEqual(refreshed, [['bot0', 0], ['bot1', 1]]);

  // Reset back to standard so other tests see default TEAMS.palette
  applyColorPalette('standard', game, doc);
  assert.equal(TEAMS.palette, 'standard');
  assert.equal(classes.has('cb-contrast'), false);
});
