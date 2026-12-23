// Kill-medal banner. One line under the crosshair. Same typeface as the HUD (inherited from #hud).

const CSS = `
#medalBanner.kc-medal {
  position: absolute; z-index: 4; display: flex; align-items: center; gap: 8px;
  height: 36px; padding: 0 10px 0 8px; pointer-events: none;
  background: rgba(7, 11, 16, 0.96); border: 1px solid rgba(255, 255, 255, 0.34);
  border-left: 3px solid #ffd34d;
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(0, 0, 0, 0.55);
  font: inherit; font-weight: 700; font-size: 13px; letter-spacing: 0.16em;
  color: #ffffff; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9); text-transform: uppercase;
}
#medalBanner.kc-medal.hidden { display: none !important; }
#medalBanner .kc-glyph { width: 22px; height: 22px; flex: 0 0 22px; color: #ffd34d; }
#medalBanner .kc-glyph svg { display: block; width: 22px; height: 22px; }
#medalBanner.kc-in { animation: kc-medal-in 0.18s ease-out; }
@keyframes kc-medal-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (max-height: 420px) {
  #medalBanner.kc-medal { height: 30px; font-size: 12px; letter-spacing: 0.12em; gap: 6px; }
  #medalBanner .kc-glyph, #medalBanner .kc-glyph svg { width: 18px; height: 18px; flex-basis: 18px; }
}
`;

export function injectMedalCss(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || d.getElementById('kc-medal-css')) return;
  const s = d.createElement('style');
  s.id = 'kc-medal-css';
  s.textContent = CSS;
  (d.head || d.documentElement).appendChild(s);
}
