// Styles for the Key Bindings section inside Settings > Controls (start screen sheet + pause card).

const CSS = `
.kb-panel {
  grid-column: 1 / -1;
  width: 100%;
  margin-top: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--line, rgba(255,255,255,0.14));
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.kb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.kb-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink, #e9eef2);
}
.kb-reset-all {
  min-height: 36px;
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 13px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.22);
  color: var(--ink, #e9eef2);
}
.kb-reset-all:hover:not(:disabled) { background: rgba(255,255,255,0.14); }
.kb-reset-all:disabled { opacity: 0.4; cursor: default; }
.kb-status {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 14px;
  line-height: 1.35;
  background: rgba(11, 24, 34, 0.96);
  border: 1px solid rgba(98,214,255,0.45);
  color: #e9f7ff;
  backdrop-filter: blur(6px);
}
.kb-status.warn {
  background: rgba(42, 14, 12, 0.96);
  border-color: rgba(255,91,58,0.65);
  color: #ffdcd4;
}
.kb-status.swap {
  background: rgba(40, 30, 10, 0.96);
  border-color: rgba(255,196,74,0.6);
  color: #fff0c7;
}
.kb-status.listening {
  background: rgba(12, 36, 48, 0.98);
  border-color: var(--you, #62d6ff);
  color: #ffffff;
}
.kb-cancel {
  flex: none;
  min-height: 32px;
  padding: 4px 10px;
  border-radius: 5px;
  font-size: 13px;
  background: rgba(0,0,0,0.35);
  border: 1px solid rgba(255,255,255,0.3);
  color: #fff;
}
.kb-cancel:hover { background: rgba(255,255,255,0.16); }
.kb-groups {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.kb-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.kb-gtitle {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--you, #62d6ff);
  padding-bottom: 4px;
  border-bottom: 1px solid rgba(255,255,255,0.09);
}
.kb-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 5px 14px;
}
@container (min-width: 660px) {
  .kb-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.kb-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 6px;
  padding: 3px 0;
  border-bottom: 1px solid rgba(255,255,255,0.05);
}
.kb-act {
  font-size: 14px;
  line-height: 1.25;
  color: var(--ink, #e9eef2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kb-btn {
  min-width: 102px;
  min-height: 36px;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-align: center;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.22);
  color: var(--ink, #e9eef2);
  white-space: nowrap;
}
.kb-btn:hover { background: rgba(255,255,255,0.14); border-color: rgba(255,255,255,0.4); }
.kb-btn.custom {
  border-color: var(--you, #62d6ff);
  background: rgba(98,214,255,0.14);
  color: #ffffff;
}
.kb-btn.listening {
  border-color: var(--you, #62d6ff);
  box-shadow: 0 0 0 2px rgba(98,214,255,0.45);
  background: rgba(98,214,255,0.26);
  color: #ffffff;
}
.kb-btn.flash-swap {
  border-color: #ffc44a;
  background: rgba(255,196,74,0.22);
}
.kb-btn.flash-warn {
  border-color: var(--foe, #ff5b3a);
  background: rgba(255,91,58,0.24);
}
.kb-rst {
  min-width: 34px;
  min-height: 36px;
  padding: 0 6px;
  border-radius: 6px;
  font-size: 15px;
  line-height: 1;
  background: transparent;
  border: 1px solid rgba(255,255,255,0.16);
  color: var(--dim, #93a0aa);
}
.kb-rst:hover:not(:disabled) {
  color: #fff;
  background: rgba(255,255,255,0.12);
  border-color: rgba(255,255,255,0.35);
}
.kb-rst:disabled { opacity: 0.25; cursor: default; }
`;

export function injectKeybindCss(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || !d.head || d.getElementById('keybindCss')) return;
  const s = d.createElement('style');
  s.id = 'keybindCss';
  s.textContent = CSS;
  d.head.appendChild(s);
}
