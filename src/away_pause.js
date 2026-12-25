// The pause card in an online match. Nothing pauses online: the card is only a menu, and the match runs on under
// it. Leaving the tab or the window takes the mouse capture away, which opens the card (main.js _onLock); the
// player who came back then sat behind "Paused" while the opponent played on. So:
//   - the card says that an online match keeps running;
//   - a card that opened because the player went away closes by itself when they are back (desktop: the
//     click-to-capture hint shows, because a browser gives the mouse back only on a click). A card the player
//     opened on purpose (Esc, the pause button) stays until Resume, as before.
// Solo play is untouched: there the game really is paused.
import { t } from './menu_text.js';

export const AWAY = Object.freeze({ link: 900 }); // ms between losing the mouse and losing the window that count as one event

export const newAway = () => ({ pausedAt: -1e9, byAway: false });

// the card opened at `now`; away: the page was already hidden or unfocused
export const onPauseOpen = (a, now, away) => ({ pausedAt: now, byAway: !!away });
// the page was left at `now`: a card that opened a moment before was opened by leaving
export const onLeave = (a, now, paused) => (paused && !a.byAway && now - a.pausedAt <= AWAY.link ? { ...a, byAway: true } : a);
// back on the page: does the card close?
export const closesOnReturn = (a, { online, paused, inMatch }) => !!(online && paused && inMatch && a.byAway);

const doc = () => (typeof document !== 'undefined' ? document : null);
const isAway = (d) => !!d && (d.hidden || (typeof d.hasFocus === 'function' && !d.hasFocus()));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function notePause(g) {
  const d = doc(), note = d && d.getElementById ? d.getElementById('pauseOnline') : null;
  if (note) { note.textContent = g.mp ? t('lan.stillRunning') : ''; note.classList.toggle('hidden', !g.mp); }
  g._away = onPauseOpen(g._away || newAway(), now(), isAway(d));
}

export function installAwayResume(g, win = typeof window !== 'undefined' ? window : null, d = doc()) {
  if (!win || !d) return;
  g._away = g._away || newAway();
  const leave = () => { g._away = onLeave(g._away || newAway(), now(), g.paused); };
  const back = () => {
    if (isAway(d)) return;
    if (!closesOnReturn(g._away || newAway(), { online: !!g.mp, paused: g.paused, inMatch: g._inMatch() })) return;
    g._away = newAway();
    g.resume(); // asks for the mouse; refused without a click, and then the hint shows (src/lock_hint.js)
    g.hud?.toast?.(t('lan.backInMatch'), 2600);
  };
  win.addEventListener('blur', leave);
  win.addEventListener('focus', back);
  d.addEventListener('visibilitychange', () => (d.hidden ? leave() : back()));
}
