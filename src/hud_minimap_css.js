// Styles for the circular HUD minimap (src/hud_minimap.js), injected once.
// Positions come from --mm-* variables set from src/touch_layout.js (touch) or minimapRect (desktop).
import { injectCss } from './hud_dom.js';

const CSS = `
#minimap {
  position: absolute;
  left: var(--mm-x, 12px);
  top: var(--mm-y, 12px);
  width: var(--mm-size, 132px);
  height: var(--mm-size, 132px);
  border-radius: 50%;
  pointer-events: none;
  z-index: 2;
  overflow: hidden;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.58), 0 0 0 1px rgba(255, 255, 255, 0.22);
}
#minimap canvas {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 50%;
}
#minimap.hidden { display: none; }
/* the first-match controls guide puts its Skip button in this corner: one thing at a time for a new player */
body:has(#coach:not(.hidden)) #minimap { display: none; }
/* Keep top-left HUD elements clear of the minimap when it is shown on the left side. */
body.touch.mm-on:not(.mm-mirror) #hud #tmFeed {
  top: calc(var(--mm-bottom, 148px) + 6px);
}
body.mm-on:not(.mm-mirror) #fps {
  left: calc(var(--mm-right, 148px) + 10px);
}
body.mm-on:not(.mm-mirror) #net {
  left: calc(var(--mm-right, 148px) + 10px);
}
body.mm-on:not(.mm-mirror) #netWarn {
  left: calc(var(--mm-right, 148px) + 10px);
}
@media (max-width: 900px) {
  body.mm-on:not(.mm-mirror) #fps {
    left: var(--mm-x, 12px);
    top: calc(var(--mm-bottom, 118px) + 4px);
  }
  body.mm-on:not(.mm-mirror) #net {
    left: var(--mm-x, 12px);
    top: calc(var(--mm-bottom, 118px) + 18px);
  }
  body.mm-on:not(.mm-mirror) #netWarn {
    left: var(--mm-x, 12px);
    top: calc(var(--mm-bottom, 118px) + 40px);
  }
}
`;

export const injectMinimapCss = (doc = document) => injectCss('hud-minimap-css', CSS, doc);
