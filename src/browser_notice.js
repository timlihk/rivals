// A small dismissible notice on the start screen for Safari users: the game is tested in Chrome only.
// Detection is a pure function of the user-agent string (unit-tested in test/browser_notice.test.mjs).
// Chrome-on-iOS (CriOS), Edge-on-iOS (EdgiOS) and Firefox-on-iOS (FxiOS) wrap WebKit too, but they are not
// Safari, so they must not be flagged.

// Any of these marks a non-Safari browser (Chromium, Gecko, or a third-party WebKit wrapper). Their UA strings
// all still carry AppleWebKit + "Safari/" for compatibility, so they are excluded before that test.
import { tx, tAttr } from './menu_text.js';

const NOT_SAFARI = /CriOS|FxiOS|EdgiOS|Edg\/|OPR\/|Chrome|Chromium|Firefox/;

export function isSafari(ua) {
  const s = String(ua ?? '');
  return /AppleWebKit/.test(s) && /Safari\//.test(s) && !NOT_SAFARI.test(s);
}

const STORE_KEY = 'rivals.safariNotice';

// Add the notice to the start menu (#menu) when this is Safari and the player has not dismissed it. Never
// blocks play: it is informational and its dismiss button hides it (and remembers the dismissal).
export function mountSafariNotice() {
  if (!isSafari(typeof navigator !== 'undefined' ? navigator.userAgent : '')) return;
  try { if (localStorage.getItem(STORE_KEY) === '1') return; } catch { /* private mode */ }
  const menu = document.getElementById('menu');
  if (!menu) return;
  const note = document.createElement('div');
  note.id = 'safariNote';
  note.setAttribute('role', 'note');
  const text = document.createElement('span');
  tx(text, 'notice.chrome');
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'sn-x';
  x.textContent = '×';
  tAttr(x, 'aria', 'dismiss');
  x.addEventListener('click', () => {
    note.remove();
    try { localStorage.setItem(STORE_KEY, '1'); } catch { /* private mode */ }
  });
  note.append(text, x);
  menu.appendChild(note);
}
