// Styles of the ?perf=1 readout (src/perf_report.js): a plain panel over the end screen, readable on an iPad,
// with 44 px buttons and room for the notch and home indicator.
import { injectCss } from './hud_dom.js';

const CSS = `
#perfReport { position: fixed; z-index: 60; left: calc(10px + env(safe-area-inset-left, 0px)); top: calc(10px + env(safe-area-inset-top, 0px));
  width: min(560px, calc(100vw - 20px)); max-height: calc(100vh - 20px); box-sizing: border-box; display: none; flex-direction: column;
  background: rgba(6, 9, 12, 0.94); border: 1px solid rgba(255, 255, 255, 0.2); color: #eaf2f8; font: 12px/1.45 ui-monospace, Menlo, monospace; }
#perfReport.on { display: flex; }
#perfReport pre { flex: 1; min-height: 0; margin: 0; padding: 10px 12px; overflow: auto; -webkit-overflow-scrolling: touch;
  touch-action: pan-y; white-space: pre-wrap; user-select: text; -webkit-user-select: text; }
#perfReport .pr-row { display: flex; gap: 8px; padding: 8px 10px; border-top: 1px solid rgba(255, 255, 255, 0.14); }
#perfReport button { min-width: 88px; min-height: 44px; font: inherit; font-weight: 600; color: #eaf2f8; cursor: pointer;
  background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(255, 255, 255, 0.22); touch-action: manipulation; }
#perfReport button:active { background: rgba(255, 255, 255, 0.25); }
#perfReport .pr-note { align-self: center; color: #8fa3b3; }
`;

export const injectPerfReportCss = (doc = document) => injectCss('perf-report-css', CSS, doc);
