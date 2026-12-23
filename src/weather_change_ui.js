// "Weather changes" on the Map sheet, under the weather row: Map default / Fixed / Mild / Stormy and a
// "Start with clear sky" box. The host's choice goes with the match start (src/weather_change_plan.js
// withChange); a guest never opens this sheet. Buttons and a checkbox: the same for mouse, keyboard and touch.
import { WX_CHANGE } from './config_weather_change.js';
import { changeMode, cleanChoice } from './weather_change_plan.js';
import { t } from './menu_text.js';
import { choice, markChosen, section } from './menu_sheet.js';

const MODE_KEY = Object.fromEntries(Object.entries(WX_CHANGE.wire).map(([k, v]) => [v, k]));

export function buildChangeRow(game, after) {
  if (!after || document.getElementById('wxChangeRow')) return;
  const row = document.createElement('div');
  row.className = 'row wxc'; row.id = 'wxChangeRow';
  for (const key of WX_CHANGE.choices) {
    const b = choice('wxc', key, t('wxc_' + key), t('wxc_' + key + 'Desc'));
    b.addEventListener('click', () => { game.setSetting('wxChange', key); game.audio.ui(); });
    row.appendChild(b);
  }
  const clear = document.createElement('label');
  clear.className = 'chk big'; clear.id = 'wxStartClearRow';
  const box = document.createElement('input');
  box.type = 'checkbox'; box.id = 'wxStartClear';
  box.addEventListener('change', () => { game.setSetting('wxStartClear', box.checked); game.audio.ui(); });
  clear.append(box, document.createTextNode(' ' + t('wxStartClear')));
  const note = document.createElement('p');
  note.className = 'note'; note.id = 'wxChangeNote'; note.textContent = t('wxcNote');
  after.after(section(t('wxChange'), 'wxChangeSec'), row, clear, note);
}

export function syncChangeRow(game) {
  const row = document.getElementById('wxChangeRow');
  if (!row) return;
  const s = game.settings, c = cleanChoice(s.wxChange);
  markChosen(row, 'wxc', c);
  // "Map default" says what it means on the map chosen now
  const auto = row.querySelector('[data-wxc="auto"] small');
  if (auto) auto.textContent = t('wxc_' + MODE_KEY[changeMode('auto', s.map, WX_CHANGE, s.weather)]);
  const box = document.getElementById('wxStartClear');
  if (box) { box.checked = s.wxStartClear === true; box.disabled = changeMode(c, s.map, WX_CHANGE, s.weather) === 0; }
}
