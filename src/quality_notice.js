// The notice shown when the game lowers a graphics preset the player picked himself (src/quality_step.js
// stuckStep): what changed, a button that undoes it and keeps the preset from then on (the `keepQuality` setting,
// Settings > Picture), and a button that closes the notice. It stays until one of them is used or `ms` have passed;
// in a fight the mouse is captured, so the same choice is always in the settings.
import { t } from './menu_text.js';

export const QUALITY_NOTICE = Object.freeze({ ms: 20000 });

let el = null, timer = null;

export function hideQualityNotice() {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  if (el) el.style.display = 'none';
}

const button = (label, onClick) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.style.cssText = 'margin:8px 6px 0;padding:6px 12px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.35);color:#e8eef2;font:inherit;letter-spacing:0.08em;cursor:pointer';
  b.addEventListener('click', onClick);
  return b;
};

// from / to: display names of the presets. onKeep: the player wants his preset back and kept.
export function showQualityNotice({ from, to, onKeep, ms = QUALITY_NOTICE.ms }) {
  if (typeof document === 'undefined' || !document.body) return false;
  if (!el) {
    el = document.createElement('div');
    el.id = 'qualityNotice';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;top:calc(72px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:41;max-width:min(520px,86vw);' +
      'padding:10px 16px 12px;background:rgba(8,12,16,0.92);border:1px solid rgba(255,255,255,0.22);color:#e8eef2;font-size:13px;line-height:1.45;text-align:center';
    document.body.appendChild(el);
  }
  const text = document.createElement('div');
  text.textContent = t('gfxLowered', { from, to });
  const hint = document.createElement('div');
  hint.textContent = t('gfxLoweredHint');
  hint.style.cssText = 'opacity:0.7;font-size:11px;margin-top:3px';
  el.replaceChildren(text, hint, button(t('gfxKeep', { from }), () => { hideQualityNotice(); onKeep?.(); }), button(t('dismiss'), hideQualityNotice));
  el.style.display = 'block';
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(hideQualityNotice, ms);
  return true;
}
