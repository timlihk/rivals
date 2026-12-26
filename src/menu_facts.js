// Pure helpers of the start screen (no DOM): plain-language weapon facts, the weather split into the common
// row and "More weather", the summary line, the detail line of each tile and the PLAY label.
// Tests: test/menu_facts.test.mjs.
import { rangeTag, statLevel } from './thumb_math.js';
import { t, hasText } from './menu_text.js';
import { weaponDesc } from './text_data.js';
import { GRAPPLE, SHRINK } from './config_specials.js';
import { DRONE_TUNES, DRONE_DEFAULT } from './config_drone_sortie.js';

// the menu's modes played through the team lobby: a team battle and Co-op Survival
export const teamLike = (mode) => mode === 'team' || mode === 'coop';

// the six weathers on the first row (the rest sit behind "More weather")
export const COMMON_WEATHER = Object.freeze(['clear', 'rain', 'snow', 'fog', 'night', 'random']);

export function splitWeather(choices) {
  const common = COMMON_WEATHER.filter((k) => choices.includes(k));
  return { common, more: choices.filter((k) => !common.includes(k)) };
}

const RANGE_WORD = { close: 'close', mid: 'mid', long: 'long' };
const level3 = (v, words) => { const n = statLevel(v); return t(n <= 2 ? words[0] : n === 3 ? words[1] : words[2]); };

// { range, rate, handling, magazine } as short words a new player can read
export function weaponFacts(w) {
  if (!w) return null;
  const s = w.stats || {};
  // a gadget's "magazine" of 1 is bookkeeping (unlimited: its own cooldown is the limit), and one round is "1 round"
  const counted = Number.isFinite(w.mag) && w.mag > 0 && w.mag < 1000 && !w.melee && !w.unlimited;
  const mag = counted ? t(w.mag === 1 ? 'round1' : 'rounds', { n: w.mag }) : t('noMag');
  return {
    range: t(RANGE_WORD[rangeTag(w).key]),
    rate: level3(s.rate, ['slow', 'steady', 'fast']),
    handling: level3(s.mobility, ['heavy', 'normalH', 'light']),
    magazine: mag,
  };
}

// the numbers a card line may name, from the game's own tables (droneId: the saved drone rule, sortie or classic)
function cardVars(w, droneId) {
  const tune = DRONE_TUNES[Object.hasOwn(DRONE_TUNES, droneId ?? '') ? droneId : DRONE_DEFAULT];
  if (w.id === 'drone') return { mins: Math.round(tune.drone.batteryMax / 60), rounds: tune.gun.mag, n: tune.drone.perMatch };
  if (w.id === 'grapple') return { range: GRAPPLE.range };
  if (w.id === 'shrink') return { range: SHRINK.range, hold: SHRINK.exposeTime, secs: SHRINK.duration };
  return { n: w.mag };
}

/** What the weapon does, for the menu's card: three lines for a gadget, else one (src/menu_weapon_text.js). */
export function weaponCard(w, droneId) {
  if (!w) return [];
  const v = cardVars(w, droneId), key = 'wc.' + w.id;
  if (hasText(key + '.1')) return [1, 2, 3].filter((i) => hasText(key + '.' + i)).map((i) => t(key + '.' + i, v));
  const one = hasText(key) ? t(key, v) : weaponDesc(w);
  return one ? [one] : [];
}

/** The start screen's Weapon tile: range and fire rate for a gun, what it is for a gadget. */
export function weaponTileDetail(w) {
  if (!w) return '';
  if (hasText('wct.' + w.id)) return t('wct.' + w.id);
  const f = weaponFacts(w);
  return t('weaponDetail', { range: f.range, rate: f.rate.toLowerCase() });
}

export const rulesWord = (id) => t(id === 'realistic' ? 'realistic' : 'standard');

export const modeKey = (mode) => (teamLike(mode) || mode === 'lan' ? mode : 'solo');

export function modeTile(s, rulesId) {
  const mode = modeKey(s.mode), rules = rulesWord(rulesId);
  if (mode === 'team') return { value: t('modeTeam'), detail: t('teamDetail', { rules }) };
  if (mode === 'coop') return { value: t('modeCoop'), detail: t('coopDetail', { rules }) };
  if (mode === 'lan') return { value: t('modeLan'), detail: t('lanDetail', { rules }) };
  return { value: t('modeSolo'), detail: t('vsBotDetail', { skill: t(Object.hasOwn(DIFF_KEYS, s.difficulty ?? '') ? s.difficulty : 'normal'), rules }) };
}
const DIFF_KEYS = { trainee: 1, easy: 1, normal: 1, hard: 1 };

// bestWave: the best Co-op Survival wave on this device (0: none yet)
export function summaryLine(s, mapName, wins, bestWave = 0) {
  const mode = modeKey(s.mode);
  if (mode === 'team') return t('summaryTeam');
  if (mode === 'coop') return bestWave > 0 ? t('summaryCoop', { wave: bestWave }) : t('summaryCoopNew');
  return t(mode === 'lan' ? 'summaryLan' : 'summarySolo', { map: titleCase(mapName), wins });
}

// "HARBOUR PIER" -> "Harbour Pier" (names are stored upper case for the in-match HUD)
export function titleCase(name) {
  return String(name || '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

// net: { room, host, peer }; returns { text, disabled }
export function playLabel(mode, net) {
  const m = modeKey(mode);
  if (m === 'solo') return { text: t('playBot'), disabled: false };
  if (m === 'team') return { text: t('playTeam'), disabled: false };
  if (m === 'coop') return { text: t('playCoop'), disabled: false };
  if (!net.room) return { text: t('playNoRoom'), disabled: true };
  if (!net.host) return { text: t('playWaitHost'), disabled: true };
  if (!net.peer) return { text: t('playWaitFriend'), disabled: true };
  return { text: t('playStart'), disabled: false };
}
