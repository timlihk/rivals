// Styles of the loadout picker (src/loadout_picker.js), injected once so the component works in any
// container (main menu today, a respawn screen later). Uses the page's --you / --ink / --dim / --line.
const CSS = `
.lp { --lp-dmg: #ff6a4a; --lp-rate: #ffd34d; --lp-range: #62d6ff; --lp-mob: #7be07b; text-transform: uppercase; }
.lp-cat { margin: 10px 0 5px; font-size: 10px; letter-spacing: 0.3em; color: var(--dim); }
.lp-cat:first-child { margin-top: 0; }
.lp-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 6px; }
.lp-tile { position: relative; display: flex; flex-direction: column; align-items: stretch; min-width: 0; min-height: 64px; padding: 4px 6px 6px;
  background: rgba(255,255,255,0.045); border: 1px solid var(--line); color: var(--ink); text-align: center; font: inherit;
  text-transform: uppercase; cursor: pointer; transition: background 0.12s, border-color 0.12s, box-shadow 0.12s; -webkit-tap-highlight-color: transparent; }
.lp-tile:hover { background: rgba(255,255,255,0.1); }
.lp-tile.on { border-color: var(--you); background: rgba(98,214,255,0.17); box-shadow: 0 0 0 1px var(--you), 0 0 14px rgba(98,214,255,0.35); }
.lp-tile.on::after { content: ''; position: absolute; right: 4px; top: 4px; width: 14px; height: 14px; border-radius: 50%;
  background: var(--you) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14'%3E%3Cpath d='M3.5 7.2l2.3 2.3 4.7-5' fill='none' stroke='%2306131a' stroke-width='2'/%3E%3C/svg%3E") center/14px no-repeat; }
.lp-pic { display: block; width: 100%; aspect-ratio: 2.4; position: relative; background: radial-gradient(ellipse at 50% 55%, rgba(200,225,255,0.10), rgba(200,225,255,0) 70%); }
.lp-pic img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; -webkit-user-drag: none; }
.lp-pic.wait::before { content: ''; position: absolute; left: 18%; right: 18%; top: 44%; height: 12%; border-radius: 3px; background: rgba(255,255,255,0.08); animation: lpw 1.1s ease-in-out infinite alternate; }
@keyframes lpw { from { opacity: 0.35; } to { opacity: 1; } }
.lp-tile.nopic .lp-pic { display: none; }
.lp-tile.nopic { justify-content: center; }
.lp-tile.nopic .lp-name { font-size: 12px; }
.lp-name { display: block; margin-top: 2px; font-size: 11px; letter-spacing: 0.1em; line-height: 1.2; overflow-wrap: anywhere; }
.lp-meters { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; margin-top: 4px; }
.lp-meters i { display: block; height: 3px; background: rgba(255,255,255,0.12); position: relative; }
.lp-meters i::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: var(--v); background: var(--c); }
.lp-tag { display: inline-flex; align-items: center; gap: 4px; padding: 1px 5px 1px 4px; font-size: 9px; letter-spacing: 0.12em; font-weight: 700; color: #071015; background: var(--tc); border-radius: 2px; line-height: 14px; }
.lp-tag s { display: inline-flex; align-items: flex-end; gap: 1px; height: 9px; text-decoration: none; }
.lp-tag s b { display: block; width: 2px; background: currentColor; opacity: 0.25; }
.lp-tag s b.f { opacity: 1; }
.lp-tile .lp-tag { position: absolute; left: 4px; top: 4px; font-size: 8px; padding: 0 4px 0 3px; line-height: 12px; }
.lp-tag.close { --tc: #ff9a4a; } .lp-tag.mid { --tc: #ffd34d; } .lp-tag.long { --tc: #62d6ff; }
.lp-info { display: grid; grid-template-columns: minmax(150px, 0.9fr) 1fr; gap: 6px 14px; align-items: center; margin-top: 8px; padding: 10px 12px; border: 1px solid var(--you); background: rgba(98,214,255,0.08); }
.lp-big { position: relative; aspect-ratio: 2.4; width: 100%; }
.lp-big img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.lp-big.nopic { display: none; }
.lp-info.nopic { grid-template-columns: 1fr; }
.lp-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.lp-head b { font-size: 15px; letter-spacing: 0.12em; font-weight: 700; }
.lp-head em { padding: 1px 6px; font-style: normal; font-size: 9px; letter-spacing: 0.16em; border: 1px solid var(--line); color: var(--dim); }
.lp-desc { display: block; margin-top: 4px; font-size: 11px; letter-spacing: 0.06em; color: var(--dim); text-transform: none; line-height: 1.35; }
.lp-stats { display: grid; grid-template-columns: repeat(2, auto 1fr); gap: 5px 8px; margin-top: 7px; align-items: center; }
.lp-stats svg { width: 16px; height: 16px; display: block; }
.lp-pips { display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px; min-width: 50px; }
.lp-pips i { height: 7px; background: rgba(255,255,255,0.13); border-radius: 1px; }
.lp-pips i.f { background: var(--c); }
.lp-fixed { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 8px; }
.lp-chip { display: grid; grid-template-columns: 64px 1fr; align-items: center; gap: 6px; padding: 4px 8px 4px 4px; border: 1px dashed var(--line); min-width: 0; }
.lp-chip .lp-pic { aspect-ratio: 2; }
.lp-credits { color: var(--dim); font-size: 12px; line-height: 1.5; }
.lp-credits summary { cursor: pointer; padding: 8px 0; }
.lp-credits a { color: var(--ink); }
.lp-chip.nopic { grid-template-columns: 1fr; }
.lp-chip.nopic .lp-pic { display: none; }
.lp-chip small { display: block; font-size: 8px; letter-spacing: 0.2em; color: var(--dim); }
.lp-chip b { display: block; font-size: 10px; letter-spacing: 0.08em; font-weight: 600; color: var(--ink); line-height: 1.2; overflow-wrap: anywhere; }
@media (max-width: 520px) {
  .lp-tiles { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
  .lp-info { grid-template-columns: 1fr; }
  .lp-big { max-width: 300px; margin: 0 auto; }
  .lp-fixed { grid-template-columns: 1fr; }
}
@media (max-height: 500px) {
  .lp-tiles { grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); }
  .lp-info { grid-template-columns: minmax(130px, 0.8fr) 1fr; padding: 8px 10px; }
}
`;

export function injectLoadoutCss(doc = document) {
  if (doc.getElementById('lp-css')) return;
  const s = doc.createElement('style');
  s.id = 'lp-css';
  s.textContent = CSS;
  doc.head.appendChild(s);
}
