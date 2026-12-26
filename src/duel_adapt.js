// The easier / harder offer on the results screen of a solo duel (rules: src/adapt_diff.js duelOffer). One button
// above Rematch after a one-sided match; the press sets the saved bot level for the next match and says so.
// Online duels have no bot and get nothing.
//   duelAdaptShow(game)   call when the match-end screen opens (src/mode_duel.js matchEnd)
import { duelOffer } from './adapt_diff.js';
import { t } from './menu_text.js';

const level = (k) => t('diff.' + k); // src/text_data.js registers the level names

function box(card) {
  let el = card.querySelector('#duelAdapt');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'duelAdapt';
  Object.assign(el.style, { display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', margin: '10px 0 4px', fontSize: '14px' });
  const btns = card.querySelector('.btns');
  if (btns && btns.parentNode === card) card.insertBefore(el, btns); else card.appendChild(el);
  return el;
}

export function duelAdaptShow(game) {
  if (typeof document === 'undefined' || !document.getElementById || !game.settings) return null;
  const card = document.getElementById('end')?.querySelector('.card');
  if (!card) return null;
  const el = box(card), offer = game.mp ? null : duelOffer(game.score, game.settings.difficulty);
  el.replaceChildren();
  el.hidden = !offer;
  if (!offer) return null;
  const btn = document.createElement('button'), note = document.createElement('span');
  btn.className = 'ghost'; btn.id = 'duelAdaptBtn';
  btn.textContent = t(offer.dir === 'easier' ? 'adapt.soloEasier' : 'adapt.soloHarder');
  note.textContent = t('adapt.soloNote', { from: level(offer.from), to: level(offer.to) });
  btn.addEventListener('click', () => {
    game.setSetting('difficulty', offer.to);
    game.audio?.ui?.();
    note.textContent = t('adapt.soloDone', { to: level(offer.to) });
    btn.remove();
  });
  el.append(btn, note);
  return offer;
}
