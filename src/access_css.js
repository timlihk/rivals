// Injected stylesheet for accessibility & comfort features:
//   (1) Colour-blind marker overrides (hit markers, damage arcs, death dial, high-contrast outlines)
//   (2) HUD scale (80%-150%) anchored from each widget's own corner & Large text typography boost
//   (3) Reduced motion (no pulsing/flashing animations)
//   (4) Custom crosshair shape (cross / dot / circle / crossCircle), size, colour & dark outline
import { injectCss } from './hud_dom.js';

export const ACCESS_CSS = `
/* ---------- (1) Colour-blind marker colours: only under a non-standard palette (body.cb-alt), so the
   standard palette keeps the base CSS untouched. Duel bars, pips and the seek pip already use --you / --foe. ---------- */
body.cb-alt #hitmarker::before, body.cb-alt #hitmarker::after, body.cb-alt #pending i::before, body.cb-alt #pending i::after { background: var(--hm-hit); }
body.cb-alt #hitmarker.head::before, body.cb-alt #hitmarker.head::after, body.cb-alt #pending i.head::before, body.cb-alt #pending i.head::after { background: var(--hm-head); }
body.cb-alt #hitmarker.kill::before, body.cb-alt #hitmarker.kill::after { background: var(--hm-kill); }
body.cb-alt #nums span.head { color: var(--hm-head); }
body.cb-alt .tf-line .hs { border-color: var(--hm-head); }
body.cb-alt .tf-line .hs::after { background: var(--hm-head); }
body.cb-alt #dmgdir i { border-top-color: var(--dmg-col); filter: drop-shadow(0 0 6px var(--dmg-col)); }
body.cb-alt .dc-arrow::before { border-top-color: var(--foe); filter: drop-shadow(0 0 4px var(--foe)); }
body.cb-alt #timer.low, body.cb-alt #tmClock.low { color: var(--foe); }

/* High-contrast preset: crisp dark outlines and strong borders on tags, feed and hitmarkers */
body.cb-contrast .tg b { background: rgba(0,0,0,0.88); border: 2px solid var(--tc); padding: 2px 7px; }
body.cb-contrast .tg i { box-shadow: 0 0 0 2px #000, 0 0 10px var(--tc); }
body.cb-contrast .tf-line { background: rgba(0,0,0,0.86); border-left-width: 3px; }
body.cb-contrast #tmTop { background: rgba(0,0,0,0.88); border-color: rgba(255,255,255,0.45); }
body.cb-contrast #hitmarker::before, body.cb-contrast #hitmarker::after { box-shadow: 0 0 0 1.5px #000, 0 0 4px #000; }
body.cb-contrast #minimap { box-shadow: 0 0 0 2px #fff, 0 2px 14px rgba(0,0,0,0.9); }

/* ---------- (2) HUD scale (80%..150%) anchored to each element's corner ---------- */
body.hud-scaled #top,
body.hud-scaled #tmTop {
  transform-origin: top center;
  transform: translateX(-50%) scale(var(--hud-scale, 1));
}
/* narrow screens: a full-size score bar would reach the corner minimap */
@media (max-width: 1280px) {
  body.hud-scaled #top, body.hud-scaled #tmTop { transform: translateX(-50%) scale(min(var(--hud-scale, 1), 1.15)); }
}
/* the Hold widgets under the score bar move down as if the whole stack scaled from the bar's top (12 px):
   offset = (scale - 1) * (own top - 12) */
body.hud-scaled .hold-badges,
body.hud-scaled .hold-meters,
body.hud-scaled .hold-call { transform-origin: top center; }
body.hud-scaled .hold-badges { transform: translateX(-50%) translateY(calc((var(--hud-scale, 1) - 1) * 84px)) scale(var(--hud-scale, 1)); }
body.hud-scaled .hold-meters { transform: translateX(-50%) translateY(calc((var(--hud-scale, 1) - 1) * 142px)) scale(var(--hud-scale, 1)); }
body.hud-scaled .hold-call { transform: translateX(-50%) translateY(calc((var(--hud-scale, 1) - 1) * 164px)) scale(var(--hud-scale, 1)); }
body.hud-scaled #seek {
  transform-origin: top center;
  transform: scale(var(--hud-scale, 1));
}
body.hud-scaled:not(.touch) #bl {
  transform-origin: bottom left;
  transform: scale(var(--hud-scale, 1));
}
body.hud-scaled:not(.touch) #br {
  transform-origin: bottom right;
  transform: scale(var(--hud-scale, 1));
}
/* touch: health (centred at the bottom) grows upwards; ammo (top right, above the full-screen button) grows from
   its right edge and stops at 125% so it does not reach that button */
body.hud-scaled.touch #bl {
  transform-origin: bottom center;
  transform: scale(var(--hud-scale, 1));
}
body.hud-scaled.touch #br {
  transform-origin: top right;
  transform: scale(min(var(--hud-scale, 1), 1.25));
}
body.hud-scaled:not(.touch) #tmFeed {
  transform-origin: top right;
  transform: scale(var(--hud-scale, 1));
}
body.hud-scaled.touch #tmFeed {
  transform-origin: top left;
  transform: scale(var(--hud-scale, 1));
}
/* under a left minimap (src/hud_minimap_css.js) the feed moves down by what the scaled minimap grew */
body.hud-scaled.touch.mm-on:not(.mm-mirror) #hud #tmFeed {
  transform: translateY(calc((var(--hud-scale, 1) - 1) * var(--mm-size, 132px))) scale(var(--hud-scale, 1));
}
body.hud-scaled #minimap {
  transform-origin: top left;
  transform: scale(var(--hud-scale, 1));
}
body.hud-scaled.mm-mirror #minimap {
  transform-origin: top right;
}
body.hud-scaled #fps,
body.hud-scaled #net,
body.hud-scaled #netWarn {
  transform-origin: top left;
  transform: scale(var(--hud-scale, 1));
}
body.hud-scaled.mm-on:not(.mm-mirror) :is(#fps, #net, #netWarn) {
  transform: translateX(calc((var(--hud-scale, 1) - 1) * var(--mm-size, 132px))) scale(var(--hud-scale, 1));
}
body.hud-scaled #reload,
body.hud-scaled #fragCue,
body.hud-scaled #toast {
  transform-origin: top center;
  transform: translateX(-50%) scale(var(--hud-scale, 1));
}

/* ---------- (2b) Large text option ---------- */
body.large-text .tg b { font-size: 17px; padding: 2px 8px; }
body.large-text .tf-line { font-size: 16px; padding: 5px 12px; }
body.large-text .tf-line .w { font-size: 13px; }
body.large-text #bl .lbl,
body.large-text #wname,
body.large-text #nade,
body.large-text #fps,
body.large-text #net,
body.large-text #netWarn,
body.large-text #toast,
body.large-text #reload,
body.large-text .tt-side small,
body.large-text #top .side .nm { font-size: 16px; }
body.large-text .tt-row b { font-size: 18px; }
body.large-text #fragCue { font-size: 19px; }
body.large-text #slots div { font-size: 15px; }
body.large-text .tm-table th { font-size: 13px; }
body.large-text .tm-table th:first-child { font-size: 16px; }
body.large-text .tm-table td { font-size: 18px; }
body.large-text .dc-dir { font-size: 22px; }
body.large-text .dc-line { font-size: 17px; }
body.large-text .rs-by,
body.large-text .rs-watch,
body.large-text .rs-cur { font-size: 16px; }
body.large-text .settings { font-size: 20px; }
body.large-text .tab { font-size: 19px; }
body.large-text #menuSub,
body.large-text .ti-d,
body.large-text .ti-go,
body.large-text .mp .note { font-size: 19px; }
body.large-text .ti-txt small { font-size: 16px; }
body.large-text .lb-row .nm { font-size: 19px; }
body.large-text #lobby :is(.lb-me label, .lb-grid > label) { font-size: 15px; }
body.large-text #helpCard,
body.large-text .helpGrid { font-size: 19px; }

/* ---------- (3) Reduced motion: remove pulsing/flashing HUD animations ---------- */
body.reduced-motion #tmClock.low,
body.reduced-motion #tmProtect,
body.reduced-motion #tmShimmer,
body.reduced-motion .hb.pulse .hb-ring,
body.reduced-motion .lb-live::before,
body.reduced-motion #tmRespawn.first:not(.held) .rs-change { animation: none !important; }
body.reduced-motion #count.pop { animation: none !important; opacity: 1; transform: scale(1); }
body.reduced-motion #hitmarker.show { animation: hm-rm 0.24s ease-out; }
body.reduced-motion #hitmarker.show.kill { animation: hm-rm 0.5s ease-in; }
@keyframes hm-rm { 0% { opacity: 1; } 100% { opacity: 0; } }
body.reduced-motion #hurt { transition: none; }
body.reduced-motion #menu *, body.reduced-motion .mp * { transition: none !important; animation: none !important; }

/* ---------- (4) Crosshair customisation ---------- */
#crosshair i { background: var(--ch-color, #fff); }
#crosshair .t, #crosshair .b {
  width: var(--ch-thick, 2px);
  height: var(--ch-len, 9px);
  left: var(--ch-half, -1px);
}
#crosshair .l, #crosshair .r {
  height: var(--ch-thick, 2px);
  width: var(--ch-len, 9px);
  top: var(--ch-half, -1px);
}
#crosshair .dot {
  width: var(--ch-dot, 2px);
  height: var(--ch-dot, 2px);
  left: var(--ch-dot-half, -1px);
  top: var(--ch-dot-half, -1px);
}
#crosshair.ch-dot-only .dot { border-radius: 50%; }
#crosshair .ring {
  position: absolute;
  display: none;
  border-radius: 50%;
  border: var(--ch-thick, 2px) solid var(--ch-color, #fff);
  box-shadow: 0 0 2px rgba(0,0,0,0.9);
  pointer-events: none;
}
#crosshair.ch-dot-only .t,
#crosshair.ch-dot-only .b,
#crosshair.ch-dot-only .l,
#crosshair.ch-dot-only .r,
#crosshair.ch-circle .t,
#crosshair.ch-circle .b,
#crosshair.ch-circle .l,
#crosshair.ch-circle .r { display: none; }
#crosshair.ch-circle .ring,
#crosshair.ch-cross-circle .ring { display: block; }
#crosshair.ch-outline i {
  box-shadow: 0 0 0 1.5px rgba(0,0,0,0.96), 0 0 3px rgba(0,0,0,0.96);
}
#crosshair.ch-outline .ring {
  box-shadow: 0 0 0 1.5px rgba(0,0,0,0.96), inset 0 0 0 1.5px rgba(0,0,0,0.96);
}
#crosshair.mate i { background: var(--tm-blue); }
#crosshair.mate .ring { border-color: var(--tm-blue); }
`;

export const injectAccessCss = (doc = document) => injectCss('access-css', ACCESS_CSS, doc);
