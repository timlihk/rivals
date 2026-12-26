// "Quit to menu" in a running solo match asks once more: the first press left at once, and a match left
// before its end gives no stars. The button itself turns into the question for QUIT_CONFIRM_SECS;
// a second press inside that time leaves. Online and team matches leave at the first press, as before (their
// room has its own way back), and so does a match that is over.
//   quitNeedsConfirm(g)            is there something to lose?
//   quitStep(armedAt, now, needs)  pure: { go, armedAt }
//   confirmQuit(g, btn)            the page: true when the press should leave now
import { t } from './menu_text.js';
import { injectCss } from './hud_dom.js';

export const QUIT_CONFIRM_SECS = 3;
const RUNNING = ['countdown', 'live', 'roundEnd'];

export function quitNeedsConfirm(g) {
  return !!g && g.mode === 'duel' && !(g.net && g.net.room) && RUNNING.includes(g.state);
}

export function quitStep(armedAt, now, needs, secs = QUIT_CONFIRM_SECS) {
  if (!needs) return { go: true, armedAt: null };
  if (armedAt != null && now >= armedAt && now - armedAt <= secs) return { go: true, armedAt: null };
  return { go: false, armedAt: now };
}

const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
let armedAt = null, timer = 0;

function paint(btn, armed) {
  if (typeof document !== 'undefined') injectCss('hud-quit-css', '#quitBtn.sure{border-color:#ffbe5a;color:#ffdca6;background:rgba(255,190,90,.14)}');
  const note = typeof document !== 'undefined' ? document.getElementById('pauseNote') : null;
  btn.textContent = t(armed ? 'quitSure' : 'quitMenu');
  btn.classList.toggle('sure', armed);
  if (armed) btn.dataset.sure = '1'; else delete btn.dataset.sure;
  if (note && (armed || note.dataset.quit)) {
    note.textContent = armed ? t('quitLoses') : '';
    note.classList.toggle('hidden', !armed);
    if (armed) note.dataset.quit = '1'; else delete note.dataset.quit;
  }
}

export function confirmQuit(g, btn) {
  const r = quitStep(armedAt, clock(), quitNeedsConfirm(g));
  armedAt = r.armedAt;
  clearTimeout(timer);
  if (btn) {
    paint(btn, !r.go);
    if (!r.go) timer = setTimeout(() => { armedAt = null; paint(btn, false); }, QUIT_CONFIRM_SECS * 1000);
  }
  return r.go;
}
