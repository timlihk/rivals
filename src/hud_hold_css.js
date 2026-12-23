// Hold HUD. Team colour is --tm-blue-deep / --tm-red-deep, so the colour-blind palette follows setPalette.
// The capture bar is a wide plate in the same family as the medal banner. Nothing here captures clicks.

const CSS = `
.hold-hud { position: absolute; inset: 0; pointer-events: none; z-index: 5; text-transform: uppercase; }
.hold-hud.hidden { display: none !important; }
.hold-badges {
  position: absolute; top: 96px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: flex-end; gap: 10px;
  padding: 6px 10px 8px; background: rgba(7, 11, 16, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.45);
}
.hb { position: relative; width: 46px; height: 46px; display: grid; place-items: center; }
.hb b { position: relative; z-index: 1; font-size: 16px; font-weight: 700; letter-spacing: 0.04em; color: #fff; text-shadow: 0 1px 2px #000; }
.hb-ring {
  position: absolute; inset: 0; border-radius: 50%;
  background: conic-gradient(var(--fill, rgba(255,255,255,0.35)) calc(var(--p, 0) * 1turn), rgba(255,255,255,0.16) 0);
  -webkit-mask: radial-gradient(circle, transparent 58%, #000 60%);
  mask: radial-gradient(circle, transparent 58%, #000 60%);
}
.hb.blue { --fill: var(--tm-blue-deep, #3d7eff); }
.hb.red { --fill: var(--tm-red-deep, #ff3b30); }
.hb.neutral { --fill: #c5ced6; }
.hb.gain-red .hb-ring { transform: scaleX(-1); }
.hb.pulse .hb-ring { animation: hold-pulse 0.7s ease-in-out infinite; }
@keyframes hold-pulse { 50% { opacity: 0.35; } }
.hold-meters {
  position: absolute; top: 154px; left: 50%; transform: translateX(-50%); display: flex; gap: 14px;
  padding: 3px 8px; background: rgba(7, 11, 16, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.18);
}
.hold-meters span { display: flex; flex-direction: column; align-items: stretch; min-width: 72px; gap: 3px;
  background-image: linear-gradient(rgba(255,255,255,0.28), rgba(255,255,255,0.28));
  background-size: 100% 3px; background-repeat: no-repeat; background-position: left bottom; }
.hold-meters b { font-size: 12px; letter-spacing: 0.08em; font-weight: 700; color: #fff; text-shadow: 0 1px 2px #000; }
.hold-meters .t0 b { text-align: right; }
.hold-meters i { display: block; height: 3px; width: 0; background: currentColor; box-shadow: 0 0 0 1px rgba(0,0,0,0.65); }
.hold-meters .t0 i { color: var(--tm-blue-deep, #3d7eff); margin-left: auto; }
.hold-meters .t1 i { color: var(--tm-red-deep, #ff3b30); }
.hold-meters.sudden b { color: #ffd34d; }
.hold-call {
  position: absolute; top: 176px; left: 50%; transform: translateX(-50%);
  display: none; padding: 4px 10px; background: rgba(7, 11, 16, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.28); color: #fff;
  font-size: 13px; font-weight: 700; letter-spacing: 0.16em; white-space: nowrap;
  text-shadow: 0 1px 2px #000; box-shadow: 0 0 0 1px rgba(0,0,0,0.5);
}
.hold-call.on { display: block; }
.hold-cap {
  position: absolute; display: flex; align-items: center; gap: 10px;
  height: 44px; padding: 0 12px; box-sizing: border-box;
  background: rgba(7, 11, 16, 0.96); border: 1px solid rgba(255, 255, 255, 0.34);
  border-left: 3px solid var(--tm-blue-deep, #3d7eff); color: #fff;
  font-weight: 700; letter-spacing: 0.14em; font-size: 14px;
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(0, 0, 0, 0.55);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
}
.hold-cap.hidden { display: none !important; }
.hold-cap em { flex: 1; height: 6px; background: rgba(255,255,255,0.16); display: block; min-width: 40px; }
.hold-cap i { display: block; height: 100%; width: 0; background: var(--tm-blue-deep, #7eb6ff); }
.hold-cap span { letter-spacing: 0.08em; min-width: 3.2em; text-align: right; }
.hold-edge {
  position: absolute; transform: translate(-50%, -50%);
  display: flex; align-items: center; gap: 4px; padding: 3px 6px;
  background: rgba(7, 11, 16, 0.9); border: 1px solid rgba(255,255,255,0.28);
  color: #fff; font-size: 12px; font-weight: 700; letter-spacing: 0.08em;
  box-shadow: 0 0 0 1px rgba(0,0,0,0.55);
}
.hold-edge.hidden { display: none !important; }
.hold-edge i {
  width: 0; height: 0; border-left: 5px solid transparent; border-right: 5px solid transparent;
  border-bottom: 8px solid #fff; display: block;
}
.hold-edge small { color: #d5dde6; font-size: 10px; letter-spacing: 0.06em; }
@media (max-height: 420px) {
  .hold-badges { top: 72px; gap: 6px; padding: 4px 6px; }
  .hb { width: 34px; height: 34px; }
  .hb b { font-size: 13px; }
  .hold-meters { top: 114px; }
  .hold-call { top: 132px; font-size: 11px; }
  .hold-cap { height: 34px; font-size: 12px; letter-spacing: 0.1em; }
}
`;

export function injectHoldCss(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || d.getElementById('hold-hud-css')) return;
  const s = d.createElement('style');
  s.id = 'hold-hud-css';
  s.textContent = CSS;
  (d.head || d.documentElement).appendChild(s);
}
