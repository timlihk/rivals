// The kill replay's markers: a thin bracket with YOU (你) on the victim for the whole replay, and
// the killer's name over the shooter whenever the shooter is in the picture (the view from a drone, a moved
// close-up camera). DOM over the canvas, so posts, stalls and haze can never hide them; placed every replay frame
// by projecting the recorded positions with the replay camera. No allocation per frame beyond the style strings.
import * as THREE from 'three';
import { t } from './menu_text.js';
import { KILLCAM } from './config_killcam.js';

const CSS = `
#kcView .kc-mark { position: absolute; left: 0; top: 0; display: none; will-change: transform; }
#kcView .kc-mark.on { display: block; }
#kcView .kc-brk { position: absolute; inset: 0; }
#kcView .kc-brk i { position: absolute; width: 28%; height: 18%; border: 0 solid #ffd23f; filter: drop-shadow(0 0 2px rgba(0,0,0,0.9)); }
#kcView .kc-brk i:nth-child(1) { left: 0; top: 0; border-left-width: 2px; border-top-width: 2px; }
#kcView .kc-brk i:nth-child(2) { right: 0; top: 0; border-right-width: 2px; border-top-width: 2px; }
#kcView .kc-brk i:nth-child(3) { left: 0; bottom: 0; border-left-width: 2px; border-bottom-width: 2px; }
#kcView .kc-brk i:nth-child(4) { right: 0; bottom: 0; border-right-width: 2px; border-bottom-width: 2px; }
#kcView .kc-tag { position: absolute; left: 50%; bottom: 100%; transform: translate(-50%, -4px); white-space: nowrap;
  font-size: 14px; font-weight: 800; letter-spacing: 0.12em; padding: 1px 6px; border-radius: 3px; }
#kcView .kc-you .kc-tag { color: #111; background: #ffd23f; }
#kcView .kc-foe .kc-tag { color: #fff; background: rgba(200,40,40,0.9); letter-spacing: 0.04em; }
`;

let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.appendChild(s);
}

function mark(cls, bracket) {
  const el = document.createElement('div');
  el.className = 'kc-mark ' + cls;
  if (bracket) { const b = document.createElement('div'); b.className = 'kc-brk'; for (let i = 0; i < 4; i++) b.appendChild(document.createElement('i')); el.appendChild(b); }
  const tag = document.createElement('div'); tag.className = 'kc-tag'; el.appendChild(tag);
  return { el, tag, on: false };
}

export class KillcamMarks {
  constructor(cfg = KILLCAM) {
    this.cfg = cfg; this.you = null; this.foe = null;
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._lim = 0.8;
  }

  // into the replay's frame (#kcView), with the killer's name
  show(parent, killerName) {
    if (!parent) return;
    style();
    if (!this.you) { this.you = mark('kc-you', true); this.foe = mark('kc-foe', false); }
    if (this.you.el.parentNode !== parent) parent.append(this.you.el, this.foe.el);
    this.you.tag.textContent = t('kcYou');
    this.foe.tag.textContent = killerName || '';
  }

  hide() { this._set(this.you, false); this._set(this.foe, false); }

  _set(m, on) { if (m && m.on !== on) { m.on = on; m.el.classList.toggle('on', on); } }

  // cam: the replay camera, its pose and fov already set; v: the victim's feet { x, y, z }; fallen: lying down;
  // k: the shooter's feet or null when the view is the shooter's own eye
  place(cam, v, fallen, k) {
    if (!this.you) return;
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const w = innerWidth, h = innerHeight, cfg = this.cfg;
    // the picture between the letterbox bars (src/killcam_hud.js: max(9vh, 44px) each, the frame 8 px inside),
    // less the tag's height above a head: a mark is shown only where all of it can be seen
    this._lim = 1 - 2 * (Math.max(0.09 * h, 44) + 8 + cfg.markTagPx) / h;
    this._place(this.you, cam, v, fallen ? cfg.markFallenH : cfg.markH, w, h, true);
    if (k) this._place(this.foe, cam, k, cfg.markH, w, h, false);
    else this._set(this.foe, false);
  }

  _place(m, cam, p, height, w, h, box) {
    const a = this._a.set(p.x, p.y, p.z).project(cam), b = this._b.set(p.x, p.y + height, p.z).project(cam);
    const lim = this._lim, on = a.z < 1 && b.z < 1 && Math.abs(a.x) < 0.97 && b.y < lim && a.y > -lim - 0.1;
    this._set(m, on);
    if (!on) return;
    const x = (a.x + 1) * 0.5 * w, yFeet = (1 - a.y) * 0.5 * h, yHead = (1 - b.y) * 0.5 * h;
    const bh = Math.max(this.cfg.markMinPx, yFeet - yHead), bw = box ? bh * 0.55 : 0;
    const top = box ? (yFeet + yHead) / 2 - bh / 2 : yHead;
    m.el.style.width = bw + 'px'; m.el.style.height = (box ? bh : 0) + 'px';
    m.el.style.transform = `translate(${(x - bw / 2).toFixed(1)}px, ${top.toFixed(1)}px)`;
  }
}
