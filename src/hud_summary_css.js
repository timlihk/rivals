// End-of-match summary strip. Same typeface as the HUD (inherited). No images.

const CSS = `
.kc-sum { margin: 8px 0 12px; text-align: left; text-transform: uppercase; font: inherit; }
.kc-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px 8px; }
.kc-stats div { min-width: 0; }
.kc-stats b { display: block; font-size: 18px; font-weight: 700; letter-spacing: 0.02em; line-height: 1.1; }
.kc-stats small { display: block; margin-top: 2px; color: var(--dim); font-size: 10px; letter-spacing: 0.14em; }
.kc-medals { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; min-height: 22px; }
.kc-chip { border: 1px solid var(--line); background: rgba(255, 211, 77, 0.08); color: #ffd34d; padding: 3px 6px; font-size: 11px; letter-spacing: 0.12em; font-weight: 700; }
.kc-none { color: var(--dim); font-size: 11px; letter-spacing: 0.14em; }
.kc-mvp { margin-top: 8px; font-size: 13px; letter-spacing: 0.08em; color: var(--dim); }
.kc-mvp b { color: #ffd34d; letter-spacing: 0.1em; font-weight: 700; }
.kc-hold-score { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.kc-hold-score b { font-size: 22px; letter-spacing: 0.04em; color: #fff; }
.kc-hold-score small { color: var(--dim); letter-spacing: 0.16em; font-size: 11px; }
#tmEnd .tm-table.hold th { letter-spacing: 0.04em; padding-left: 2px; padding-right: 2px; }
#tmEnd .tm-table.hold col.c { width: 36px; }
#tmEnd .tm-table.hold col.tw { width: 48px; }
#tmEnd .tm-table.hold td { letter-spacing: 0.02em; }
@media (max-width: 760px), (max-height: 420px) {
  .kc-sum { margin: 4px 0 8px; }
  .kc-stats { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
  .kc-stats b { font-size: 15px; }
  .kc-hold-score b { font-size: 18px; }
  #tmEnd .tm-table.hold col.c { width: 32px; }
  #tmEnd .tm-table.hold col.tw { width: 44px; }
}
`;

export function injectSummaryCss(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || d.getElementById('kc-sum-css')) return;
  const s = d.createElement('style');
  s.id = 'kc-sum-css';
  s.textContent = CSS;
  (d.head || d.documentElement).appendChild(s);
}
