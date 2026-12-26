// Styles of the in-match team HUD (src/hud_team.js and its parts: top bar, kill feed, scoreboard, name tags,
// spawn shield, respawn screen, end screen), injected once. Team colours come from --tm-blue / --tm-red
// (TeamHud.setPalette) and every team mark is also shape-coded: blue = diamond, red = circle.
import { injectCss } from './hud_dom.js';

export const TEAM_CSS = `
#tmTop { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); display: flex; align-items: flex-start; gap: 6px; padding: 4px; background: linear-gradient(180deg, rgba(5,8,11,0.72), rgba(5,8,11,0.45)); border: 1px solid rgba(255,255,255,0.08); }
.tt-side { --tc: var(--tm-blue); --tcr: var(--tm-blue-rgb); display: flex; flex-direction: column; align-items: flex-end; gap: 5px; padding: 4px 10px 6px; min-width: 138px; border: 1px solid transparent; }
.tt-side.red { --tc: var(--tm-red); --tcr: var(--tm-red-rgb); align-items: flex-start; }
.tt-side.mine { border-color: rgba(var(--tcr), 0.55); background: linear-gradient(180deg, rgba(var(--tcr), 0.16), transparent); }
.tt-row { display: flex; align-items: center; gap: 10px; }
.tt-row b { font-size: 14px; letter-spacing: 0.3em; color: var(--tc); font-weight: 700; text-shadow: 0 1px 6px rgba(0,0,0,0.8); }
.tt-row span { font-size: 38px; font-weight: 700; line-height: 0.95; min-width: 1.3em; text-align: center; color: #fff; text-shadow: 0 2px 10px rgba(0,0,0,0.75), 0 0 14px rgba(var(--tcr), 0.6); }
.tt-side small { font-size: var(--hud-min, 13px); letter-spacing: 0.22em; color: var(--tc); height: 1.1em; line-height: 1.1em; }
.tt-dots { display: flex; gap: 5px; min-height: 9px; }
.tt-dots i { width: 9px; height: 9px; background: var(--tc); box-shadow: 0 0 6px rgba(var(--tcr), 0.7); }
.tt-side.blue .tt-dots i { transform: rotate(45deg) scale(0.82); }
.tt-side.red .tt-dots i { border-radius: 50%; }
.tt-dots i.dead { background: transparent; box-shadow: none; outline: 1px solid rgba(255,255,255,0.35); outline-offset: -1px; }
.tt-mid { padding-top: 10px; }
#tmClock { font-size: 30px; font-weight: 700; letter-spacing: 0.08em; line-height: 1; text-shadow: 0 2px 8px rgba(0,0,0,0.7); min-width: 92px; text-align: center; }
#tmClock.low { color: #ff5b3a; animation: tmlow 1s ease-in-out infinite; }
@keyframes tmlow { 50% { opacity: 0.6; } }
/* kill feed */
#tmFeed { position: absolute; top: 46px; right: 18px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; max-width: min(46vw, 460px); text-transform: uppercase; }
.tf-line { display: flex; align-items: center; gap: 7px; max-width: 100%; padding: 4px 10px; background: rgba(6,9,12,0.62); border-left: 2px solid rgba(255,255,255,0.25); font-size: 13px; letter-spacing: 0.08em; white-space: nowrap; transition: opacity 0.4s; }
.tf-line.out { opacity: 0; }
.tf-line.mine { background: rgba(20,28,36,0.85); border-left-color: #fff; }
.tf-line .n { --tc: var(--ink); display: inline-flex; align-items: center; gap: 5px; color: var(--tc); font-weight: 700; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.tf-line .n.t0 { --tc: var(--tm-blue); } .tf-line .n.t1 { --tc: var(--tm-red); }
.tf-line .n.me { color: #fff; text-decoration: underline; text-decoration-color: var(--tc); text-decoration-thickness: 2px; text-underline-offset: 3px; }
.tf-line .n .tm-mk { width: 8px; height: 8px; }
.tf-line .w { padding: 0 5px; font-size: var(--hud-min, 13px); letter-spacing: 0.08em; color: var(--dim); border: 1px solid var(--line); }
.tf-line .hs { width: 14px; height: 14px; flex: none; border-radius: 50%; border: 2px solid #ffd34d; position: relative; }
.tf-line .hs::after { content: ''; position: absolute; left: 3px; top: 3px; width: 4px; height: 4px; border-radius: 50%; background: #ffd34d; }
.tf-line.sys { color: var(--dim); font-size: var(--hud-min, 13px); letter-spacing: 0.14em; }
.tf-line .n span { overflow: hidden; text-overflow: ellipsis; }
.tf-line .ar { display: none; color: var(--dim); font-size: 15px; line-height: 1; }
.tf-line .w, .tf-line .hs, .tf-line .ar, .tf-line .n .tm-mk { flex: none; }
/* scoreboard */
#tmBoard { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(900px, 94vw); max-height: 86vh; overflow-y: auto; padding: 16px 18px 18px; background: rgba(7,10,14,0.95); border: 1px solid var(--line); text-transform: uppercase; z-index: 5; }
.tb-head { display: flex; align-items: center; justify-content: center; gap: 18px; margin-bottom: 12px; }
.tb-head b { font-size: 34px; font-weight: 700; line-height: 1; }
.tb-head b.t0 { color: var(--tm-blue); } .tb-head b.t1 { color: var(--tm-red); }
.tb-head span { font-size: 16px; letter-spacing: 0.12em; color: var(--dim); }
.tb-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; }
.tm-table { --tc: var(--tm-blue); width: 100%; border-collapse: collapse; table-layout: fixed; border-top: 3px solid var(--tc); }
.tm-table.red { --tc: var(--tm-red); }
.tm-table th { padding: 7px 6px; font-size: var(--hud-min, 13px); letter-spacing: 0.1em; color: var(--dim); font-weight: 600; text-align: right; }
.tm-table th:first-child { text-align: left; color: var(--tc); font-size: 13px; letter-spacing: 0.3em; }
.tm-table td { padding: 6px 6px; font-size: 15px; letter-spacing: 0.06em; text-align: right; border-top: 1px solid rgba(255,255,255,0.06); white-space: nowrap; }
.tm-table td:first-child { text-align: left; overflow: hidden; text-overflow: ellipsis; }
.tm-table col.c { width: 46px; } .tm-table col.p { width: 62px; }
.tm-table tr.me td { background: rgba(98,214,255,0.13); }
.tm-table tr.me td:first-child { box-shadow: inset 3px 0 0 var(--you); }
.tm-table tr.dead td { color: rgba(233,238,242,0.5); }
.tm-table td .bt { margin-left: 6px; padding: 0 4px; font-size: var(--hud-min, 13px); letter-spacing: 0.06em; color: var(--dim); border: 1px solid var(--line); vertical-align: 1px; }
.tm-table td .mvp { margin-left: 6px; color: #ffd34d; }
.tm-table td.pg.warn { color: #ffc94a; } .tm-table td.pg.bad { color: #ff5a4a; }
.tm-table tr.empty td { color: rgba(233,238,242,0.22); }
/* name tags */
#tmTags { position: absolute; inset: 0; overflow: hidden; z-index: 1; } /* under the scoreboard (5), respawn (14) and end screen (20) */
.tg { --tc: var(--tm-blue); position: absolute; left: 0; top: 0; display: none; flex-direction: column; align-items: center; gap: 3px; transform: translate(-50%, -100%); will-change: transform; white-space: nowrap; }
.tg.on { display: flex; }
.tg.foe { --tc: var(--tm-red); }
.tg b { padding: 1px 6px; background: rgba(4,7,10,0.55); font-size: 13px; letter-spacing: 0.1em; font-weight: 700; color: var(--tc); text-shadow: 0 1px 2px #000; max-width: 170px; overflow: hidden; text-overflow: ellipsis; }
.tg i { width: 10px; height: 10px; background: var(--tc); transform: rotate(45deg); box-shadow: 0 0 0 1.5px rgba(0,0,0,0.55), 0 0 8px var(--tc); }
.tg.foe i { display: none; }
.tg.dead i { background: transparent; outline: 2px solid var(--tc); outline-offset: -2px; }
#crosshair.mate i { background: var(--tm-blue); box-shadow: 0 0 3px rgba(0,0,0,0.9), 0 0 6px var(--tm-blue); }
/* spawn shield */
#tmProtect { position: absolute; left: 50%; top: 50%; width: 76px; height: 76px; margin: -38px 0 0 -38px; border-radius: 50%; border: 2px solid rgba(160,230,255,0.75); box-shadow: 0 0 14px rgba(120,210,255,0.6), inset 0 0 12px rgba(120,210,255,0.4); animation: tmsh 1.1s ease-in-out infinite; }
#tmProtect b { position: absolute; left: 50%; top: 84px; transform: translateX(-50%); font-size: var(--hud-min, 13px); letter-spacing: 0.22em; color: #bfeeff; text-shadow: 0 1px 3px #000; white-space: nowrap; }
#tmShimmer { position: absolute; inset: 0; box-shadow: inset 0 0 70px rgba(120,210,255,0.28); animation: tmsh 1.1s ease-in-out infinite; }
@keyframes tmsh { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
/* respawn screen (above the touch layer, so its buttons can be tapped) */
#tmRespawn { position: fixed; inset: 0; z-index: 14; pointer-events: none; text-transform: uppercase;
  background: radial-gradient(ellipse at center, rgba(0,0,0,0) 40%, rgba(30,0,0,0.45) 100%); }
.rs-box { position: absolute; left: 50%; top: 92px; bottom: 16px; transform: translateX(-50%); width: min(760px, 94vw); display: flex; flex-direction: column; align-items: center; pointer-events: none; }
.rs-main { width: 100%; flex: 1 1 auto; min-height: 0; min-width: 0; display: flex; flex-direction: column; align-items: center; pointer-events: none; }
.rs-card { display: flex; flex-direction: column; align-items: center; padding: 10px 22px 12px; background: rgba(6,9,12,0.72); border: 1px solid var(--line); max-width: 100%; }
.rs-head { text-align: center; text-shadow: 0 2px 12px rgba(0,0,0,0.8); }
.rs-head small { display: block; font-size: 14px; letter-spacing: 0.4em; color: #d5dde3; }
#tmRespawnN { font-size: 56px; font-weight: 700; line-height: 1; color: #fff; }
#tmRespawnN:empty { display: none; }
.rs-by { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 4px; font-size: 14px; letter-spacing: 0.16em; color: #d5dde3; }
.rs-by b { color: var(--tm-red); }
.rs-watch { pointer-events: auto; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 8px; min-height: 44px; padding: 8px 16px; background: rgba(6,9,12,0.6); border: 1px solid var(--line); font-size: var(--hud-min, 13px); letter-spacing: 0.16em; color: var(--ink); text-transform: none; }
.rs-watch b { color: var(--tm-blue); }
.rs-cur { display: flex; align-items: center; gap: 10px; margin-top: 8px; font-size: var(--hud-min, 13px); letter-spacing: 0.16em; color: var(--dim); }
.rs-cur b { color: var(--ink); letter-spacing: 0.14em; }
.rs-change, .rs-close { display: none; pointer-events: auto; min-height: 44px; min-width: 44px; padding: 8px 16px; background: rgba(98,214,255,0.14); border: 1px solid var(--you); color: #fff; font-size: var(--hud-min, 13px); letter-spacing: 0.16em; font-weight: 600; text-transform: uppercase; }
.rs-close { margin-left: auto; background: rgba(255,255,255,0.06); border-color: var(--line); }
/* deploy bar (shown once the player touches the weapon picker while dead) */
.rs-deploy-box { pointer-events: auto; flex: none; margin-top: 8px; display: flex; align-items: center; justify-content: center; gap: 14px; padding: 8px 14px; background: rgba(7,12,17,0.92); border: 1px solid rgba(98,214,255,0.5); box-shadow: 0 6px 24px rgba(0,0,0,0.45); }
.rs-deploy-box.hidden { display: none; }
.rs-deploy { pointer-events: auto; display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 48px; min-width: 170px; padding: 10px 24px; background: rgba(98,214,255,0.22); border: 2px solid var(--you); color: #fff; font: inherit; font-size: 16px; letter-spacing: 0.22em; font-weight: 700; text-transform: uppercase; cursor: pointer; box-shadow: 0 0 18px rgba(98,214,255,0.32); -webkit-tap-highlight-color: transparent; }
.rs-deploy:hover:not(:disabled) { background: rgba(98,214,255,0.34); }
.rs-deploy:active:not(:disabled) { background: rgba(98,214,255,0.45); transform: scale(0.98); }
.rs-deploy:disabled, #tmRespawn.deploying .rs-deploy { background: rgba(98,214,255,0.12); border-color: rgba(98,214,255,0.45); color: #cbefff; box-shadow: none; cursor: default; }
.rs-key { padding: 1px 7px; font-size: var(--hud-min, 13px); letter-spacing: 0.14em; font-family: inherit; border: 1px solid rgba(255,255,255,0.45); background: rgba(255,255,255,0.1); color: #e8f6ff; border-radius: 3px; }
body.touch .rs-key { display: none; }
.rs-hold-left { font-size: var(--hud-min, 13px); letter-spacing: 0.12em; color: #c7d6e0; text-align: center; white-space: nowrap; }
.rs-hold-left.hidden { display: none; }
/* desktop: grid at the bottom, height-capped, so the spectated teammate stays visible in the middle */
.rs-pick { pointer-events: auto; margin-top: auto; width: 100%; max-height: 34vh; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 8px 12px 10px; background: rgba(7,10,14,0.86); border: 1px solid var(--line); }
/* the deploy bar keeps its room while hidden, so the tiles do not move under a click that starts the hold */
body:not(.touch) .rs-deploy-box.hidden { display: flex !important; visibility: hidden; }
#tmRespawn.plain .rs-deploy-box { display: none !important; }
/* a duel's next round, a fallen co-op player: the small card only; the picker is a sheet behind CHANGE WEAPON */
#tmRespawn.plain .rs-pick { display: none; }
#tmRespawn.plain .rs-tip, #tmRespawn.plain .rs-keys { display: none !important; }
body.coop-on:not(.touch) #tmRespawn.plain:not(.sheet) .rs-box { top: 206px; } /* under the wave strip and its last-chance line */
#tmRespawn.plain .rs-change, #tmRespawn.plain.sheet .rs-close { display: inline-flex; align-items: center; justify-content: center; }
#tmRespawn.plain.sheet .rs-card { display: none; }
#tmRespawn.plain.sheet .rs-pick { display: block; max-height: none; flex: 1 1 auto; margin-top: 0; }
.rs-pick > h4 { display: flex; align-items: center; gap: 10px; margin: 0 0 6px; font-size: var(--hud-min, 13px); letter-spacing: 0.26em; color: var(--dim); font-weight: 600; }
#tmRespawn .lp-fixed, #tmRespawn .lp-info { display: none; }
#tmRespawn .lp-tiles { grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); }
#tmRespawn .lp-tile { min-height: 56px; }
#tmRespawn .lp-cat { margin: 5px 0 3px; }
/* touch and short screens: compact card; the grid opens as a sheet from "Change weapon" */
/* desktop: the pointer is locked while dead, so the card carries a big key hint (src/respawn_keys.js) */
.rs-tip, .rs-keys { display: none; }
body:not(.touch) .rs-cur { flex-wrap: wrap; justify-content: center; gap: 12px; margin-top: 10px; font-size: 14px; color: #c7d6e0; }
body:not(.touch) .rs-cur b { font-size: 22px; color: #fff; letter-spacing: 0.1em; }
body:not(.touch) .rs-change { display: inline-flex; align-items: center; gap: 12px; min-height: 50px; padding: 7px 20px 7px 8px; background: rgba(98,214,255,0.2); border: 2px solid var(--you); font-size: 17px; letter-spacing: 0.16em; font-weight: 700; cursor: pointer; }
.rs-key-big { display: inline-block; min-width: 38px; padding: 0 9px; font-size: 24px; line-height: 32px; font-weight: 800; letter-spacing: 0; text-align: center; color: #fff; background: rgba(255,255,255,0.18); border: 2px solid #fff; border-bottom-width: 4px; border-radius: 6px; }
body:not(.touch) #tmRespawn.first:not(.held) .rs-change { animation: rspulse 0.9s ease-in-out infinite; }
body:not(.touch) #tmRespawn.first:not(.held) .rs-tip { display: block; margin-top: 8px; max-width: 520px; text-align: center; font-size: 14px; letter-spacing: 0.06em; color: #e8f6ff; text-transform: none; }
@keyframes rspulse { 0%, 100% { box-shadow: 0 0 6px 0 rgba(98,214,255,0.35); } 50% { box-shadow: 0 0 26px 6px rgba(98,214,255,0.75); } }
@media (prefers-reduced-motion: reduce) { body:not(.touch) #tmRespawn.first:not(.held) .rs-change { animation: none; box-shadow: 0 0 22px 4px rgba(98,214,255,0.6); } }
body:not(.touch) #tmRespawn.sheet .rs-pick { border-color: var(--you); box-shadow: 0 0 0 1px var(--you), 0 8px 30px rgba(0,0,0,0.5); }
body:not(.touch) #tmRespawn.sheet .rs-keys { display: inline; margin-left: auto; white-space: nowrap; font-size: var(--hud-min, 13px); letter-spacing: 0.1em; color: #cfeeff; text-transform: none; }
body:not(.touch) #tmRespawn.sheet .rs-close { display: inline-flex; align-items: center; justify-content: center; margin-left: 0; }
#tmRespawn .lp-tile:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
body.touch .rs-box { left: 12px; right: 384px; width: auto; transform: none; top: 92px; bottom: 8px; flex-direction: row; align-items: stretch; justify-content: space-between; gap: 12px; }
body.touch #tmRespawn.mirror .rs-box { flex-direction: row-reverse; }
body.touch .rs-main { align-items: flex-start; }
body.touch #tmRespawn.mirror .rs-main { align-items: flex-end; }
body.touch .rs-pick, body.touch .rs-cur { width: auto; }
body.touch .rs-pick { display: none; }
body.touch .rs-change, body.touch #tmRespawn.sheet .rs-close { display: inline-flex; align-items: center; justify-content: center; }
body.touch #tmRespawn.sheet .rs-card { display: none; }
body.touch #tmRespawn.sheet .rs-pick { display: block; width: 100%; max-height: none; flex: 1 1 auto; margin-top: 0; }
body.touch .rs-deploy-box { flex: 0 0 184px; align-self: flex-end; flex-direction: column; align-items: stretch; gap: 6px; margin-top: 0; padding: 10px; }
body.touch .rs-deploy { width: 100%; min-width: 0; min-height: 76px; padding: 12px 14px; font-size: 18px; }
body.touch #tmRespawn .lp-tile { min-height: 64px; }
body.touch .rs-watch { min-height: 48px; }
body.touch.tm-dead #tmFeed { display: none; }
body.tm-dead #touch .tb:not(.pause):not(.score) { opacity: 0.3; filter: grayscale(1); }
body.tm-dead.tm-hold #touch .tb:not(.pause):not(.score) { opacity: 0.14; }
body.tm-dead #touch .tb.on { background: rgba(10,14,18,0.42); border-color: rgba(255,255,255,0.3); }
@media (max-width: 900px), (max-height: 560px) {
  body.touch .rs-box { gap: 8px; }
  body.touch .rs-deploy-box { flex: 0 0 148px; padding: 8px; }
  body.touch .rs-deploy { min-height: 60px; padding: 10px 10px; font-size: 15px; letter-spacing: 0.16em; }
  body.touch .rs-hold-left { font-size: 11px; letter-spacing: 0.08em; }
}
@media (max-height: 560px) {
  .rs-box { top: 64px; bottom: 8px; }
  body.touch .rs-box { top: 76px; }
  .rs-card { padding: 6px 14px 8px; }
  .rs-head { display: flex; align-items: baseline; gap: 10px; }
  #tmRespawnN { font-size: 30px; }
  .rs-head small { font-size: 12px; }
  .rs-by { margin-top: 0; font-size: 12px; }
  .rs-watch, .rs-cur { margin-top: 4px; }
  .rs-watch { padding: 4px 12px; }
  .rs-pick { display: none; }
  .rs-change, #tmRespawn.sheet .rs-close { display: inline-flex; align-items: center; justify-content: center; }
  #tmRespawn.sheet .rs-card { display: none; }
  #tmRespawn.sheet .rs-pick { display: block; max-height: none; flex: 1 1 auto; margin-top: 0; padding: 6px 8px; }
  #tmRespawn .lp-tiles { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
}
/* end screen */
#tmEnd { overflow-y: auto; align-items: flex-start; padding: 3vh 0; }
#tmEnd .card { width: min(940px, 96vw); margin: auto; padding: 24px 28px; text-transform: uppercase; }
#tmEnd h2 { margin: 0; font-size: 52px; }
#tmEnd h2.win { color: var(--you); } #tmEnd h2.lose { color: var(--foe); } #tmEnd h2.draw { color: var(--ink); }
.te-score { display: flex; align-items: center; gap: 16px; margin: 6px 0 4px; font-size: 44px; font-weight: 700; letter-spacing: 0.08em; }
.te-score .t0 { color: var(--tm-blue); } .te-score .t1 { color: var(--tm-red); }
.te-score small { font-size: 13px; letter-spacing: 0.3em; color: var(--dim); font-weight: 600; }
.te-mvp { margin: 6px 0 14px; font-size: 14px; letter-spacing: 0.2em; color: var(--dim); display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.te-mvp b { color: #ffd34d; font-size: 18px; letter-spacing: 0.12em; }
.te-mvp .star { color: #ffd34d; font-size: 20px; }
.te-adapt { margin: 10px 0 4px; display: flex; gap: 12px; align-items: center; justify-content: center; flex-wrap: wrap; font-size: 14px; color: var(--dim); }
.te-adapt span { max-width: 36em; }
.te-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; margin-bottom: 18px; }
#tmEnd .tm-table td { font-size: 14px; }
#tmEnd .btns .cta:disabled { filter: grayscale(1) brightness(0.6); cursor: default; }
#tmEnd .btns button { min-height: 52px; }
@media (max-width: 760px) { .te-cols, .tb-cols { grid-template-columns: minmax(0, 1fr); } }
@media (max-height: 560px) {
  #tmEnd .card { padding: 14px 18px; }
  #tmEnd h2 { font-size: 34px; }
  .te-score { font-size: 30px; margin: 2px 0; }
  .te-mvp { margin: 2px 0 8px; }
  .te-cols { margin-bottom: 10px; }
  #tmEnd .tm-table td { padding: 3px 6px; font-size: 13px; }
  #tmEnd .tm-table th { padding: 4px 6px; }
  #tmBoard { padding: 10px 12px; }
  .tb-head { margin-bottom: 6px; } .tb-head b { font-size: 26px; }
  #tmBoard .tm-table td { padding: 3px 6px; font-size: 13px; }
  #tmBoard .tm-table th { padding: 4px 6px; }
  #tmTop { top: 8px; } .tt-row span { font-size: 30px; } #tmClock { font-size: 24px; }
}
/* touch layout: keep clear of the action buttons on the right and the pause / score buttons at the top */
body.touch #tmFeed { right: auto; left: 12px; top: 40px; align-items: flex-start; max-width: calc(50vw - 225px); }
body.touch .tf-line { border-left: 0; border-right: 2px solid rgba(255,255,255,0.25); }
/* landscape phone: the weapon label becomes an arrow so both names keep ~9 characters beside the top bar */
@media (max-width: 900px) {
  body.touch #tmFeed { max-width: calc(50vw - 212px); top: 38px; left: 8px; gap: 3px; }
  body.touch .tf-line { gap: 4px; padding: 3px 6px; font-size: 12px; letter-spacing: 0.03em; }
  body.touch .tf-line .w { display: none; }
  body.touch .tf-line .ar { display: inline; }
  body.touch .tf-line .n { gap: 3px; }
  body.touch .tf-line .n .tm-mk { width: 6px; height: 6px; }
  body.touch .tf-line .hs { width: 11px; height: 11px; border-width: 1.5px; }
  body.touch .tf-line .hs::after { left: 2px; top: 2px; width: 4px; height: 4px; }
}
body.touch #tmBoard { left: 12px; right: 384px; width: auto; transform: translateY(-50%); }
@media (max-width: 900px) { body.touch .tb-cols { grid-template-columns: minmax(0, 1fr); gap: 6px; } }
body.touch .tt-side { min-width: 104px; }
.tb.score { right: 74px; top: 16px; width: 56px; height: 44px; border-radius: 8px; font-size: 10px; letter-spacing: 0.1em; }
.tb.score.hidden { display: none; }
`;

export const injectTeamCss = (doc = document) => injectCss('tm-team-css', TEAM_CSS, doc);
