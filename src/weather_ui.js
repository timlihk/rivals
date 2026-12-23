// Weather choices of the Map sheet (#weatherRow): the six common ones on one row and a "More weather" button
// that shows the rest. A weather from the second row that is chosen stays visible. In a game with a friend
// the host's choice is used (the guest's Map tile shows it, read-only).
import { WEATHER } from './config.js';
import { PRESETS } from './weather_presets.js';
import { weatherLabel, weatherDesc } from './text_data.js';
import { splitWeather, titleCase } from './menu_facts.js';
import { t, onLang } from './menu_text.js';
import { choice, markChosen } from './menu_sheet.js';
import { buildChangeRow, syncChangeRow } from './weather_change_ui.js';

let expanded = false;

export function buildWeatherRow(game) {
  const row = document.getElementById('weatherRow');
  if (!row || row.childElementCount) return;
  const { common, more } = splitWeather(WEATHER.choices);
  const add = (key, extra) => {
    const b = choice('weather', key, ' ');
    labelWeather(b, key);
    if (extra) b.classList.add('wx-more');
    b.addEventListener('click', () => { game.setSetting('weather', key); game.audio.ui(); });
    b.addEventListener('mouseenter', () => game.audio.ui(true));
    row.appendChild(b);
  };
  for (const key of common) add(key, false);
  const toggle = document.createElement('button');
  toggle.type = 'button'; toggle.className = 'opt wx-toggle'; toggle.id = 'weatherMore';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => { expanded = !expanded; game.audio.ui(); syncWeatherRow(game); });
  for (const key of more) add(key, true);
  row.appendChild(toggle);
  buildChangeRow(game, row);
  syncWeatherRow(game);
  onLang(() => { for (const b of row.querySelectorAll('[data-weather]')) labelWeather(b, b.dataset.weather); syncWeatherRow(game); });
}

function labelWeather(b, key) {
  const p = PRESETS[key];
  b.querySelector('b').textContent = p ? titleCase(weatherLabel(key)) : t('randomWx');
  b.title = p ? weatherDesc(key) : t('randomWxDesc');
}

export function syncWeatherRow(game) {
  const s = game.settings, row = document.getElementById('weatherRow');
  if (!row) return;
  const wx = s.weather || 'clear';
  markChosen(row, 'weather', wx);
  const toggle = document.getElementById('weatherMore');
  const chosenMore = !!row.querySelector('.wx-more.on');
  for (const b of row.querySelectorAll('.wx-more')) b.hidden = !(expanded || b.classList.contains('on'));
  if (toggle) {
    toggle.textContent = expanded ? t('fewerWeather') : t('moreWeather') + ' ›';
    toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  }
  row.classList.toggle('open', expanded || chosenMore);
  syncChangeRow(game);
}
