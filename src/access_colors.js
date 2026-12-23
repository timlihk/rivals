// Pure colour-blind palette mapping + live DOM / 3D soldier / minimap colour synchroniser.
// Single source of truth: populates TEAMS.palettes so soldier bands, outlines, Hold markers,
// minimap, name tags, kill feed, scoreboard, hit markers and damage arcs all follow one preset.
import { ACCESS_PALETTES, COLOR_PRESET_IDS } from './config_access.js';
import { TEAMS } from './soldier_config.js';

const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

// Map legacy boolean / 'colorblind' strings and validate unknown / prototype keys.
export function resolvePaletteId(value) {
  if (value === true || value === 'colorblind') return 'deutan';
  if (value === false || value == null) return 'standard';
  return own(ACCESS_PALETTES, value) ? value : 'standard';
}

export function cleanColorPreset(value, fallback = 'standard') {
  if (value === 'colorblind') return 'deutan';
  if (own(ACCESS_PALETTES, value)) return value;
  return own(ACCESS_PALETTES, fallback) ? fallback : 'standard';
}

export function paletteFor(preset) {
  return ACCESS_PALETTES[resolvePaletteId(preset)];
}

export function rgbTriple(rgb, lift = 0) {
  const k = Math.max(0, Math.min(1, lift));
  return rgb.map((c) => Math.round(255 * Math.min(1, Math.max(0, c + (1 - c) * k)))).join(',');
}

export function rgbCss(rgb, lift = 0) {
  return 'rgb(' + rgbTriple(rgb, lift) + ')';
}

// Compute every CSS custom property driven by a colour preset (pure object, testable in Node).
export function paletteCssVars(preset) {
  const p = paletteFor(preset);
  const lift = p.textLift;
  return {
    '--tm-blue': rgbCss(p.blue, lift),
    '--tm-red': rgbCss(p.red, lift),
    '--tm-blue-rgb': rgbTriple(p.blue, lift),
    '--tm-red-rgb': rgbTriple(p.red, lift),
    '--tm-blue-deep': rgbCss(p.blue, 0),
    '--tm-red-deep': rgbCss(p.red, 0),
    '--you': p.you,
    '--foe': p.foe,
    '--hm-hit': p.hit,
    '--hm-head': p.head,
    '--hm-kill': p.kill,
    '--dmg-col': p.dmg,
  };
}

// Pre-computed minimap colours per palette (zero steady-state allocations at 10 Hz).
const MINIMAP_PALETTES = Object.freeze(Object.fromEntries(
  COLOR_PRESET_IDS.map((id) => {
    const p = ACCESS_PALETTES[id];
    const team0 = id === 'standard' ? '#56b4ff' : rgbCss(p.blue, 0.22);
    const team1 = id === 'standard' ? '#ff7d57' : rgbCss(p.red, 0.14);
    const enemy = id === 'standard' ? '#ff3b30' : rgbCss(p.red, 0.04);
    return [id, Object.freeze({ team0, team1, enemy, enemyRing: p.enemyRing })];
  })
));

export function minimapPalette(presetOrFlag) {
  return MINIMAP_PALETTES[resolvePaletteId(presetOrFlag)];
}

// Register all colour-blind presets on TEAMS.palettes so soldier_team.js and hold_markers.js read them directly.
export function syncTeamPalettes(teams = TEAMS) {
  if (!teams || !teams.palettes) return;
  for (const id of COLOR_PRESET_IDS) {
    const p = ACCESS_PALETTES[id];
    teams.palettes[id] = { blue: [...p.blue], red: [...p.red] };
  }
  teams.palettes.colorblind = { blue: [...ACCESS_PALETTES.deutan.blue], red: [...ACCESS_PALETTES.deutan.red] };
}

syncTeamPalettes(TEAMS);

export function applyPaletteVars(preset, doc = typeof document !== 'undefined' ? document : null) {
  const id = resolvePaletteId(preset);
  if (!doc || !doc.documentElement) return id;
  const vars = paletteCssVars(id);
  const st = doc.documentElement.style;
  for (const [k, v] of Object.entries(vars)) st.setProperty(k, v);
  if (doc.body) {
    doc.body.classList.toggle('cb-alt', id !== 'standard');
    doc.body.classList.toggle('cb-contrast', !!paletteFor(id).highContrast);
  }
  return id;
}

// Live-apply palette across DOM CSS vars, TEAMS.palette, active/pooled 3D soldiers, HUD and minimap.
export function applyColorPalette(preset, game, doc = typeof document !== 'undefined' ? document : null) {
  syncTeamPalettes(TEAMS);
  const id = applyPaletteVars(preset, doc);
  TEAMS.palette = id;
  if (game?.hudTeam) game.hudTeam.palette = id;
  // Refresh 3D soldier team bands and >18 m distance rim/livery on every active/pooled bot.
  const seen = new Set();
  const refresh = (ent) => {
    if (!ent || seen.has(ent) || typeof ent.setTeam !== 'function') return;
    seen.add(ent);
    if (ent.team === 0 || ent.team === 1) ent.setTeam(ent.team);
  };
  if (game?.pool?.all) for (const b of game.pool.all) refresh(b);
  if (game?.roster?.list) for (const c of game.roster.list) refresh(c.ent);
  if (game?.hud?.minimap) game.hud.minimap._acc = 1; // force immediate redraw on next frame
  return id;
}
