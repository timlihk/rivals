// The kill-streak HUD: a small pill with the streak pips and the reward that is ready (with its key), the targeting
// hint while a reward is out, a red banner while the player stands where an air strike will land, and short notes.
// The model is pure (hudModel, unit-tested); createStreakHud draws it with textContent only.
import { STREAK } from './config_streaks.js';
import { t } from './menu_text.js';

// a kill-streak string (src/streaks_text.js) in the page's language
export const st = (key, vars) => t('ks_' + key, vars);

const css = `
#ksHud,#ksWarn,#ksHint,#ksNote{position:fixed;pointer-events:none;z-index:7;font:700 13px/1.3 ui-monospace,Menlo,monospace;color:#fff4dc;text-shadow:0 1px 3px #1d0d05}
#ksHud{left:2%;bottom:31%;background:#1b120cc4;border-left:3px solid #ffb347;padding:5px 9px;display:grid;gap:3px;min-width:120px}
#ksHud i{display:inline-block;width:9px;height:9px;margin-right:3px;border-radius:50%;background:#4a3a2c;vertical-align:-1px}
#ksHud i.on{background:#ffb347}#ksHud i.t3{box-shadow:0 0 0 2px #ffe2a8 inset}#ksHud i.t5{box-shadow:0 0 0 2px #ff7a47 inset}
#ksHud b{color:#ffcf6a;letter-spacing:.04em}#ksHud.ready{border-left-color:#ffe15a;animation:ksPulse 1s ease-in-out infinite}
@keyframes ksPulse{50%{background:#3a2610d8}}
#ksWarn{top:24%;left:50%;transform:translateX(-50%);background:#a3170fe0;padding:7px 14px;font-size:16px;letter-spacing:.06em;animation:ksPulse 0.4s steps(2) infinite}
#ksWarn.ally{background:#1f5a8ad8;font-size:13px;animation:none}
#ksHint{bottom:24%;left:50%;transform:translateX(-50%);background:#1b120cd0;padding:5px 11px;white-space:nowrap;max-width:94vw;overflow:hidden;text-overflow:ellipsis}
#ksNote{top:31%;left:50%;transform:translateX(-50%);background:#1b120cc4;padding:4px 10px}
#ksHud[hidden],#ksWarn[hidden],#ksHint[hidden],#ksNote[hidden]{display:none}
`;

// The "reward ready · press T" line does not sit there all match: it shows for `show` s when a reward becomes
// ready, then for `pulse` s every `every` s and when a co-op wave starts. show: Infinity = always, as before.
export const READY_LINE = Object.freeze({ show: 6, every: 30, pulse: 2 });
/** Is the ready line shown? age: s since the reward became ready; nudge: s since the last wave start (or Infinity). */
export function readyShown(age, nudge = Infinity, R = READY_LINE) {
  if (!(age >= 0)) return false;
  if (age < R.show || (nudge >= 0 && nudge < R.pulse)) return true;
  return R.every > 0 && (age - R.show) % R.every >= R.every - R.pulse;
}

// o: { on, row: { n, t3, t5 }, mode: null | 'call' | 'sentry', warn: null | 'enemy' | 'ally', bad: '' | 'badSpot' | 'tooFar', touch,
//      key: the bound reward key's short name }
export function hudModel(o) {
  if (!o || !o.on) return { show: false };
  const row = o.row || { n: 0, t3: false, t5: false }, key = o.touch ? st('keyTouch') : o.key || 'T';
  const pips = Array.from({ length: STREAK.tier5 }, (_, i) => ({ on: i < row.n, mark: i + 1 === STREAK.tier3 ? 't3' : i + 1 === STREAK.tier5 ? 't5' : '' }));
  const ready = row.t5 ? st('ready5') : row.t3 ? st('ready3') : '';
  const both = row.t5 && row.t3 ? ' + ' + st('ready3') : '';
  const hint = o.mode === 'call' ? st('callHint', { key }) : o.mode === 'sentry' ? st('sentryHint', { key }) : '';
  const warn = o.warn === 'enemy' ? st('incoming') : o.warn === 'ally' ? st('friendly') : '';
  return {
    show: true, count: st('streak') + ' ' + row.n, pips, ready: ready ? ready + both : '', press: ready ? st('press', { key }) : '',
    hint: hint && o.bad ? st(o.bad) + ' · ' + hint : hint, warn, ally: o.warn === 'ally', wave: o.wave | 0,
  };
}

export function createStreakHud(doc) {
  if (!doc || !doc.body) return { draw() {}, note() {}, hide() {} };
  const node = (tag, id, parent) => { const e = doc.createElement(tag); if (id) e.id = id; parent.appendChild(e); return e; };
  node('style', '', doc.head).textContent = css;
  const box = node('div', 'ksHud', doc.body), count = node('span', '', box), pipRow = node('span', '', box), ready = node('b', '', box);
  const pips = Array.from({ length: STREAK.tier5 }, () => node('i', '', pipRow));
  const warn = node('div', 'ksWarn', doc.body), hint = node('div', 'ksHint', doc.body), note = node('div', 'ksNote', doc.body);
  let noteUntil = 0, last = '', readyText = '', readyAt = 0, wave = 0, waveAt = -Infinity, lit = null;
  const set = (el, text) => { if (el.textContent !== text) el.textContent = text; el.hidden = !text; };
  for (const el of [box, warn, hint, note]) el.hidden = true;
  return {
    draw(m, now) {
      const key = JSON.stringify(m);
      if (key !== last) {
        last = key;
        box.hidden = !m.show;
        if (m.show) {
          count.textContent = m.count;
          pips.forEach((p, i) => { p.className = (m.pips[i].on ? 'on ' : '') + m.pips[i].mark; });
          const text = m.ready ? m.ready + ' · ' + m.press : '';
          if (text !== readyText) { readyText = text; readyAt = now; lit = null; } // a reward became ready (or another one): show it afresh
          if ((m.wave | 0) !== wave) { wave = m.wave | 0; waveAt = now; }
        }
        set(hint, m.show ? m.hint : '');
        set(warn, m.show ? m.warn : '');
        warn.classList.toggle('ally', !!m.ally);
      }
      if (m.show) {
        const on = !!readyText && readyShown(now - readyAt, now - waveAt);
        if (on !== lit) { lit = on; ready.textContent = on ? readyText : ''; box.classList.toggle('ready', on); }
      }
      if (!note.hidden && now > noteUntil) note.hidden = true;
    },
    note(text, now, secs = 3) { set(note, text); noteUntil = now + secs; },
    hide() { last = ''; readyText = ''; lit = null; for (const el of [box, warn, hint, note]) el.hidden = true; },
  };
}
