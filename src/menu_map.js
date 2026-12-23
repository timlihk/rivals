// Map panel: five map cards (drawn picture, name, one size word, one line) and the weather row. Map data and
// licence credits are on the Credits page (src/credits_panel.js), complete.
import { MAPS, MAP_ORDER } from './maps.js';
import { t, onLang } from './menu_text.js';
import { createSheet, markChosen, sectionKey } from './menu_sheet.js';
import { mapName } from './text_data.js';
import { mapArt } from './menu_map_art.js';
import { titleCase } from './menu_facts.js';

function card(key) {
  const m = MAPS[key];
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'opt map-card'; b.dataset.map = key;
  b.setAttribute('aria-pressed', 'false');
  b.innerHTML = mapArt(key) + '<b></b><span class="size"></span><small></small>';
  labelCard(b, key, m);
  return b;
}

function labelCard(b, key, m) {
  b.querySelector('b').textContent = titleCase(mapName(key));
  b.querySelector('.size').textContent = t(m.large ? 'large' : 'small');
  b.querySelector('small').textContent = t('md_' + key);
  b.setAttribute('aria-label', titleCase(mapName(key)) + ', ' + t(m.large ? 'large' : 'small') + '. ' + t('md_' + key));
}

export function buildMapSheet(g, opts) {
  const sheet = createSheet('sheetMap', 'mapTitle', opts);
  const mapRow = document.createElement('div');
  mapRow.className = 'row maps'; mapRow.id = 'mapRow';
  for (const key of MAP_ORDER) {
    const b = card(key);
    b.addEventListener('click', () => { g.setSetting('map', key); g.audio.ui(); });
    mapRow.appendChild(b);
  }
  const note = document.createElement('div');
  note.id = 'mapPrefetchNote'; note.className = 'map-prefetch'; note.setAttribute('aria-live', 'polite');
  const wxRow = document.createElement('div');
  wxRow.className = 'row wx'; wxRow.id = 'weatherRow';
  sheet.body.append(sectionKey('mapPick'), mapRow, note, sectionKey('weather', 'weatherSec'), wxRow);
  onLang(() => { for (const b of mapRow.children) labelCard(b, b.dataset.map, MAPS[b.dataset.map]); });
  // a guest never opens this panel: its Map tile is read-only and shows the host's choice (src/menu_home.js)
  const sync = () => {
    markChosen(mapRow, 'map', g.settings.map);
    if (note) {
      const job = g.assetJob;
      if (job?.prefetchOnly && !job.noop && job.map === g.settings.map && !job.allSettled) {
        const pct = Math.round((job.prefetchFraction || 0) * 100);
        note.textContent = pct > 0 ? t('mapPrefetchPct', { pct }) : t('mapPrefetch');
      } else {
        note.textContent = '';
      }
    }
  };
  return { sheet, sync };
}
