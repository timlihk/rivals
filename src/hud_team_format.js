// Pure helpers of the team lobby and HUD (no DOM, no THREE), unit-tested in test/hud_format.test.mjs.
import { t, hasText } from './menu_text.js';
import { weaponShort } from './text_data.js';

const TAG_NEAR = 15;      // m: name tags at full strength up to here
const TAG_MIN_ALPHA = 0.35; // strength of a tag at the distance limit
const CLOCK_LOW = 30;     // s: the match clock turns red from here

// seconds -> 'm:ss' (rounded up, never negative)
export function fmtClock(sec) {
  const t = Number.isFinite(sec) ? Math.max(0, Math.ceil(sec)) : 0;
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}

export const clockLow = (sec) => Number.isFinite(sec) && sec > 0 && Math.ceil(sec) <= CLOCK_LOW;

const num = (v) => (Number.isFinite(v) ? v : 0);
const byScore = (a, b) => num(b.k) - num(a.k) || num(a.d) - num(b.d)
  || String(a.name ?? '').localeCompare(String(b.name ?? '')) || num(a.id) - num(b.id);

// scoreboard order: most kills, then fewest deaths, then name (a new array; the input is not touched)
export const sortRows = (rows) => (Array.isArray(rows) ? [...rows].sort(byScore) : []);

// rows -> [blue rows, red rows], each sorted
export function splitTeams(rows) {
  const sorted = sortRows(rows);
  return [sorted.filter((r) => r.team === 0), sorted.filter((r) => r.team === 1)];
}

// weapon id -> short label for the kill feed ('fall' for a fall death), always upper case like the arsenal's labels
export function weaponTag(id, weapons) {
  if (id == null || id === '') return '';
  if (id === 'fall') return t('feed.fall');
  if (id === 'gun') return t('feed.gun'); // generic fallback when a death has no weapon on record (src/death_capture.js)
  if (id === 'dronebomb') return t('feed.droneBomb'); // the spy drone's frag (src/config_dronebomb.js DRONE_BOMB_TAG)
  const w = weapons && weapons[id];
  return w ? String(weaponShort(w) || id).toUpperCase() : String(id).toUpperCase().slice(0, 12);
}

const side = (name, team, myName) => {
  const n = name == null || name === '' ? '?' : String(name);
  return { name: n, team: team === 0 || team === 1 ? team : -1, me: !!myName && n === myName };
};

// a feed event -> what one line shows. ev: { killer, killerTeam, victim, victimTeam, weapon, head, text }
export function feedModel(ev, myName, weapons) {
  if (!ev || typeof ev !== 'object') return null;
  if (ev.text != null && ev.killer == null && ev.victim == null) return { kind: 'text', text: String(ev.text) };
  return {
    kind: 'kill',
    killer: side(ev.killer, ev.killerTeam, myName),
    victim: side(ev.victim, ev.victimTeam, myName),
    tag: weaponTag(ev.weapon, weapons),
    head: !!ev.head,
  };
}

// round trip ms -> '' | 'warn' | 'bad'
export function pingLevel(ms, warn, bad) {
  if (!Number.isFinite(ms)) return '';
  return ms >= bad ? 'bad' : ms >= warn ? 'warn' : '';
}

// one lobby roster column: members of the team, then its bots, then empty places up to lobby.size
export function rosterSlots(lobby, team) {
  if (!lobby || typeof lobby !== 'object') return [];
  const members = (Array.isArray(lobby.members) ? lobby.members : []).filter((m) => m && m.team === team)
    .map((m) => ({ kind: 'member', id: m.id, m }));
  const bots = (Array.isArray(lobby.bots) ? lobby.bots : []).filter((b) => b && b.team === team)
    .map((b) => ({ kind: 'bot', id: b.id, m: b }));
  const filled = [...members, ...bots];
  const size = Number.isFinite(lobby.size) ? lobby.size : 0;
  const empty = Array.from({ length: Math.max(0, size - filled.length) }, (_, i) => ({ kind: 'empty', slot: i }));
  return [...filled, ...empty];
}

// no more humans fit in this team (bots give way to humans, so only members count)
export function teamFull(lobby, team) {
  const members = lobby && Array.isArray(lobby.members) ? lobby.members : [];
  return members.filter((m) => m && m.team === team).length >= (lobby && Number.isFinite(lobby.size) ? lobby.size : 0);
}

// team map list: narrow maps are offered only up to narrowMax players a side; the current map always stays
// listed (disabled when it is no longer allowed) so the select can show it
export function mapChoices(order, maps, size, narrow, narrowMax, current) {
  const tooNarrow = (k) => (narrow || []).includes(k) && size > narrowMax;
  return order.filter((k) => maps[k] && (!tooNarrow(k) || k === current)).map((k) => ({
    key: k,
    label: (hasText('map.' + k) ? t('map.' + k) : maps[k].name) + (maps[k].large ? ' · ' + t('lb.large') : ''),
    disabled: tooNarrow(k),
  }));
}

// end screen headline for my team (myTeam -1: a neutral view)
export function endTitle(win, myTeam) {
  if (win === 'draw') return { title: t('end.draw'), cls: 'draw' };
  if (myTeam !== 0 && myTeam !== 1) return { title: t(win === 0 ? 'end.blueWins' : 'end.redWins'), cls: 'win' };
  return win === myTeam ? { title: t('victory'), cls: 'win' } : { title: t('defeat'), cls: 'lose' };
}

// strength of a teammate's tag by distance (0 = hidden)
export function tagFade(dist, max) {
  if (!(dist <= max)) return 0;
  if (dist <= TAG_NEAR) return 1;
  return 1 - (1 - TAG_MIN_ALPHA) * (dist - TAG_NEAR) / Math.max(1, max - TAG_NEAR);
}
