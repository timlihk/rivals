// The end card comes up while a player is still firing. On a desktop the browser frees the mouse and puts the
// pointer back where it was captured, which from the second match on is exactly where Play again was pressed;
// on a tablet the card's buttons can lie under the FIRE thumb. A click that was meant as a shot must not start
// a rematch or leave the room, so the card's buttons take no pointer for a moment after it appears
// (MATCHEND.clickGuardMs) and fade in over that time (.end-hold in src/index.html). The keyboard is covered
// separately: Play again takes the focus only after MATCHEND.focusDelayMs (src/matchend_part.js).
import { MATCHEND } from './config_matchend.js';

const timers = new WeakMap();

/** Call just before an end card is shown. wasHidden: it is hidden until now (a refresh of a card that is
 *  already up must not lock its buttons again). Returns true when the hold was started. */
export function holdEndButtons(el, wasHidden, { ms = MATCHEND.clickGuardMs, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  if (!el || !el.classList || !wasHidden) return false;
  clearTimer(timers.get(el));
  el.classList.add('end-hold');
  timers.set(el, setTimer(() => { el.classList.remove('end-hold'); timers.delete(el); }, ms));
  return true;
}

/** The pause card comes up with the keyboard focus still on the button pressed the last time it was open
 *  (Restart match, say): Space or Enter, both keys of play, would press it again. Take the focus off any
 *  control inside the card; Tab still reaches every button. Returns true when a control lost the focus. */
export function dropFocusIn(card, doc = globalThis.document) {
  const a = doc && doc.activeElement;
  if (!card || !a || a === doc.body || typeof a.blur !== 'function' || !card.contains(a)) return false;
  a.blur();
  return true;
}
