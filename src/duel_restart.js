// Restarting an online duel when the guest asks for it. Only the host can start a match, so the guest's "Restart
// match" (pause card) and "Play again" (end card) send an 'again' request. Before this the guest saw a toast that
// was hidden under the card it had just pressed, and the host saw a toast with no way to answer in a fight.
//   guest  the pressed button reads "Waiting for the host" with a note under it until the host answers, declines
//          ({ t: 'again', a: 0 }) or ASK.wait seconds pass; a new match closes it
//   host   a small card on top of everything: "The other player asks to restart" with Restart / Keep playing,
//          and Y / N on a keyboard (the mouse is captured in a fight); no answer in ASK.wait s = keep playing
import { t } from './menu_text.js';

export const ASK = Object.freeze({ wait: 15, note: 5 }); // s the request stays open; s a closing note stays up

// ---- the request as plain state (tested in test/duel_restart.test.mjs)
export const idleAsk = () => ({ state: 'idle', at: 0 });
// next state for an event: 'ask' (guest pressed), 'declined', 'started', 'tick'
export function stepAsk(ask, ev, now) {
  const open = ask.state === 'asked' && now - ask.at < ASK.wait * 1000;
  if (ev === 'ask') return open ? ask : { state: 'asked', at: now };
  if (ev === 'started') return idleAsk();
  if (ev === 'declined') return ask.state === 'asked' ? { state: 'declined', at: now } : ask;
  if (ask.state === 'asked' && !open) return { state: 'noAnswer', at: now };
  if ((ask.state === 'declined' || ask.state === 'noAnswer') && now - ask.at >= ASK.note * 1000) return idleAsk();
  return ask;
}
export const askNote = (ask) => (ask.state === 'asked' ? 'lan.restartWaiting' : ask.state === 'declined' ? 'lan.restartDeclined' : ask.state === 'noAnswer' ? 'lan.restartNoAnswer' : '');
// the host is asked only while a duel with this guest is on or just over
export const hostCanAnswer = (g) => !!(g.mp && g.mp.role === 'host' && g.mode === 'duel' && (g._inMatch?.() || g.state === 'matchEnd'));

// ---- the page
const $ = (id) => (typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function paintGuest(g) {
  const R = g._restart, key = askNote(R.ask), waiting = R.ask.state === 'asked';
  for (const [btnId, noteId, label] of [['restartBtn', 'pauseNote', 'restartMatch'], ['againBtn', 'endNote', '']]) {
    const btn = $(btnId), note = $(noteId);
    if (note) { note.textContent = key ? t(key) : ''; note.classList.toggle('hidden', !key); }
    if (!btn) continue;
    if (waiting && !btn.dataset.ask) { btn.dataset.ask = btn.textContent; btn.textContent = t('lan.restartAsked'); btn.disabled = true; }
    else if (!waiting && btn.dataset.ask) { btn.textContent = label ? t(label) : btn.dataset.ask; delete btn.dataset.ask; btn.disabled = false; }
  }
}

function state(g) {
  if (!g._restart) g._restart = { ask: idleAsk(), timer: 0, card: null, onKey: null, hideT: 0 };
  return g._restart;
}

function tick(g) {
  const R = state(g), before = R.ask;
  R.ask = stepAsk(R.ask, 'tick', now());
  if (R.ask !== before) { paintGuest(g); if (R.ask.state === 'noAnswer') g.hud.toast(t('lan.restartNoAnswer'), 3200); }
  if (R.ask.state === 'idle') { clearInterval(R.timer); R.timer = 0; }
}

// guest: Restart match / Play again was pressed
export function askRestart(g) {
  const R = state(g), before = R.ask;
  R.ask = stepAsk(R.ask, 'ask', now());
  if (R.ask === before) return false; // already waiting for the answer
  g.net.send({ t: 'again' });
  g.hud.toast(t('toast.askedRematch'));
  paintGuest(g);
  if (!R.timer) R.timer = setInterval(() => tick(g), 500);
  return true;
}

// both: a match started or the room was left; nothing is pending any more
export function clearRestart(g) {
  const R = g._restart;
  if (!R) return;
  R.ask = stepAsk(R.ask, 'started', now());
  clearInterval(R.timer); R.timer = 0;
  paintGuest(g);
  hideCard(g);
}

function hideCard(g) {
  const R = g._restart;
  if (!R || !R.card) return;
  clearTimeout(R.hideT); R.hideT = 0;
  R.card.classList.add('hidden');
  if (R.onKey) { window.removeEventListener('keydown', R.onKey, true); R.onKey = null; }
}

function answer(g, yes) {
  const open = !!(g._restart && g._restart.card && !g._restart.card.classList.contains('hidden'));
  hideCard(g);
  if (!open) return;
  if (!yes || !hostCanAnswer(g)) { g.net.send({ t: 'again', a: 0 }); return; }
  if (g.paused) g.resume();
  g.beginDuel(); // the host's own Restart: a new 'start' for both
}

function showCard(g) {
  const R = state(g);
  if (typeof document === 'undefined' || !document.createElement) { g.hud.toast(t('lan.wantsRematch')); return; } // no page (tests)
  if (!R.card) {
    const el = document.createElement('div');
    el.id = 'restartAsk'; el.setAttribute('role', 'alertdialog');
    const text = document.createElement('div'); text.className = 'ra-text';
    const keys = document.createElement('div'); keys.className = 'ra-keys';
    const yes = document.createElement('button'); yes.className = 'cta'; yes.id = 'restartYes';
    const no = document.createElement('button'); no.className = 'ghost'; no.id = 'restartNo';
    const row = document.createElement('div'); row.className = 'ra-btns'; row.append(yes, no);
    el.append(text, row, keys);
    yes.addEventListener('click', () => answer(g, true));
    no.addEventListener('click', () => answer(g, false));
    document.body.appendChild(el);
    R.card = el;
  }
  const [text, row, keys] = R.card.children;
  text.textContent = t('lan.restartAsk');
  row.children[0].textContent = t('lan.restartYes'); row.children[1].textContent = t('lan.restartNo');
  keys.textContent = g.input.touch ? '' : t('lan.restartKeys');
  R.card.classList.remove('hidden');
  if (!R.onKey) {
    R.onKey = (e) => {
      if (e.repeat || (e.code !== 'KeyY' && e.code !== 'KeyN')) return;
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault(); e.stopPropagation();
      answer(g, e.code === 'KeyY');
    };
    window.addEventListener('keydown', R.onKey, true);
  }
  clearTimeout(R.hideT);
  R.hideT = setTimeout(() => answer(g, false), ASK.wait * 1000);
}

// an 'again' arrived: the guest's request (host), or the host's "keep playing" (guest, a: 0)
export function onRestartMsg(g, d) {
  if (!g.mp || g.mode !== 'duel') return;
  if (g.mp.role === 'host') {
    if (d.a === 0 || !hostCanAnswer(g)) return;
    g.audio?.beep?.(false);
    showCard(g);
    return;
  }
  if (d.a !== 0) return;
  const R = state(g), before = R.ask;
  R.ask = stepAsk(R.ask, 'declined', now());
  if (R.ask === before) return;
  g.hud.toast(t('lan.restartDeclined'), 3200);
  paintGuest(g);
  if (!R.timer) R.timer = setInterval(() => tick(g), 500);
}
