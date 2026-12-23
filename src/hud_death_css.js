// Styles of the death card's "how you died" block (src/hud_death.js): inside the team respawn card and,
// in a duel, under the round-end banner. Compact on short screens (phones in landscape).
export const DEATH_CSS = `
.dc { display: flex; align-items: center; gap: 12px; margin-top: 8px; text-transform: none; text-align: left; max-width: 100%; }
.dc.hidden { display: none; }
.dc-dial { position: relative; flex: none; width: 52px; height: 52px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.55); background: rgba(0,0,0,0.35); }
.dc-you { position: absolute; left: 50%; top: 50%; width: 0; height: 0; transform: translate(-50%, -60%);
  border-left: 7px solid transparent; border-right: 7px solid transparent; border-bottom: 13px solid var(--tm-blue, #62d6ff); }
.dc-arrow { position: absolute; inset: -2px; }
.dc-arrow::before { content: ''; position: absolute; left: 50%; top: -5px; transform: translateX(-50%);
  border-left: 9px solid transparent; border-right: 9px solid transparent; border-top: 16px solid #ff4b3e;
  filter: drop-shadow(0 0 4px rgba(255,60,40,0.9)); }
.dc-txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dc-dir { font-size: 18px; font-weight: 700; letter-spacing: 0.04em; color: #fff; white-space: nowrap; }
.dc-line { font-size: 14px; letter-spacing: 0.04em; color: #d5dde3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dc-duel { position: fixed; left: 50%; top: calc(23% + 120px); transform: translateX(-50%); z-index: 12; pointer-events: none;
  padding: 8px 16px; background: rgba(6,9,12,0.78); border: 1px solid rgba(255,255,255,0.18); max-width: calc(100vw - 32px); }
body.touch .dc-duel { top: calc(23% + 100px); }
@media (max-height: 560px) {
  .dc { gap: 8px; margin-top: 4px; }
  .dc-dial { width: 36px; height: 36px; }
  .dc-you { border-left-width: 5px; border-right-width: 5px; border-bottom-width: 9px; }
  .dc-arrow::before { top: -4px; border-left-width: 6px; border-right-width: 6px; border-top-width: 11px; }
  .dc-dir { font-size: 14px; }
  .dc-line { font-size: 12px; }
  .dc-duel { top: calc(23% + 78px); padding: 5px 10px; }
  body.touch .dc-duel { max-width: 250px; }
  body.touch .dc-duel .dc-line { white-space: normal; }
}
`;
