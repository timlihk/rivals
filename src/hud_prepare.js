import { teamTables } from './hud_scoreboard.js';

// Resolve the same fonts, glyphs and layout rules as the first combat overlays.
// Use throwaway nodes outside the hidden HUD. Never call the live presenters
// (they also queue timers, achievements, announcements and sounds).
export function prepareHud(team) {
  if (typeof document === 'undefined' || !document.body?.appendChild) return;
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none;contain:strict;transform:translateX(-200%)';
  for (const id of ['hitmarker', 'medalBanner', 'banner', 'dmgdir', 'tmFeed', 'tmBoard']) {
    if (!team && id.startsWith('tm')) continue;
    const node = document.getElementById(id)?.cloneNode(true);
    if (!node) continue;
    node.classList.remove('hidden');
    node.classList.add('show');
    if (id === 'dmgdir') node.appendChild(document.createElement('i'));
    if (id === 'banner') node.querySelector('h2').textContent = 'ROUND WON';
    if (id === 'medalBanner') node.querySelector('.kc-text').textContent = 'FIRST BLOOD';
    if (id === 'tmFeed') {
      const line = document.createElement('div');
      line.className = 'tf-line';
      line.textContent = '◆ BOT › ● BOT';
      node.appendChild(line);
    }
    if (id === 'tmBoard') {
      const rows = [0, 1].map(team => ({ team, id: team, name: 'BOT', bot: true, k: 0, d: 0 }));
      node.querySelector('.tb-cols').replaceChildren(...teamTables(rows, { ping: true }));
    }
    box.appendChild(node);
  }
  document.body.appendChild(box);
  try { void box.offsetWidth; }
  finally { box.remove(); }
}
