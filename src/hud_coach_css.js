// Styles for the first-run HUD controls coach (src/hud_coach.js), injected once.
// Uses the existing HUD typeface, colours (--you, --ink, --line) and safe-area variables (--ui-*).
import { injectCss } from './hud_dom.js';

const CSS = `
#coach {
  position: fixed;
  inset: 0;
  z-index: 13;
  pointer-events: none;
  text-transform: uppercase;
}
#coachSkip {
  position: absolute;
  left: calc(12px + var(--ui-left, 0px));
  top: calc(12px + var(--ui-top, 0px));
  pointer-events: auto;
  min-width: 76px;
  min-height: 44px;
  padding: 8px 16px;
  background: rgba(7, 11, 16, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.34);
  border-radius: 4px;
  color: #f0f5f9;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(0, 0, 0, 0.45);
  touch-action: manipulation;
}
/* touch, drone flying: below the DRONE CAM plate (src/specials_hud.js #specCall, top-left) instead of over it */
body.touch.specFlying #coachSkip { top: calc(112px + var(--ui-top, 0px)); }
#coachSkip:hover { background: rgba(18, 28, 38, 0.94); border-color: var(--you); }
#coachSkip:active { transform: translateY(1px); }

#coachCard {
  position: absolute;
  left: 0;
  top: 0;
  width: max-content;
  max-width: min(360px, 84vw);
  padding: 10px 15px 12px;
  background: rgba(7, 11, 16, 0.90);
  border: 1px solid rgba(98, 214, 255, 0.62);
  border-left: 3px solid var(--you);
  border-radius: 4px;
  color: #f4f8fb;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.08em;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
  box-shadow: 0 5px 20px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(0, 0, 0, 0.55);
  pointer-events: none;
}
#coachCard.ready {
  background: rgba(8, 24, 34, 0.93);
  border-color: var(--you);
  border-left-width: 3px;
  color: #ffffff;
  text-align: center;
}
#coachCard .coach-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: var(--you);
  opacity: 0.85;
  transform-origin: left center;
}
#coachCard .coach-bar.run {
  animation: coachBar var(--coach-dur, 12s) linear forwards;
}
@keyframes coachBar {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}

#coachCard .coach-arr {
  position: absolute;
  width: 10px;
  height: 10px;
  background: rgba(7, 11, 16, 0.94);
  border: 1px solid rgba(98, 214, 255, 0.62);
  transform: rotate(45deg);
  display: none;
}
#coachCard[data-arr="down"] .coach-arr {
  display: block;
  bottom: -6px;
  left: var(--arr-pos, 50%);
  margin-left: -5px;
  border-top: 0;
  border-left: 0;
}
#coachCard[data-arr="up"] .coach-arr {
  display: block;
  top: -6px;
  left: var(--arr-pos, 50%);
  margin-left: -5px;
  border-bottom: 0;
  border-right: 0;
}
#coachCard[data-arr="right"] .coach-arr {
  display: block;
  right: -6px;
  top: var(--arr-pos, 50%);
  margin-top: -5px;
  border-bottom: 0;
  border-left: 0;
}
#coachCard[data-arr="left"] .coach-arr {
  display: block;
  left: -6px;
  top: var(--arr-pos, 50%);
  margin-top: -5px;
  border-top: 0;
  border-right: 0;
}

#coachRing {
  position: absolute;
  left: 0;
  top: 0;
  border-radius: 50%;
  border: 2.5px solid var(--you);
  box-shadow: 0 0 14px rgba(98, 214, 255, 0.78), inset 0 0 8px rgba(98, 214, 255, 0.22);
  pointer-events: none;
  animation: coachPulse 1.15s ease-in-out infinite;
}
@keyframes coachPulse {
  0%, 100% { opacity: 0.95; transform: scale(1); }
  50% { opacity: 0.55; transform: scale(1.06); }
}

#coachReplayBtn {
  margin-left: auto;
  min-height: 48px;
  font-size: 15px;
  border-color: rgba(98, 214, 255, 0.5);
}

@media (max-height: 500px) {
  #coachCard {
    padding: 8px 13px 10px;
    font-size: 14px;
    letter-spacing: 0.06em;
  }
}
`;

export const injectCoachCss = (doc = document) => injectCss('hud-coach-css', CSS, doc);
