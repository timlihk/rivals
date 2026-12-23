// Capture the Flag HUD styles. Team colour is --tm-blue-deep / --tm-red-deep, so the colour-blind palette follows.
// Nothing here captures clicks or touches.
const CSS = `
.ctf-hud { position: absolute; inset: 0; pointer-events: none; z-index: 5; text-transform: uppercase; }
.ctf-hud.hidden { display: none !important; }
.ctf-flags { position: absolute; top: 96px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; }
.ctf-b { display: flex; align-items: center; gap: 7px; min-width: 118px; padding: 5px 9px; box-sizing: border-box;
  background: rgba(7, 11, 16, 0.9); border: 1px solid rgba(255, 255, 255, 0.18); color: #fff;
  font-size: 12px; font-weight: 700; letter-spacing: 0.1em; text-shadow: 0 1px 2px #000;
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.5); }
.ctf-b.t0 { border-left: 3px solid var(--tm-blue-deep, #3d7eff); }
.ctf-b.t1 { border-left: 3px solid var(--tm-red-deep, #ff3b30); }
.ctf-b i { position: relative; width: 16px; height: 18px; flex: none; }
.ctf-b i::before { content: ''; position: absolute; left: 1px; top: 0; width: 2px; height: 18px; background: #cfd5db; }
.ctf-b i::after { content: ''; position: absolute; left: 3px; top: 1px; width: 12px; height: 8px; background: var(--fc); }
.ctf-b.t0 { --fc: var(--tm-blue-deep, #3d7eff); }
.ctf-b.t1 { --fc: var(--tm-red-deep, #ff3b30); }
.ctf-b.taken { animation: ctf-pulse 0.8s ease-in-out infinite; }
.ctf-b.taken i::after { opacity: 0.35; }
.ctf-b.dropped b { color: #ffd34d; }
.ctf-wave { align-self: center; padding: 3px 7px; background: rgba(7, 11, 16, 0.8); color: #d5dde6; font-size: 10px;
  font-weight: 700; letter-spacing: 0.1em; white-space: nowrap; text-shadow: 0 1px 2px #000; }
@keyframes ctf-pulse { 50% { background: rgba(60, 14, 14, 0.92); } }
.ctf-carry { position: absolute; top: 134px; left: 50%; transform: translateX(-50%); display: none; text-align: center;
  padding: 4px 12px; background: rgba(7, 11, 16, 0.92); border: 1px solid #ffd34d; color: #ffd34d;
  font-size: 13px; font-weight: 700; letter-spacing: 0.14em; white-space: nowrap; text-shadow: 0 1px 2px #000; }
.ctf-carry small { display: block; color: #fff; font-size: 10px; letter-spacing: 0.08em; }
.ctf-carry.on { display: block; }
.ctf-call { position: absolute; top: 176px; left: 50%; transform: translateX(-50%); display: none; padding: 4px 10px;
  background: rgba(7, 11, 16, 0.92); border: 1px solid rgba(255, 255, 255, 0.28); color: #fff; font-size: 13px;
  font-weight: 700; letter-spacing: 0.14em; white-space: nowrap; text-shadow: 0 1px 2px #000; }
.ctf-call.on { display: block; }
.ctf-call.bad { border-color: var(--tm-red-deep, #ff3b30); }
.ctf-call.good { border-color: var(--tm-blue-deep, #3d7eff); }
.ctf-mk { position: absolute; transform: translate(-50%, -100%); display: flex; flex-direction: column; align-items: center;
  gap: 1px; color: #fff; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-shadow: 0 1px 2px #000, 0 0 4px #000; }
.ctf-mk.hidden { display: none !important; }
.ctf-mk i { width: 0; height: 0; border-left: 7px solid transparent; border-right: 7px solid transparent; border-top: 10px solid var(--mc, #fff); }
.ctf-mk.edge { transform: translate(-50%, -50%); padding: 3px 6px; background: rgba(7, 11, 16, 0.85); border: 1px solid rgba(255,255,255,0.28); }
.ctf-mk.edge i { border-top: 0; border-bottom: 10px solid var(--mc, #fff); transform: rotate(var(--a, 0rad)); }
.ctf-mk small { color: #d5dde6; font-size: 10px; }
.ctf-mk.k-attack, .ctf-mk.k-dropped { --mc: #ffd34d; }
.ctf-mk.k-carrier, .ctf-mk.k-base { --mc: #7dff9a; }
.ctf-mk.k-defend, .ctf-mk.k-return, .ctf-mk.k-ping { --mc: var(--mine, #7eb6ff); }
@media (max-height: 420px) {
  .ctf-flags { top: 72px; }
  .ctf-b { min-width: 96px; padding: 3px 6px; font-size: 11px; }
  .ctf-wave { font-size: 9px; padding: 2px 5px; }
  .ctf-carry { top: 104px; font-size: 11px; }
  .ctf-call { top: 132px; font-size: 11px; }
}
`;

export function injectCtfCss(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || d.getElementById('ctf-hud-css')) return;
  const s = d.createElement('style');
  s.id = 'ctf-hud-css';
  s.textContent = CSS;
  (d.head || d.documentElement).appendChild(s);
}
