// On-screen feedback of the round-2 weapons, created here so index.html stays as it is:
//  - frost: icy screen edges while the player is chilled by the freeze ray (strength = chill level);
//  - lock box: the homing pod's lock reticle around the opponent for the shooter (grows tighter as the
//    lock builds, solid red when locked);
//  - warning: "LOCKING" / "LOCKED ON" / "INCOMING" banner for the player being targeted.
import { SPECIAL_FX } from './config.js';

const css = (el, o) => { Object.assign(el.style, o); return el; };

export class HudSpecial {
  constructor() {
    const root = document.getElementById('hud') || document.body;
    this.frost = css(document.createElement('div'), {
      position: 'absolute', inset: '0', pointerEvents: 'none', opacity: '0', transition: 'opacity 0.12s',
      background: 'radial-gradient(ellipse at center, rgba(160,220,255,0) 48%, rgba(170,225,255,0.35) 72%, rgba(220,245,255,0.85) 100%)',
      boxShadow: 'inset 0 0 90px 20px rgba(190,235,255,0.7)', zIndex: '3',
    });
    this.box = css(document.createElement('div'), {
      position: 'absolute', left: '0', top: '0', width: '40px', height: '40px', pointerEvents: 'none', display: 'none',
      border: '2px solid rgba(255,190,60,0.95)', borderRadius: '4px', transform: 'translate(-50%,-50%)', zIndex: '4',
      boxShadow: '0 0 8px rgba(255,140,40,0.6)',
    });
    this.warn = css(document.createElement('div'), {
      position: 'absolute', left: '50%', top: '18%', transform: 'translateX(-50%)', pointerEvents: 'none', display: 'none',
      fontWeight: '600', fontSize: '18px', lineHeight: '1', letterSpacing: '0.3em', color: '#ff5a3a', textShadow: '0 0 10px rgba(255,60,30,0.8)',
      padding: '8px 16px', border: '2px solid rgba(255,90,58,0.85)', background: 'rgba(40,0,0,0.35)', zIndex: '4',
    });
    root.appendChild(this.frost); root.appendChild(this.box); root.appendChild(this.warn);
  }

  setFrost(level) { this.frost.style.opacity = String(Math.min(1, level) * SPECIAL_FX.frostScreen); }

  // x, y: screen px of the target or null to hide; p: lock progress 0..1
  setLock(x, y, p) {
    if (x === null || p <= 0) { this.box.style.display = 'none'; return; }
    const s = SPECIAL_FX.lockBox * (2.2 - 1.2 * p), locked = p >= 1;
    css(this.box, {
      display: 'block', left: x + 'px', top: y + 'px', width: s + 'px', height: s + 'px',
      borderColor: locked ? 'rgba(255,50,40,1)' : 'rgba(255,190,60,0.95)', borderWidth: locked ? '3px' : '2px',
    });
  }

  setWarn(text, blink) {
    if (!text) { this.warn.style.display = 'none'; return; }
    this.warn.textContent = text;
    this.warn.style.display = blink ? 'none' : 'block';
  }

  hideAll() { this.setFrost(0); this.setLock(null, null, 0); this.setWarn(null); }
}
