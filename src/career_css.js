// Styles of the career: the goal line on the HUD, the block on the match-end screen, the start screen's button and
// the sticker book. The rank badge is drawn with CSS only (no image).
import { injectCss } from './hud_dom.js';

const CSS = `
.cg-goal { position: absolute; left: 50%; bottom: calc(132px + var(--ui-bottom, 0px)); transform: translateX(-50%); display: flex; align-items: baseline; gap: 10px;
  max-width: min(560px, 62vw); padding: 6px 14px; background: rgba(7,11,16,0.82); border: 1px solid rgba(255,211,77,0.55); border-left: 4px solid #ffd34d;
  color: #fff; font-size: 16px; line-height: 1.3; pointer-events: none; z-index: 5; text-transform: none; letter-spacing: 0.02em; }
.cg-goal.hidden, .cg-goal .hidden { display: none !important; }
.cg-goal b { color: #ffd34d; font-size: 13px; letter-spacing: 0.1em; white-space: nowrap; }
.cg-goal i { font-style: normal; font-weight: 700; color: #ffd34d; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cg-goal.done { border-color: #7dff9a; border-left-color: #7dff9a; } .cg-goal.done b, .cg-goal.done i { color: #7dff9a; }
body.touch .cg-goal { bottom: auto; top: calc(13% + 40px); font-size: 14px; padding: 4px 10px; max-width: 46vw; }
body.tm-dead .cg-goal { display: none; }

.cr-badge { --rc: #9fb3c4; position: relative; flex: 0 0 auto; width: 40px; height: 44px; display: inline-grid; place-items: center; color: #0b1118; font-weight: 800; font-size: 17px;
  background: var(--rc); clip-path: polygon(50% 0, 100% 16%, 100% 62%, 50% 100%, 0 62%, 0 16%); }
.cr-badge::after { content: ''; position: absolute; inset: 3px; clip-path: inherit; border: 0; background: linear-gradient(180deg, rgba(255,255,255,0.42), rgba(255,255,255,0) 60%); }
.cr-badge i { position: relative; z-index: 1; font-style: normal; }
.cr-r0 { --rc: #9fb3c4; } .cr-r1 { --rc: #7dd3a8; } .cr-r2 { --rc: #62d6ff; } .cr-r3 { --rc: #6f9bff; } .cr-r4 { --rc: #b08cff; }
.cr-r5 { --rc: #ff8fd0; } .cr-r6 { --rc: #ff9d5c; } .cr-r7 { --rc: #ffd34d; } .cr-r8 { --rc: #fff1a8; } .cr-r9 { --rc: #ffffff; box-shadow: 0 0 14px #ffd34d; }

.me-career { display: flex; flex-direction: column; gap: 8px; padding: 10px 13px; border-radius: 8px; border: 1px solid rgba(255,211,77,0.4);
  background: linear-gradient(90deg, rgba(255,211,77,0.12), rgba(255,211,77,0.03)); }
/* the block makes the screen taller: Play again stays in reach at the bottom of the view (quick restart) */
.me-enhanced .card:has(.me-career) .btns { position: sticky; bottom: calc(-12px - var(--ui-bottom, 0px)); z-index: 2; margin-left: -22px; margin-right: -22px; padding: 10px 22px calc(12px + var(--ui-bottom, 0px));
  background: rgba(9,14,20,0.97); border-top: 1px solid rgba(255,255,255,0.12); border-radius: 0 0 10px 10px; }
.me-career.up { border-color: #ffd34d; box-shadow: 0 0 18px rgba(255,211,77,0.35); }
.cr-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.cr-main { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.cr-name { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; font-size: 18px; font-weight: 700; }
.cr-name small { font-size: 13px; font-weight: 500; color: var(--dim, #9fb3c4); }
.cr-up { padding: 1px 8px; border-radius: 999px; font-size: 12px; letter-spacing: 0.08em; color: #0b1118; background: #ffd34d; }
.cr-bar { height: 10px; border-radius: 5px; background: rgba(255,255,255,0.14); overflow: hidden; }
.cr-bar i { display: block; height: 100%; width: 0; border-radius: 5px; background: linear-gradient(90deg, #ffb52e, #ffe27a); transition: width 1.1s cubic-bezier(.2,.7,.2,1); }
body.reduced-motion .cr-bar i { transition: none; }
.cr-gain { flex: 0 0 auto; font-size: 30px; font-weight: 800; color: #ffd34d; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cr-gain::before { content: '\\2605'; margin-right: 4px; font-size: 24px; }
.cr-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.cr-chip { padding: 2px 9px; border-radius: 999px; font-size: 13px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14); white-space: nowrap; }
.cr-chip b { color: #ffd34d; margin-left: 5px; }
.cr-chip.goal { border-color: #7dff9a; } .cr-chip.goal b { color: #7dff9a; }
.cr-chip.miss { color: var(--dim, #9fb3c4); border-style: dashed; }
.cr-chip.new { border-color: #ffd34d; background: rgba(255,211,77,0.16); font-weight: 700; }
.cr-chip.new::before { content: '\\2605  '; color: #ffd34d; }

#careerBtn { color: #ffe27a; border-color: rgba(255,211,77,0.5); }
#careerBtn .cr-badge { width: 24px; height: 27px; font-size: 12px; }
#careerBtn b { font-variant-numeric: tabular-nums; }
#careerBtn b::before { content: '\\2605 '; }
.cb-top { display: flex; align-items: center; gap: 14px; padding: 4px 0 10px; }
.cb-top .cr-badge { width: 56px; height: 62px; font-size: 24px; }
.cb-sec { margin: 12px 0 6px; font-size: 13px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim, #9fb3c4); }
.cb-ranks { display: flex; flex-wrap: wrap; gap: 8px; }
.cb-rank { display: flex; flex-direction: column; align-items: center; gap: 3px; width: 74px; font-size: 12px; text-align: center; opacity: 0.38; }
.cb-rank.have { opacity: 1; } .cb-rank.now { font-weight: 700; color: #ffd34d; }
.cb-rank .cr-badge { width: 30px; height: 34px; font-size: 14px; }
.cb-rank small { color: var(--dim, #9fb3c4); }
.cb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.cb-st { display: flex; flex-direction: column; gap: 3px; min-height: 76px; padding: 9px 10px; border-radius: 10px; border: 1px dashed rgba(255,255,255,0.22); background: rgba(255,255,255,0.03); }
.cb-st b { font-size: 15px; color: var(--dim, #9fb3c4); } .cb-st span { font-size: 12.5px; line-height: 1.3; color: var(--dim, #9fb3c4); }
.cb-st.have { border: 2px solid var(--sc, #ffd34d); background: linear-gradient(160deg, color-mix(in srgb, var(--sc, #ffd34d) 26%, transparent), rgba(255,255,255,0.03)); transform: rotate(var(--tilt, 0deg)); }
.cb-st.have b { color: #fff; } .cb-st.have b::before { content: '\\2605 '; color: var(--sc, #ffd34d); } .cb-st.have span { color: #dfe8ef; }
.cb-foot { margin-top: 12px; font-size: 12.5px; color: var(--dim, #9fb3c4); }
`;

export function injectCareerCss(doc = document) { injectCss('career-css', CSS, doc); }
