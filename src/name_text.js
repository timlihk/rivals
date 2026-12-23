// How a player's name is shown. A name the player typed is shown as typed, in every language. The names the
// game makes up are shown in the page's language: the lobby's 'PLAYER 3' (src/lobby_state.js memberName) and
// the duel's 'YOU' (src/hits.js), and on a Chinese page your own untyped name reads 你.
import { t, getLang } from './menu_text.js';

const MADE_UP = /^PLAYER (\d+)$/;

/** @param {*} name the roster name  @param {boolean} me is it the local player's row */
export function shownName(name, me = false) {
  const s = name == null || name === '' ? '?' : String(name);
  const made = MADE_UP.exec(s);
  if (s === 'YOU' || (me && made && getLang() === 'zh')) return t('hudYou');
  return made ? t('hud.player', { n: made[1] }) : s;
}
