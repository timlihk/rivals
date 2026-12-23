// Styles of the in-game credits panel (src/credits_panel.js), injected once so the panel works from any
// container. Uses the page's --panel / --ink / --dim / --line / --you colours, with fallbacks.
// Touch rules: the sheet scrolls with a drag (touch-action: pan-y, momentum scrolling), keeps clear of the
// notch and home indicator through env(safe-area-inset-*), and every target is at least 44 px.
export const CREDITS_CSS = `
#creditsBtn { min-height: 44px; }
.cr-veil { position: fixed; inset: 0; z-index: 40; display: none; box-sizing: border-box;
  padding: calc(10px + env(safe-area-inset-top, 0px)) calc(10px + env(safe-area-inset-right, 0px))
           calc(10px + env(safe-area-inset-bottom, 0px)) calc(10px + env(safe-area-inset-left, 0px));
  background: rgba(3, 5, 8, 0.9); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
.cr-veil.on { display: flex; align-items: center; justify-content: center; }
.cr-card { display: flex; flex-direction: column; width: min(780px, 100%); max-height: 100%;
  background: var(--panel, #0b1015); border: 1px solid var(--line, rgba(255, 255, 255, 0.16)); }
.cr-head { display: flex; align-items: center; gap: 12px; padding: 8px 10px 8px 18px;
  border-bottom: 1px solid var(--line, rgba(255, 255, 255, 0.16)); }
.cr-head h2 { flex: 1; margin: 0; font-size: 16px; font-weight: 700; letter-spacing: 0.3em; text-transform: uppercase; }
.cr-close { min-width: 44px; min-height: 44px; padding: 0 14px; font: inherit; font-size: 12px; font-weight: 600;
  letter-spacing: 0.16em; text-transform: uppercase; color: var(--ink, #eaf2f8); cursor: pointer;
  background: rgba(255, 255, 255, 0.08); border: 1px solid var(--line, rgba(255, 255, 255, 0.16));
  -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.cr-close:active { background: rgba(255, 255, 255, 0.22); }
.cr-body { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain; touch-action: pan-y; padding: 6px 18px 26px; font-size: 13px; line-height: 1.5;
  color: var(--ink, #eaf2f8); }
.cr-intro { margin: 8px 0 0; font-size: 12px; color: var(--dim, #8fa3b3); }
.cr-sec { margin: 20px 0 2px; font-size: 10px; letter-spacing: 0.3em; text-transform: uppercase; color: var(--dim, #8fa3b3);
  border-bottom: 1px solid var(--line, rgba(255, 255, 255, 0.16)); padding-bottom: 5px; }
.cr-item { padding: 10px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.07); content-visibility: auto; contain-intrinsic-size: auto 140px; }
.cr-item b { display: block; font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
.cr-item dl { display: grid; grid-template-columns: 84px 1fr; gap: 1px 10px; margin: 5px 0 0; }
.cr-item dt { font-size: 9px; letter-spacing: 0.18em; text-transform: uppercase; color: var(--dim, #8fa3b3); padding-top: 2px; }
.cr-item dd { margin: 0; overflow-wrap: anywhere; font-size: 12px; }
.cr-item a { color: var(--you, #62d6ff); text-decoration: none; }
.cr-foot { margin: 16px 0 0; font-size: 11px; color: var(--dim, #8fa3b3); }
.cr-foot a { color: var(--ink, #eaf2f8); }
@media (max-width: 520px) {
  .cr-body { padding-left: 12px; padding-right: 12px; }
  .cr-item dl { grid-template-columns: 1fr; }
  .cr-item dt { padding-top: 6px; }
}
/* the iPad is the primary target: bigger targets and 15 px text, like the controls help (src/hud_help.js) */
body.touch #creditsBtn, body.touch .cr-close { min-height: 48px; font-size: 15px; }
body.touch .cr-body { font-size: 15px; }
body.touch .cr-item dd, body.touch .cr-item b { font-size: 15px; }
body.touch .cr-item dt { font-size: 10px; }
`;

export function injectCreditsCss(doc) {
  if (doc.getElementById && doc.getElementById('credits-css')) return;
  const style = doc.createElement('style');
  style.id = 'credits-css';
  style.textContent = CREDITS_CSS;
  (doc.head || doc.body).appendChild(style);
}
