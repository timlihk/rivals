// The kill replay's frame: letterbox bars, a cool tint and a pulsing REPLAY label so it can
// never be taken for live play, the caption (killer, weapon, distance) and the skip hint, which is also a
// button for touch. Plain DOM over the canvas: no render pass. While it shows, body.kc-on hides the respawn
// card, the name tags and minimap of the live soldiers (their places are not the replay's) and the victim's own
// HUD (health, ammo, weapons, damage tint), and the live fight's HUD events (kill feed and callouts, medals,
// the score bar, Hold calls), so only the killer's view is left. On touch a tap anywhere skips it (onTap; the
// context button of feat/touchslot will call the same Killcam.skip).
import { t, tx } from './menu_text.js';

const CSS = `
#kcView { position: fixed; inset: 0; z-index: 14; pointer-events: none; font-family: inherit; color: #fff; }
#kcView.hidden { display: none; }
#kcView .kc-tint { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(40,70,110,0) 45%, rgba(10,20,40,0.55) 100%), rgba(60,90,130,0.12); }
#kcView .kc-bar { position: absolute; left: 0; right: 0; height: 9vh; min-height: 44px; background: rgba(0,0,0,0.82); display: flex; align-items: center; padding: 0 max(16px, 3vw); box-sizing: border-box; gap: 16px; }
#kcView .kc-top { top: 0; }
#kcView .kc-bot { bottom: 0; justify-content: space-between; }
#kcView .kc-label { font-weight: 800; letter-spacing: 0.22em; font-size: 20px; display: flex; align-items: center; gap: 10px; }
#kcView .kc-dot { width: 12px; height: 12px; border-radius: 50%; background: #ff3b30; animation: kcPulse 1s ease-in-out infinite; }
@keyframes kcPulse { 50% { opacity: 0.25; } }
#kcView .kc-cap { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
#kcView .kc-by { font-size: 20px; font-weight: 700; letter-spacing: 0.04em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#kcView .kc-what { font-size: 15px; color: #cfd8df; letter-spacing: 0.06em; white-space: nowrap; }
#kcView .kc-skip { pointer-events: auto; flex: none; font: inherit; font-size: 15px; letter-spacing: 0.06em; color: #fff; background: rgba(255,255,255,0.12);
  border: 1px solid rgba(255,255,255,0.4); border-radius: 6px; padding: 8px 14px; cursor: pointer; }
#kcView .kc-frame { position: absolute; left: 10px; right: 10px; top: calc(max(9vh, 44px) + 8px); bottom: calc(max(9vh, 44px) + 8px); border: 2px solid rgba(255,255,255,0.28); border-radius: 4px; }
body.kc-on #tmRespawn, body.kc-on #tmTags, body.kc-on #crosshair, body.kc-on #hurt, body.kc-on #lowhp, body.kc-on #scope,
body.kc-on #hitmarker, body.kc-on #dmgdir, body.kc-on #nums, body.kc-on #bl, body.kc-on #br, body.kc-on #seek, body.kc-on #minimap,
body.kc-on #fragCue, body.kc-on #reload, body.kc-on #tmFeed, body.kc-on #tmTop, body.kc-on #medalBanner, body.kc-on #holdCall,
body.kc-on #holdHud, body.kc-on #holdBadges, body.kc-on #teamStatus, body.kc-on #tmProtect, body.kc-on #voCap, body.kc-on #ctfHud,
body.kc-on #ctfFlags, body.kc-on #ctfWave, body.kc-on #ctfCarry, body.kc-on #ctfCall, body.kc-on #ksHud, body.kc-on #ksWarn,
body.kc-on #ksHint, body.kc-on #ksNote, body.kc-on #top, body.kc-on #deathCard, body.kc-on #specHud { visibility: hidden !important; } /* #top, #deathCard: the duel's score bar and death card; #specHud: the victim's own gadget status (SMALL 8s) */
@media (max-height: 560px) {
  #kcView .kc-label { font-size: 15px; } #kcView .kc-by { font-size: 15px; } #kcView .kc-what { font-size: 12px; }
  #kcView .kc-skip { font-size: 12px; padding: 6px 10px; }
}
`;

let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.appendChild(s);
}

const div = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text) d.textContent = text; return d; };

export class KillcamHud {
  constructor(onSkip, onTap) {
    this.onSkip = onSkip; this.onTap = onTap; this.el = null; this.shown = false; this.tapping = false;
    // a touch anywhere while the replay shows (capture: before the game's own touch handling, which still runs)
    this._tap = (e) => { if (e.pointerType === 'touch' && this.onTap) this.onTap(); };
  }

  _build() {
    style();
    const el = div('hidden'); el.id = 'kcView';
    const top = div('kc-bar kc-top'), bot = div('kc-bar kc-bot');
    const label = div('kc-label'), word = document.createElement('span');
    tx(word, 'kcLabel'); // built once: re-labelled when the language changes (src/i18n.js)
    label.append(div('kc-dot'), word);
    top.append(label);
    const cap = div('kc-cap');
    this.by = div('kc-by'); this.what = div('kc-what');
    cap.append(this.by, this.what);
    this.skip = document.createElement('button');
    this.skip.type = 'button'; this.skip.className = 'kc-skip'; this.skip.id = 'kcSkip';
    const skip = (e) => { e.preventDefault(); e.stopPropagation(); if (this.onSkip) this.onSkip(); };
    this.skip.addEventListener('click', skip);
    this.skip.addEventListener('touchend', skip);
    bot.append(cap, this.skip);
    el.append(div('kc-tint'), div('kc-frame'), top, bot);
    (document.getElementById('hud') || document.body).appendChild(el);
    this.el = el;
  }

  // o: { name, weapon (shown name), dist (m or null), touch, key (the jump key's name: the skip), any (any key skips) }
  show(o) {
    if (typeof document === 'undefined') return;
    if (!this.el) this._build();
    this.by.textContent = t('kcBy', { name: o.name || '?' });
    this.what.textContent = [o.weapon, Number.isFinite(o.dist) ? t('kcDist', { n: Math.round(o.dist) }) : ''].filter(Boolean).join('  ·  ');
    this.skip.textContent = o.touch ? t('kcSkipTouch') : o.any ? t('kcSkipAny') : t('kcSkip', { k: o.key || 'Space' }); // any: the duel's replay, any key skips
    this.el.classList.remove('hidden');
    document.body.classList.add('kc-on');
    this.shown = true;
    if (o.touch && !this.tapping) { this.tapping = true; window.addEventListener('pointerdown', this._tap, true); }
  }

  hide() {
    if (!this.shown) return;
    this.shown = false;
    if (this.el) this.el.classList.add('hidden');
    document.body.classList.remove('kc-on');
    if (this.tapping) { this.tapping = false; window.removeEventListener('pointerdown', this._tap, true); }
  }
}

// the host's switch in the team lobby (src/hud_lobby_settings.js): a full-width checkbox row, on by default
// label: a text key (re-labelled when the language changes)
export function lobbyCheck(grid, id, label, onChange) {
  const row = document.createElement('label'), box = document.createElement('input'), span = document.createElement('span');
  row.className = 'lb-chk'; row.style.gridColumn = '1 / -1';
  box.type = 'checkbox'; box.id = id; box.checked = true;
  tx(span, label);
  row.append(box, span);
  grid.appendChild(row);
  box.addEventListener('change', () => onChange(box.checked));
  return box;
}
