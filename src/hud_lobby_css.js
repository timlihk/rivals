// Styles of the TEAM BATTLE menu panel (src/hud_team_panel.js) and the team lobby screen (src/hud_lobby.js),
// injected once. Uses the page's --you / --ink / --dim / --line / --panel and the team colours --tm-blue /
// --tm-red (set by TeamHud.setPalette). Touch devices (body.touch or a coarse pointer) get 44 px targets.
import { injectCss } from './hud_dom.js';

const CSS = `
:root { --tm-blue: #6a98ff; --tm-red: #ff6d66; --tm-blue-rgb: 106,152,255; --tm-red-rgb: 255,109,102; --tm-blue-deep: #1a61ff; --tm-red-deep: #ff1f14; --tm-gold: #ffd34d; --tm-ok: #7be07b; }
/* ---------- TEAM BATTLE menu panel ---------- */
#teamPanel { margin-top: 10px; }
#teamPanel .tp-name { display: flex; gap: 8px; align-items: stretch; margin-bottom: 8px; }
#teamPanel .tp-name label, #teamPanel .tp-cap label { display: flex; align-items: center; font-size: 11px; letter-spacing: 0.3em; color: var(--dim); text-transform: uppercase; min-width: 104px; }
.tm-input { flex: 1; min-width: 0; height: 44px; padding: 0 12px; background: #0d1217; color: var(--ink); border: 1px solid var(--line); font: inherit; font-size: 17px; letter-spacing: 0.12em; text-transform: uppercase; border-radius: 0; }
.tm-input:focus { outline: none; border-color: var(--you); }
.tm-input.code { flex: 0 0 120px; letter-spacing: 0.4em; text-align: center; font-size: 18px; }
.tm-select { height: 40px; min-width: 0; padding: 0 30px 0 10px; background: #0d1217 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%2393a0aa' stroke-width='1.5'/%3E%3C/svg%3E") right 10px center/10px 6px no-repeat;
  color: var(--ink); border: 1px solid var(--line); font: inherit; font-size: 13px; letter-spacing: 0.12em; text-transform: uppercase; -webkit-appearance: none; appearance: none; border-radius: 0; }
.tm-select:disabled { opacity: 0.75; background-image: none; padding-right: 10px; color: var(--ink); }
.tm-select:focus { outline: none; border-color: var(--you); }
#teamPanel .tp-cap { display: flex; gap: 8px; margin: 8px 0; }
#teamPanel .tp-cap .tm-select { flex: 1; }
#teamPanel .tp-join { margin-top: 8px; align-items: stretch; }
#teamStatus:empty { display: none; }
.pair-dialog { box-sizing:border-box; width:min(23rem,92vw); max-height:90dvh; padding:20px; background:#171c21; color:var(--ink); border:1px solid var(--line); font:inherit; }
.pair-dialog::backdrop { background:#080b10bf; }
.pair-dialog form { display:grid; gap:14px; }
.pair-dialog h2 { margin:0; font-size:20px; }
.pair-dialog label { min-height:44px; display:flex; align-items:center; gap:8px; }
.pair-dialog .row { justify-content:flex-end; }
.pair-dialog input.tm-input { min-height:44px; width:100%; box-sizing:border-box; }
.pair-note { margin-top:6px; font-size:13px; line-height:1.4; text-transform:none; }
.pair-note:empty { display:none; }
#lanPanel .pair-play { flex:1; }
/* ---------- lobby screen ---------- */
#lobby { display: flex; flex-direction: column; overflow: hidden; text-transform: uppercase;
  background: radial-gradient(ellipse at 0% 0%, rgba(26,97,255,0.16), rgba(0,0,0,0) 46%), radial-gradient(ellipse at 100% 0%, rgba(255,40,30,0.13), rgba(0,0,0,0) 46%), rgba(4,6,9,0.9); }
/* the rosters never scroll (up to 8 players); only the match settings column scrolls when it must. The Leave /
   Ready / Start bar sits below, so it never hides a row */
.lb { --lb-pad: max(36px, calc((100% - 1108px) / 2)); flex: 1 1 auto; min-height: 0; overflow: hidden; -webkit-overflow-scrolling: touch; padding: 26px var(--lb-pad) 16px; display: flex; flex-direction: column; }
.lb-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 18px; flex-wrap: wrap; }
.lb-title h2 { margin: 0; font-size: 44px; line-height: 1; letter-spacing: 0.22em; font-weight: 700; }
.lb-title h2 b { color: var(--tm-blue); font-weight: 700; } .lb-title h2 i { color: var(--tm-red); font-style: normal; }
.lb-status { margin-top: 8px; font-size: 12px; letter-spacing: 0.24em; color: var(--dim); min-height: 15px; text-transform: none; }
.lb-room { text-align: right; min-width: 0; }
.lb-room small { display: block; font-size: 10px; letter-spacing: 0.34em; color: var(--dim); }
#lobbyCode { font-size: 46px; font-weight: 700; letter-spacing: 0.3em; line-height: 1.05; margin-right: -0.3em; color: #fff; }
#lobbyShare { max-width: 420px; margin-left: auto; font-size: 11px; letter-spacing: 0.08em; color: var(--dim); text-transform: none; overflow-wrap: anywhere; line-height: 1.4; }
#lobbyShare b { color: var(--ink); font-weight: 600; }
.lb.offline .lb-room { display: none; }
.lb-live { margin-top: 14px; padding: 10px 14px; border: 1px solid rgba(255,211,77,0.55); background: rgba(255,211,77,0.08); font-size: 13px; letter-spacing: 0.2em; color: var(--tm-gold); display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.lb-live span { color: var(--ink); letter-spacing: 0.08em; text-transform: none; font-size: 13px; }
.lb-live::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: #ff4a3a; box-shadow: 0 0 8px #ff4a3a; animation: lbp 1.2s ease-in-out infinite alternate; }
@keyframes lbp { from { opacity: 0.35; } to { opacity: 1; } }
.lb-me { display: flex; align-items: center; gap: 10px; margin-top: 16px; }
.lb-me label { font-size: 11px; letter-spacing: 0.3em; color: var(--dim); white-space: nowrap; }
.lb-me .tm-input { flex: 0 1 300px; }
.lb-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(300px, 380px); grid-template-rows: minmax(0, 1fr); gap: 14px; margin-top: 14px; align-items: start; }
.lb-col { --tc: var(--tm-blue); --tcr: var(--tm-blue-rgb); min-width: 0; background: var(--panel); border: 1px solid var(--line); border-top: 3px solid var(--tc); }
.lb-col.red { --tc: var(--tm-red); --tcr: var(--tm-red-rgb); }
.lb-colhead { display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: linear-gradient(180deg, rgba(var(--tcr), 0.18), transparent); }
.lb-colhead b { font-size: 20px; letter-spacing: 0.32em; color: var(--tc); font-weight: 700; flex: 1; }
.lb-colhead span { font-size: 12px; letter-spacing: 0.2em; color: var(--dim); }
.tm-mk { display: inline-block; width: 12px; height: 12px; flex: none; background: var(--tc); }
.tm-mk.d { transform: rotate(45deg) scale(0.85); } .tm-mk.c { border-radius: 50%; }
.lb-list { min-height: 40px; }
.lb-row { display: flex; align-items: center; gap: 8px; min-height: 46px; padding: 5px 8px 5px 14px; border-top: 1px solid rgba(255,255,255,0.06); }
.lb-row.me { background: rgba(98,214,255,0.09); box-shadow: inset 3px 0 0 var(--you); }
.lb-row .nm { flex: 1; min-width: 0; font-size: 16px; letter-spacing: 0.08em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lb-row .crown { flex: none; width: 18px; height: 14px; color: var(--tm-gold); }
.lb-row .badge { flex: none; padding: 2px 6px; font-size: 10px; letter-spacing: 0.18em; font-weight: 700; color: #06131a; background: var(--you); }
.lb-row .badge.bot { color: var(--dim); background: none; border: 1px solid var(--line); font-weight: 600; }
.lb-row .badge.old { color: #1a0a00; background: #ffb340; }
.lb-row .ping { flex: none; min-width: 48px; text-align: right; font-size: 11px; letter-spacing: 0.08em; color: var(--dim); }
.lb-row .ping.warn { color: #ffc94a; } .lb-row .ping.bad { color: #ff5a4a; }
.lb-row .rdy { flex: none; width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--line); }
.lb-row .rdy.on { border-color: var(--tm-ok); background: var(--tm-ok) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14'%3E%3Cpath d='M3.5 7.2l2.3 2.3 4.7-5' fill='none' stroke='%2306131a' stroke-width='2'/%3E%3C/svg%3E") center/16px no-repeat; }
.lb-row.empty .nm { color: rgba(233,238,242,0.26); font-size: 13px; letter-spacing: 0.2em; }
.lb-row.empty { min-height: 46px; }
.lb-act { flex: none; width: 34px; height: 34px; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.05); border: 1px solid var(--line); font-size: 15px; line-height: 1; }
.lb-act:hover { background: rgba(255,255,255,0.14); }
.lb-act.kick:hover { border-color: #ff5a4a; color: #ff8a7a; }
.tm-join { display: block; width: calc(100% - 20px); margin: 8px 10px 10px; padding: 11px; font-size: 14px; letter-spacing: 0.3em; font-weight: 700; text-transform: uppercase; color: var(--tc); background: rgba(var(--tcr), 0.12); border: 1px solid var(--tc); }
.lb.coop .tm-join, .lb.coop .lb-act.move, .lb.coop .lb-col.red { display: none; }
.tm-join:hover:not(:disabled) { background: rgba(var(--tcr), 0.26); }
.tm-join:disabled { opacity: 0.38; cursor: default; }
.lb-set { max-height: 100%; overflow: auto; overscroll-behavior: contain; min-width: 0; padding: 12px 14px 14px; background: var(--panel); border: 1px solid var(--line); border-top: 3px solid rgba(255,255,255,0.32); }
.lb-set h3 { margin: 0 0 10px; font-size: 12px; letter-spacing: 0.34em; color: var(--dim); font-weight: 600; display: flex; justify-content: space-between; gap: 8px; }
.lb-set h3 span { color: var(--tm-gold); letter-spacing: 0.16em; }
.lb-grid { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 12px; align-items: center; }
.lb-grid > label { font-size: 11px; letter-spacing: 0.2em; color: var(--dim); white-space: nowrap; }
.lb-grid > label.lb-chk { white-space: normal; }
.lb-grid .tm-select { width: 100%; letter-spacing: 0.08em; }
.lb-chk { display: flex; align-items: center; gap: 10px; min-height: 40px; color: var(--ink); font-size: 12px; letter-spacing: 0.14em; cursor: pointer; }
.lb-chk input { width: 22px; height: 22px; margin: 0; accent-color: var(--you); }
.lb-set .ghost { width: 100%; margin-top: 10px; }
.lb-foot { --lb-pad: max(36px, calc((100% - 1108px) / 2)); flex: none; padding: 14px var(--lb-pad); border-top: 1px solid var(--line); background: rgba(4,6,9,0.94); display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.lb-foot .ghost { min-height: 52px; }
#lobbyReady { min-width: 170px; }
#lobbyReady[aria-pressed="true"] { border-color: var(--tm-ok); color: var(--tm-ok); background: rgba(123,224,123,0.12); }
#lobbyStart { width: auto; flex: 0 1 340px; margin: 0 0 0 auto; padding: 15px 26px; font-size: 20px; letter-spacing: 0.3em; }
#lobbyStart:disabled { filter: grayscale(1) brightness(0.55); cursor: default; }
.lb-hint { flex: 1 1 200px; text-align: right; font-size: 12px; letter-spacing: 0.12em; color: var(--dim); text-transform: none; }
.lb-hint:empty { display: none; }
@media (max-width: 900px) {
  .lb-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .lb-set { grid-column: 1 / -1; }
}
@media (max-width: 900px) and (min-height: 900px) { .lb-grid { grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr); } }
@media (max-width: 560px) { .lb-body { grid-template-columns: minmax(0, 1fr); } }
@media (max-height: 560px) {
  .lb { padding: 12px 18px 12px; }
  .lb-title h2 { font-size: 28px; }
  #lobbyCode { font-size: 30px; }
  .lb-status { margin-top: 4px; }
  .lb-me { margin-top: 10px; }
  .lb-body { margin-top: 10px; gap: 10px; }
  #lobbyStart { font-size: 16px; padding: 10px 18px; flex: 0 0 auto; letter-spacing: 0.24em; }
  .lb-foot { flex-wrap: nowrap; padding: 6px 18px; }
  .lb-foot .ghost { padding: 10px 14px; }
  #lobbyReady { min-width: 0; }
  .lb-hint { flex: 1 1 0; min-width: 0; font-size: 10px; line-height: 1.3; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .lb-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(260px, 320px); grid-template-rows: minmax(0, 1fr); }
  .lb-set { grid-column: auto; }
  .lb-me { display: none; }
  #lobby .lb-row { min-height: 46px; padding-top: 1px; padding-bottom: 1px; }
  .lb-colhead { padding: 6px 12px; } .lb-colhead b { font-size: 17px; }
  #lobby .tm-join { min-height: 44px; margin: 4px 8px 8px; width: calc(100% - 16px); }
}
/* touch: every target at least 44 x 44 */
body.touch .lb-act, body.touch .tm-select, body.touch .tm-join, body.touch .lb-foot .ghost, body.touch #lobbyStart, body.touch .lb-set .ghost,
body.touch #teamPanel button, body.touch #teamPanel .tm-select { min-height: 48px; }
/* the team-size label opens its select: a full touch target even when the word is short (人数) */
body.touch #teamPanel .tp-cap label { display: inline-flex; align-items: center; min-width: 48px; min-height: 48px; }
body.touch .lb-act { min-width: 48px; width: 48px; }
body.touch .lb-row { min-height: 54px; }
body.touch .lb-chk { min-height: 48px; }
body.touch .lb-chk input { width: 28px; height: 28px; }
@media (pointer: coarse) {
  .lb-act { min-width: 48px; width: 48px; min-height: 48px; }
  .tm-select, .tm-join, .lb-foot .ghost, #lobbyStart, .lb-set .ghost, #teamPanel button { min-height: 48px; }
  .lb-row { min-height: 54px; }
}
`;

export const injectLobbyCss = (doc = document) => injectCss('tm-lobby-css', CSS, doc);
