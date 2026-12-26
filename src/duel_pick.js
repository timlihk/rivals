// A duel's weapon change between rounds. A duel has no respawn screen, so until this card the weapon chosen on
// the start screen stayed for the whole match. From the end of a round until the next one goes live the team
// modes' card (src/hud_respawn.js, plain: no countdown, no Deploy) shows the next weapon and CHANGE WEAPON.
//   - the player who died has nothing to steer: on desktop the mouse is theirs to click with; the winner keeps
//     the view and gets the mouse when the picker opens (the B key)
//   - a pick is the weapon of the coming round: taken at once, in hand from the round's first frame
//   - against the bot the countdown waits while the picker is open, DUEL_PICK.hold s at most; online the round
//     starts on the host's clock, picker open or not
// game.duelPick: null | { died, waited }
import { t } from './menu_text.js';

export const DUEL_PICK = Object.freeze({ hold: 20 });

/** The end of a round that is not the last: show the card. died: the local player lost the round on the ground. */
export function duelPickShow(g, died) {
  if (!g.hudTeam || g.mode !== 'duel') return;
  g.duelPick = { died: !!died, waited: 0 };
}

/** The player's pick: saved as the menu's weapon and put in the first slot; in hand at once during the countdown. */
export function duelPickTake(g, id) {
  if (!g.duelPick || g.state === 'live') return;
  g.setSetting('primary', id);
  g.arsenal.setLoadout(id);
  if (g.state === 'countdown') g.arsenal.reset();
}

const view = (g) => g.hudTeam && g.hudTeam.respawnView;
// as the arsenal will give it: a saved special the match has switched off is the carbine
const next = (g) => (typeof g.arsenal.loadoutOf === 'function' ? g.arsenal.loadoutOf(g.settings.primary) : g.settings.primary);

/** Each frame of 'roundEnd' and 'countdown': the card and the pointer. True while the solo countdown must wait. */
export function duelPickFrame(g, dt) {
  const D = g.duelPick, v = view(g);
  if (!D || !v) return false;
  const open = !!v._open;
  pointer(g, D.died || open);
  g.hudTeam.respawn({
    show: true, plain: true, title: g.roundNote || t('rs.nextRound'), primary: next(g), thumbs: g.weaponThumbs, // roundNote: how the round went (mode_duel.js endRound); the banner is hidden behind this card
    onPick: (id) => duelPickTake(g, id),
  });
  if (g.mp || !open || g.paused || D.waited >= DUEL_PICK.hold) return false;
  g.duelPick = { ...D, waited: D.waited + dt };
  return true;
}

// desktop: the mouse free for the card, or back with the view
function pointer(g, free) {
  const inp = g.input;
  if (!inp || inp.touch || g.noLock || g.paused) return;
  if (free && inp.locked) inp.unlock(true);
  else if (!free && !inp.locked && inp.quietUnlock) inp.lock();
}

/** The round is live, the match is over or left: the card goes; relock: take the pointer back for play. */
export function duelPickEnd(g, relock) {
  if (!g.duelPick) return;
  g.duelPick = null;
  g.hudTeam?.respawn({ show: false });
  const inp = g.input;
  if (relock && inp && !inp.touch && !g.noLock && !g.paused && !inp.locked && inp.quietUnlock) inp.lock();
}
