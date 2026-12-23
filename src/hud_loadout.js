// Menu glue for the Weapon sheet (src/menu_weapon.js) and the weapon pictures (src/weapon_thumbs.js):
// builds the sheet (#loadoutPick inside it), starts drawing the pictures once the game has loaded, and builds
// the in-match weapon slot markup (bottom right) with the pictures next to the labels.
import { WEAPONS } from './config.js';
import { weaponShort } from './text_data.js';
import { pickerOrder } from './loadout_picker.js';
import { buildWeaponSheet } from './menu_weapon.js';
import { WeaponThumbs } from './weapon_thumbs.js';
import { slotHudKeys } from './keybind_hints.js';

import { embeddedBlob } from './asset_embed.js';

const START_DELAY = 250; // ms after the loading screen goes, so the first menu frames are not shared
let picker = null, thumbs = null, version = 0;

// sheetOpts: { behind, openCredits } (src/menu_sheet.js createSheet options)
export function buildLoadout(g, sheetOpts = {}) {
  thumbs = new WeaponThumbs(g);
  g.weaponThumbs = thumbs;
  for (const id of pickerOrder(g.settings.primary)) {
    const blob = embeddedBlob('menu/' + id + '.webp');
    if (blob) thumbs.urls.set(id, URL.createObjectURL(blob));
  }
  if (pickerOrder(g.settings.primary).every(id => thumbs.get(id))) thumbs.state = 'done';
  thumbs.onThumb(() => { version++; });
  picker = buildWeaponSheet(g, {
    ...sheetOpts, thumbs,
    onSelect: (key) => { g.setSetting('primary', key); g.audio.ui(); },
  });
  return picker;
}

export function syncLoadout(primary) { if (picker) picker.setSelected(primary); }

// Called when the loading screen is hidden: the renderer, materials and environment exist by then.
export function startThumbs(g) {
  if (!g.MM || !thumbs || thumbs.state !== 'idle' || (g.state && g.state !== 'menu') || g.deploying) return;
  setTimeout(() => {
    try {
      const missing = pickerOrder(g.settings.primary).filter(id => !thumbs.get(id));
      if (missing.length) thumbs.start(missing);
    } catch (e) { thumbs.state = 'failed'; if (picker) picker.refresh(); }
  }, START_DELAY);
}

// Bumps whenever a picture arrives, so the HUD can rebuild its slots once.
export const thumbVersion = () => version;

export function slotsHtml(slots, current, bindings) {
  const labels = bindings ? slotHudKeys(bindings) : null;
  return slots.map((s, i) => {
    const url = thumbs ? thumbs.get(s) : null;
    const img = url ? '<img alt="" src="' + url + '">' : '';
    const key = (labels && labels[i]) || String(i + 1);
    return '<div class="' + (s === current ? 'on' : '') + (url ? ' pic' : '') + '"><b>' + key + '</b>' + img + weaponShort(WEAPONS[s]) + '</div>';
  }).join('');
}
