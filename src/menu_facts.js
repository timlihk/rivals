// Pure helpers of the start screen (no DOM): plain-language weapon facts, the weather split into the common
// row and "More weather", the summary line, the detail line of each tile and the PLAY label.
// Tests: test/menu_facts.test.mjs.
import { rangeTag, statLevel } from './thumb_math.js';
import { t } from './menu_text.js';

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
  const mag = Number.isFinite(w.mag) && w.mag > 0 && w.mag < 1000 && !w.melee ? t('rounds', { n: w.mag }) : t('noMag');
  return {
    range: t(RANGE_WORD[rangeTag(w).key]),
    rate: level3(s.rate, ['slow', 'steady', 'fast']),
    handling: level3(s.mobility, ['heavy', 'normalH', 'light']),
    magazine: mag,
  };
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
const DIFF_KEYS = { easy: 1, normal: 1, hard: 1 };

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
