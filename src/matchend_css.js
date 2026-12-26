// Styles for the unified match-end summary screen (#end and #tmEnd when .me-enhanced is active).
// Designed to fit cleanly on 1024x768 tablets and desktop viewports in both English and Chinese.
import { injectCss } from './hud_dom.js';

export const MATCHEND_CSS = `
#end.me-enhanced, #tmEnd.me-enhanced { overflow-y: auto; align-items: flex-start; padding: calc(12px + var(--ui-top, 0px)) calc(12px + var(--ui-right, 0px)) calc(12px + var(--ui-bottom, 0px)) calc(12px + var(--ui-left, 0px)); }
#end.me-enhanced .card, #tmEnd.me-enhanced .card {
  width: min(980px, 96vw); max-width: 100%; max-height: none; overflow: visible;
  margin: auto; padding: 18px 22px 20px; background: rgba(9, 14, 20, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 10px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65); text-transform: none;
}
/* Hide legacy duplicated summary blocks while keeping DOM nodes intact for tests/tools */
.me-enhanced .grid4, .me-enhanced .te-cols, .me-enhanced .te-mvp, .me-enhanced .kc-sum,
#end.me-enhanced .score, #end.me-enhanced #endSub, #tmEnd.me-enhanced .te-score { display: none !important; }
#end.me-enhanced #endTitle, #tmEnd.me-enhanced #tmEndTitle { display: none !important; }

.me-root { display: flex; flex-direction: column; gap: 12px; color: var(--ink); font: inherit; }

/* Header: result headline + mode badge on left, match score on right */
.me-head {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
  padding-bottom: 10px; border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}
.me-head-left { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.me-head-top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.me-title { margin: 0; font-size: 38px; line-height: 1.05; font-weight: 700; letter-spacing: 0.08em; }
.me-title.win { color: var(--you); }
.me-title.lose { color: var(--foe); }
.me-title.draw { color: var(--ink); }
.me-mode {
  padding: 3px 9px; border-radius: 999px; font-size: 13px; font-weight: 600; letter-spacing: 0.06em;
  color: #c7d9e6; background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.16);
}
.me-sub { font-size: 14px; color: var(--dim); letter-spacing: 0.03em; }
.me-score {
  display: flex; align-items: baseline; gap: 10px; font-variant-numeric: tabular-nums;
  padding: 6px 14px; border-radius: 8px; background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.1);
}
.me-score small { font-size: 13px; letter-spacing: 0.08em; color: var(--dim); font-weight: 600; }
.me-score b { font-size: 36px; line-height: 1; font-weight: 700; }
.me-score .s0 { color: var(--tm-blue, var(--you)); }
.me-score .s1 { color: var(--tm-red, var(--foe)); }
.me-score .s1.pts { color: #ffd34d; }
.me-score .sep { font-size: 26px; color: var(--dim); }

/* Personal-best highlight bar */
.me-pb {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 9px 13px; border-radius: 8px; border: 1px solid rgba(98, 214, 255, 0.34);
  background: linear-gradient(90deg, rgba(98, 214, 255, 0.14), rgba(98, 214, 255, 0.04));
  font-size: 14px; line-height: 1.35;
}
.me-pb.new_pb {
  border-color: rgba(255, 211, 77, 0.6);
  background: linear-gradient(90deg, rgba(255, 211, 77, 0.18), rgba(255, 211, 77, 0.05));
}
.me-pb.tied_pb {
  border-color: rgba(132, 232, 168, 0.48);
  background: linear-gradient(90deg, rgba(132, 232, 168, 0.14), rgba(132, 232, 168, 0.04));
}
.me-pb-ic { width: 18px; height: 18px; flex: none; color: var(--you); display: inline-flex; }
.me-pb.new_pb .me-pb-ic { color: #ffd34d; }
.me-pb.tied_pb .me-pb-ic { color: #84e8a8; }
.me-pb-badge {
  padding: 2px 8px; border-radius: 4px; font-size: 13px; font-weight: 700; letter-spacing: 0.04em;
  background: rgba(98, 214, 255, 0.22); color: #dff7ff; flex: none;
}
.me-pb.new_pb .me-pb-badge { background: rgba(255, 211, 77, 0.24); color: #ffe799; }
.me-pb.tied_pb .me-pb-badge { background: rgba(132, 232, 168, 0.22); color: #c7f7d8; }
.me-pb-txt { color: #edf4f8; font-weight: 500; min-width: 0; }

/* Section label */
.me-sec {
  display: flex; align-items: center; gap: 10px;
  font-size: 13px; font-weight: 700; letter-spacing: 0.1em; color: var(--dim);
}
.me-sec::after { content: ''; flex: 1; height: 1px; background: rgba(255, 255, 255, 0.1); }

/* Awards strip */
.me-awards {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;
}
.me-awards.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.me-aw {
  display: flex; align-items: flex-start; gap: 9px; padding: 9px 11px; border-radius: 8px;
  background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.11); min-width: 0;
}
.me-aw.me { border-color: rgba(98, 214, 255, 0.55); background: rgba(98, 214, 255, 0.09); }
.me-aw.enc { border-color: rgba(132, 232, 168, 0.42); background: rgba(132, 232, 168, 0.08); }
.me-aw-ic {
  width: 30px; height: 30px; flex: none; border-radius: 7px; display: grid; place-items: center;
  background: rgba(255, 211, 77, 0.14); color: #ffd34d;
}
.me-aw.enc .me-aw-ic { background: rgba(132, 232, 168, 0.16); color: #84e8a8; }
.me-aw-ic svg { width: 18px; height: 18px; display: block; }
.me-aw-body { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
.me-aw-title { font-size: 13px; font-weight: 700; color: #fff; line-height: 1.2; }
.me-aw-who { display: flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 600; min-width: 0; }
.me-aw-who span.nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.me-aw-who.t0 span.nm { color: var(--tm-blue, var(--you)); }
.me-aw-who.t1 span.nm { color: var(--tm-red, var(--foe)); }
.me-aw-proof { font-size: 13px; color: #b9c7d2; line-height: 1.25; }

/* Scoreboard table */
.me-board-wrap { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(5, 8, 12, 0.55); }
.me-board { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; min-width: 660px; }
.me-board.hold { min-width: 780px; }
.me-board th {
  padding: 7px 7px; font-size: 13px; font-weight: 700; letter-spacing: 0.04em; color: #a7b6c2;
  text-align: right; background: rgba(255, 255, 255, 0.04); border-bottom: 1px solid rgba(255, 255, 255, 0.12); white-space: nowrap;
}
.me-board th:first-child { text-align: left; padding-left: 12px; }
.me-board td {
  padding: 6px 7px; font-size: 14px; text-align: right; color: #e4ecf2;
  border-top: 1px solid rgba(255, 255, 255, 0.06); white-space: nowrap;
}
.me-board td:first-child { text-align: left; padding-left: 12px; font-weight: 600; max-width: 210px; overflow: hidden; text-overflow: ellipsis; }
.me-board tr.me td { background: rgba(98, 214, 255, 0.13); color: #fff; }
.me-board tr.me td:first-child { box-shadow: inset 3px 0 0 var(--you); }
.me-board tr.team-band td {
  padding: 5px 12px; text-align: left; font-size: 13px; font-weight: 700; letter-spacing: 0.08em;
  background: rgba(255, 255, 255, 0.04); border-top: 1px solid rgba(255, 255, 255, 0.12);
}
.me-board tr.team-band.t0 td { color: var(--tm-blue, var(--you)); border-left: 3px solid var(--tm-blue, var(--you)); }
.me-board tr.team-band.t1 td { color: var(--tm-red, var(--foe)); border-left: 3px solid var(--tm-red, var(--foe)); }
.me-board td.num-hi { color: #fff; font-weight: 700; }
.me-tag {
  display: inline-block; margin-left: 5px; padding: 0 5px; border-radius: 3px;
  font-size: 13px; line-height: 1.2; font-weight: 700; letter-spacing: 0.04em; vertical-align: 0;
  color: #b7c5d0; border: 1px solid rgba(255, 255, 255, 0.2); background: rgba(255, 255, 255, 0.05);
}
.me-tag.you { color: #04131a; background: var(--you); border-color: var(--you); }
.me-mvp-star { margin-left: 5px; color: #ffd34d; font-size: 13px; }
.me-aw-dots { display: inline-flex; gap: 3px; margin-left: 5px; vertical-align: middle; }
.me-aw-dot { width: 7px; height: 7px; border-radius: 50%; background: #ffd34d; display: inline-block; }
.me-aw-dot.enc { background: #84e8a8; }

/* Medal chips */
.me-medals { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.me-medals-lbl { font-size: 13px; font-weight: 700; color: var(--dim); margin-right: 4px; }
.me-chip {
  padding: 3px 8px; border-radius: 4px; font-size: 13px; font-weight: 700;
  color: #ffd34d; background: rgba(255, 211, 77, 0.1); border: 1px solid rgba(255, 211, 77, 0.3);
}

/* Action bar: one obvious Play Again CTA */
.me-enhanced .btns { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 14px; }
.me-enhanced .btns .cta {
  flex: 2.2 1 240px; margin: 0; min-height: 54px; padding: 12px 24px; border-radius: 8px;
  font-size: 19px; font-weight: 700; letter-spacing: 0.12em; text-transform: none;
  color: #04131a; background: var(--you); box-shadow: 0 0 22px rgba(98, 214, 255, 0.34);
}
.me-enhanced .btns .cta:hover:not(:disabled) { filter: brightness(1.1); }
.me-enhanced .btns .cta:focus-visible, .me-enhanced .btns .ghost:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.me-enhanced .btns .cta:disabled { filter: grayscale(0.85) brightness(0.65); box-shadow: none; cursor: default; }
.me-enhanced .btns .ghost {
  flex: 1 1 130px; min-height: 54px; padding: 10px 16px; border-radius: 8px;
  font-size: 15px; font-weight: 600; letter-spacing: 0.06em; text-transform: none;
}
/* the page's own '#end button { min-height: 44px }' outranks class rules: the id keeps the tap size */
:is(#end, #tmEnd).me-enhanced .btns button { min-height: 54px; }

/* 1024x768 tablet and 1280x720 desktop tuning: keep full 4v4 + CTA above the fold */
@media (max-width: 1060px), (max-height: 780px) {
  #end.me-enhanced, #tmEnd.me-enhanced { padding: calc(8px + var(--ui-top, 0px)) calc(10px + var(--ui-right, 0px)) calc(8px + var(--ui-bottom, 0px)) calc(10px + var(--ui-left, 0px)); }
  #end.me-enhanced .card, #tmEnd.me-enhanced .card { padding: 12px 16px 14px; }
  .me-root { gap: 8px; }
  .me-head { padding-bottom: 7px; }
  .me-title { font-size: 30px; }
  .me-score { padding: 4px 12px; }
  .me-score b { font-size: 28px; }
  .me-pb { padding: 7px 11px; font-size: 13px; }
  .me-awards { gap: 6px; }
  .me-aw { padding: 7px 9px; gap: 7px; }
  .me-aw-ic { width: 26px; height: 26px; }
  .me-aw-ic svg { width: 15px; height: 15px; }
  .me-board th { padding: 5px 5px; }
  .me-board td { padding: 4px 5px; font-size: 13px; }
  .me-board tr.team-band td { padding: 3px 9px; }
  .me-board th:first-child, .me-board td:first-child { padding-left: 9px; }
  .me-enhanced .btns { margin-top: 10px; }
  .me-enhanced .btns .cta, .me-enhanced .btns .ghost { min-height: 48px; padding: 9px 18px; }
  .me-enhanced .btns .cta { font-size: 17px; }
  :is(#end, #tmEnd).me-enhanced .btns button { min-height: 48px; }
}
/* A room of 2 v 2 or more (.me-many: more than three rows) on a window up to 960 px high: the six award tiles go to two lines
   each and the table rows close up, so the title, every row and Play again are on screen together at 1280x720
   and on a 1024x768 tablet. Line heights are set in px: Chinese glyphs otherwise make every row taller. */
@media (max-height: 960px) {
  #end.me-enhanced .card:has(.me-many), #tmEnd.me-enhanced .card:has(.me-many) { padding-top: 8px; }
  .me-many { gap: 6px; }
  .me-many .me-head { padding-bottom: 4px; }
  .me-many .me-title { font-size: 26px; line-height: 28px; }
  .me-many .me-score { padding: 2px 12px; }
  .me-many .me-score b { font-size: 24px; }
  .me-many .me-pb { padding: 3px 10px; line-height: 18px; }
  .me-many .me-career { gap: 5px; padding: 6px 12px; }
  .me-many .me-sec { line-height: 14px; }
  .me-many .me-awards { gap: 5px; }
  .me-many .me-aw { padding: 4px 8px; align-items: center; }
  .me-many .me-aw-ic { width: 24px; height: 24px; }
  .me-many .me-aw-body { flex-direction: row; flex-wrap: wrap; align-items: baseline; gap: 0 8px; }
  .me-many .me-aw-title, .me-many .me-aw-who, .me-many .me-aw-proof { line-height: 17px; }
  .me-many .me-aw-who { flex: 1 1 0; }
  .me-many .me-aw-proof { flex: 0 0 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .me-many .me-board th { padding: 2px 5px; line-height: 17px; }
  .me-many .me-board td { padding: 1px 5px; line-height: 19px; }
  .me-many .me-board tr.team-band td { padding: 0 9px; line-height: 17px; }
  .me-many .me-medals { gap: 4px; }
  .me-many .me-chip { padding: 0 8px; line-height: 18px; }
  .me-enhanced .card:has(.me-many) .btns { margin-top: 6px; }
}
@media (max-width: 760px) {
  .me-awards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .me-title { font-size: 28px; }
  .me-score b { font-size: 26px; }
}
@media (max-width: 520px) {
  .me-awards { grid-template-columns: minmax(0, 1fr); }
}
`;

export const injectMatchendCss = (doc = document) => injectCss('matchend-css', MATCHEND_CSS, doc);
