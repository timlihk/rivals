// The settings object the game keeps in localStorage ('rivals.settings', src/main.js): the shipped defaults
// with whatever the last session saved on top. A saved object from an older build may name a map this build
// no longer has, so its map resolves through
// mapKey before any code sees it. Anything unreadable in storage is ignored and the defaults stand.
import { mapKey } from './maps.js';
import { cleanRuleId } from './rules.js';
import { cleanDroneId } from './drone_rules.js';
import { PRIMARIES, DIFFICULTY, WEATHER } from './config.js';
import { QUALITY } from './config_render.js';
import { cleanFullscreenMode } from './fullscreen.js';
import { cleanChoice } from './weather_change_plan.js';
import { cleanAccessSettings } from './access_settings.js';
import { VIEW_FOV, migrateFov } from './view_fov.js';

const plainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

// What earlier builds started with where today's first-time default differs: a returning player whose saved object
// predates one of these keys keeps what that build gave them.
export const EARLIER_DEFAULTS = Object.freeze({ map: 'pier', difficulty: 'normal' });

export function readSettings(defaults, raw) {
  let stored = null;
  try { stored = JSON.parse(raw || '{}'); } catch (e) { stored = null; }
  const saved = plainObject(stored) ? stored : {};
  const settings = { ...defaults, ...(Object.keys(saved).length ? EARLIER_DEFAULTS : {}), ...saved };
  if (own(saved, 'fov')) settings.fov = migrateFov(saved, defaults.fov);
  settings.fovV = VIEW_FOV.version;
  settings.botArcade = settings.botArcade === true; // bots may draw the arcade guns (src/bot_special.js)
  settings.map = mapKey(settings.map);
  settings.rules = cleanRuleId(settings.rules); // the host's last rule preset (src/config_rules.js)
  settings.rulesFF = settings.rulesFF === true;
  settings.drone = cleanDroneId(settings.drone); // the host's drone rule (src/config_drone_sortie.js)
  settings.length = settings.length === 'quick' ? 'quick' : 'standard'; // match length (src/match_length.js)
  settings.together = settings.together !== false; // team lobby: Humans vs bots (src/lobby_state.js hvb)
  settings.killcam = settings.killcam !== false; // the kill replay (src/killcam_play.js), on unless switched off
  if (settings.aimMode !== undefined && settings.aimMode !== 'hold' && settings.aimMode !== 'toggle') settings.aimMode = defaults.aimMode ?? 'hold';
  if (settings.primary !== undefined && !PRIMARIES.includes(settings.primary)) settings.primary = defaults.primary ?? 'ar';
  if (settings.weather !== undefined && !WEATHER.choices.includes(settings.weather)) settings.weather = defaults.weather ?? 'clear';
  if (settings.difficulty !== undefined && !own(DIFFICULTY, settings.difficulty)) settings.difficulty = defaults.difficulty ?? 'normal';
  if (settings.mode !== undefined && settings.mode !== 'solo' && settings.mode !== 'lan' && settings.mode !== 'team' && settings.mode !== 'coop') settings.mode = defaults.mode ?? 'solo';
  if (settings.quality !== undefined && settings.quality !== 'auto' && !own(QUALITY, settings.quality)) settings.quality = defaults.quality ?? 'auto';
  settings.fullscreen = cleanFullscreenMode(settings.fullscreen);
  settings.wxChange = cleanChoice(settings.wxChange); // weather changes during a match (src/weather_change_plan.js)
  settings.wxStartClear = settings.wxStartClear === true;
  // Temporal AA on High is not in the menu (by design), so a saved value from an earlier build would leave
  // a player in a state no menu can undo: it is ignored. High runs TAA (4x multisampling cost it 60 fps on a desktop
  // GPU); only ?taa=off switches back to multisampling (taaFromParams).
  settings.taa = true;
  return cleanAccessSettings(settings, defaults);
}

// ?taa=off (or ?taa=0): High with 4x multisampling instead of temporal AA, for A/B pictures and measurement
// (src/main.js); anything else is on.
export const taaFromParams = (params) => {
  const v = params && typeof params.get === 'function' ? params.get('taa') : null;
  return !(v === 'off' || v === '0');
};
