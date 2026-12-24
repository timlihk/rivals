// Co-op Survival HUD styles. It takes the place of the team score bar (#tmTop is hidden while body.coop-on).
// Nothing here captures clicks or touches.
const CSS = `
body.coop-on #tmTop { display: none !important; }
.cp-hud { position: absolute; inset: 0; pointer-events: none; z-index: 5; color: #fff; text-shadow: 0 1px 2px #000; }
.cp-hud.hidden, .cp-hud .hidden { display: none !important; }
.cp-top { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); min-width: 300px; box-sizing: border-box; padding: 6px 16px 8px;
  background: rgba(7,11,16,0.82); border: 1px solid rgba(255,255,255,0.16); border-bottom: 3px solid var(--tm-blue-deep,#3d7eff); text-align: center; white-space: nowrap; }
.cp-line { display: flex; align-items: baseline; justify-content: center; gap: 12px; }
.cp-line b { font-size: 24px; font-weight: 700; letter-spacing: 0.08em; }
.cp-line span { font-size: 16px; font-weight: 600; color: #ffd98a; }
.cp-sub { display: flex; justify-content: center; gap: 16px; margin-top: 1px; font-size: 13px; color: #d5dde6; }
.cp-boss { margin-top: 6px; height: 10px; background: rgba(255,255,255,0.16); position: relative; }
.cp-boss i { position: absolute; inset: 0 auto 0 0; background: #ff9d2e; }
/* the beacon's bar is as tall as the leader's bar with its gap (16 px; 10 px on short screens), so the strip does not grow */
.cp-bcn { margin-top: 2px; height: 14px; background: rgba(88,208,255,0.2); position: relative; overflow: hidden; }
.cp-bcn i { position: absolute; inset: 0 auto 0 0; background: #2f9fd0; } .cp-bcn.on i { background: #c98f10; }
.cp-bcn em { position: relative; display: block; font-size: 12px; line-height: 14px; font-weight: 700; font-style: normal; letter-spacing: 0.04em; padding: 0 6px; }
#banner.cp-won h2 { color: #ffd34d; } #banner.cp-won p { color: #fff; }
.cp-top.won { border-bottom-color: #ffd34d; } .cp-top.won .cp-line b { color: #ffd34d; }
.cp-down { position: absolute; left: 50%; bottom: 24%; transform: translateX(-50%); width: min(440px, 86vw); box-sizing: border-box; padding: 12px 16px;
  background: rgba(7,11,16,0.88); border: 2px solid #ffd34d; text-align: center; }
.cp-down b { display: block; font-size: 24px; letter-spacing: 0.06em; color: #ffd34d; }
.cp-down span { display: block; margin-top: 4px; font-size: 16px; line-height: 1.35; }
.cp-down.help { border-color: #7dff9a; } .cp-down.help b { color: #7dff9a; font-size: 18px; }
body.coop-on.tm-dead #ksHud { visibility: hidden; }
.cp-bar { margin-top: 8px; height: 12px; background: rgba(255,255,255,0.18); position: relative; }
.cp-bar i { position: absolute; inset: 0 auto 0 0; background: #7dff9a; }
/* the radio captions (#voCap, top 13%) start below the wave strip with its leader bar, and this line below two of them */
body.coop-on #voCap { top: max(13%, 96px); }
.cp-last { position: absolute; top: calc(max(13%, 96px) + 62px); left: 50%; transform: translateX(-50%); padding: 5px 14px; font-size: 18px; font-weight: 700;
  background: rgba(70,12,10,0.92); border: 1px solid #ff8a7a; white-space: nowrap; }
.cp-mk { position: absolute; transform: translate(-50%,-100%); display: flex; flex-direction: column; align-items: center; gap: 1px; font-size: 14px; font-weight: 700;
  white-space: nowrap; text-shadow: 0 1px 2px #000, 0 0 4px #000; }
.cp-mk i { width: 0; height: 0; border-left: 8px solid transparent; border-right: 8px solid transparent; border-top: 11px solid var(--mc,#fff); }
.cp-mk.edge { transform: translate(-50%,-50%); padding: 3px 8px; background: rgba(7,11,16,0.85); border: 1px solid var(--mc,#fff); }
.cp-mk.edge i { border-top: 0; border-bottom: 11px solid var(--mc,#fff); transform: rotate(var(--a,0rad)); }
.cp-mk small { font-size: 12px; color: #d5dde6; }
.cp-mk.k-help { --mc: #ffd34d; } .cp-mk.k-help b { color: #ffd34d; }
.cp-mk.k-foe { --mc: var(--tm-red,#ff6a5c); } .cp-mk.k-leader { --mc: #ff9d2e; } .cp-mk.k-zone { --mc: #58d0ff; } .cp-mk.k-zone b { color: #9fe4ff; }
@media (max-height: 480px) {
  .cp-top { top: 6px; min-width: 240px; padding: 3px 12px 4px; } .cp-line b { font-size: 18px; } .cp-line span { font-size: 14px; } .cp-sub { font-size: 12px; gap: 12px; }
  .cp-boss { height: 7px; margin-top: 3px; } .cp-bcn { height: 12px; margin-top: 1px; } .cp-bcn em { font-size: 10.5px; line-height: 12px; }
  body.coop-on #voCap { top: max(13%, 74px); } .cp-last { top: calc(max(13%, 74px) + 60px); font-size: 15px; }
  .cp-down { bottom: 16%; padding: 7px 12px; width: min(380px, 60vw); } .cp-down b { font-size: 18px; } .cp-down span { font-size: 14px; } .cp-bar { height: 9px; margin-top: 5px; }
}
`;

export function injectCoopCss(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || d.getElementById('coop-hud-css')) return;
  const s = d.createElement('style');
  s.id = 'coop-hud-css';
  s.textContent = CSS;
  (d.head || d.documentElement).appendChild(s);
}
