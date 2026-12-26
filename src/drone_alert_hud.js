// The one warning line of the drone sorties (src/drone_alerts.js decides what it says). It sits above the match HUD
// and the drone feed alike, is always readable text plus a colour, and never blinks.
import { t } from './menu_text.js';

const css = `
#droneAlert{position:fixed;left:50%;top:23%;transform:translateX(-50%);z-index:8;pointer-events:none;display:flex;align-items:center;gap:10px;
padding:7px 14px;background:#081c20e6;border-left:4px solid #ffc94a;color:#ffe9b8;font:700 clamp(13px,1.25vw,17px)/1.25 ui-monospace,Menlo,monospace;letter-spacing:.07em;white-space:nowrap}
#droneAlert[hidden]{display:none}
#droneAlert[data-tone="red"]{border-left-color:#ff5a4a;color:#ffd2c4;background:#2a0c0ce6}
#droneAlert[data-tone="good"]{border-left-color:#83ffcf;color:#dcfff1}
#droneAlert svg{width:22px;height:22px;flex:none}
#droneAlert svg[hidden]{display:none}
`;
const ARROW = '<path d="M12 2 20 21 12 16.5 4 21Z" fill="currentColor"/>';

export function createDroneAlertHud(doc) {
  if (!doc?.body) return { sync() {} };
  doc.head.appendChild(doc.createElement('style')).textContent = css;
  const el = doc.body.appendChild(doc.createElement('div'));
  el.id = 'droneAlert'; el.hidden = true;
  const arrow = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrow.setAttribute('viewBox', '0 0 24 24');
  arrow.innerHTML = ARROW;
  const text = doc.createElement('span');
  el.append(arrow, text);
  let turn; // undefined until the first line, so a first line without a direction hides the arrow
  return {
    /** a: pickAlert's line or null; angle: rad clockwise from straight ahead, or null for no arrow */
    sync(a, angle = null) {
      if (el.hidden === !!a) el.hidden = !a;
      if (!a) return;
      const s = t(a.key, { n: a.n }) + (a.hint ? '  ' + t('droneRecallHint', { key: a.hint }) : '');
      if (text.textContent !== s) text.textContent = s;
      if (el.dataset.tone !== a.tone) el.dataset.tone = a.tone;
      const deg = angle == null ? null : Math.round(angle * 180 / Math.PI / 5) * 5;
      if (deg === turn) return;
      turn = deg;
      arrow.toggleAttribute('hidden', deg == null);
      if (deg != null) arrow.style.transform = `rotate(${deg}deg)`;
    },
  };
}
