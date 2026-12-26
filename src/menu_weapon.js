// Weapon panel: one tab per weapon category, the category's weapons as a grid of picture tiles
// (#loadoutPick .lp-tile[data-id], the hook the tools use), and one panel for the chosen weapon: its picture,
// name, what it does in a line (three for a gadget: src/menu_weapon_text.js) and four plain facts (range, fire
// rate, handling, magazine; not for a gadget, where they say nothing), the kit every soldier carries, and a link
// to the model credits on the Credits page.
import { WEAPONS, PRIMARIES, WEAPON_CATS } from './config.js';
import { t, tx, onLang } from './menu_text.js';
import { weaponName, weaponShort } from './text_data.js';
import { createSheet } from './menu_sheet.js';
import { weaponFacts, weaponCard } from './menu_facts.js';

const CAT_TEXT = { rifle: 'catRifle', service: 'catService', heavy: 'catHeavy', special: 'catSpecial', specials: 'catSpecials' };
const FACTS = [['range', 'range'], ['rate', 'rate'], ['handling', 'handling'], ['magazine', 'magazine']];

// Dark guns need a light ground: a pale plate behind every weapon picture (the tile's own backing is the dark menu).
const PIC_BACKING = 'radial-gradient(ellipse at 50% 55%, rgba(214,228,240,0.34), rgba(214,228,240,0.10) 74%)';
const backed = (e) => { e.style.background = PIC_BACKING; e.style.borderRadius = '5px'; return e; };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const catOf = (id) => (WEAPONS[id] ? WEAPONS[id].cat : WEAPON_CATS[0][0]);

function labelTile(b, w) {
  b.querySelector('.lp-name').textContent = weaponShort(w);
  b.setAttribute('aria-label', weaponName(w));
}

function setPic(box, url) {
  const img = box.querySelector('img');
  if (url && (!img || img.src !== url)) box.innerHTML = '<img alt="" draggable="false" src="' + url + '">';
  box.classList.toggle('wait', !url);
}

export function buildWeaponSheet(g, { thumbs, onSelect, openCredits, ...opts }) {
  const sheet = createSheet('sheetWeapon', 'weaponTitle', { ...opts, onOpen: () => { showCat(catOf(selected)); refreshInfo(); } }); // the drone's numbers follow the Mode sheet's drone rule
  const host = el('div', 'wp');
  host.id = 'loadoutPick';
  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  const grid = el('div', 'wp-grid');
  grid.setAttribute('role', 'tabpanel');
  const info = el('div', 'wp-info');
  const big = backed(el('span', 'wp-big')), name = el('b', 'wp-name'), does = el('ul', 'wp-does'), facts = el('dl', 'wp-facts');
  const kit = tx(el('p', 'wp-kit'), 'alsoCarried');
  const cred = tx(el('button', 'ghost wp-cred'), 'modelCredits');
  cred.type = 'button';
  cred.addEventListener('click', () => { if (openCredits) openCredits(); });
  info.append(big, el('div', 'wp-text'));
  info.lastChild.append(tx(el('small', 'wp-eq'), 'equipped'), name, does, facts, kit, cred);
  info.setAttribute('aria-live', 'polite');
  host.append(tabs, grid, info);
  sheet.body.appendChild(host);

  const tiles = new Map(), tabBtns = new Map();
  for (const [cat] of WEAPON_CATS) {
    const ids = PRIMARIES.filter((p) => WEAPONS[p].cat === cat);
    if (!ids.length) continue;
    const tb = tx(el('button', 'tab'), CAT_TEXT[cat] || cat);
    tb.type = 'button'; tb.dataset.cat = cat; tb.id = 'wpTab-' + cat;
    tb.setAttribute('role', 'tab');
    tb.addEventListener('click', () => { showCat(cat); g.audio.ui(); });
    tabs.appendChild(tb); tabBtns.set(cat, tb);
    for (const id of ids) {
      const w = WEAPONS[id];
      const b = el('button', 'lp-tile');
      b.type = 'button'; b.dataset.id = id; b.dataset.cat = cat;
      b.append(backed(el('span', 'lp-pic')), el('span', 'lp-name'));
      labelTile(b, w);
      b.addEventListener('click', () => { api.setSelected(id); if (onSelect) onSelect(id); });
      grid.appendChild(b); tiles.set(id, b);
    }
  }

  let selected = null, shown = null;
  function showCat(cat) {
    shown = cat;
    for (const [c, tb] of tabBtns) { tb.classList.toggle('on', c === cat); tb.setAttribute('aria-selected', c === cat ? 'true' : 'false'); }
    for (const b of tiles.values()) b.hidden = b.dataset.cat !== cat;
    grid.setAttribute('aria-labelledby', 'wpTab-' + cat);
  }
  function refreshInfo() {
    const w = WEAPONS[selected];
    if (!w) return;
    name.textContent = weaponName(w);
    const f = weaponFacts(w);
    const lines = weaponCard(w, g.settings.drone), gadget = w.cat === 'specials';
    does.replaceChildren(...lines.map((s) => el('li', null, s)));
    does.classList.toggle('one', lines.length < 2);
    facts.hidden = gadget;
    facts.replaceChildren(...(gadget ? [] : FACTS.flatMap(([k, label]) => [el('dt', null, t(label)), el('dd', null, f[k])])));
    setPic(big, thumbs ? thumbs.get(selected) : null);
  }
  const refreshPic = (id) => {
    const b = tiles.get(id);
    if (b) setPic(b.querySelector('.lp-pic'), thumbs ? thumbs.get(id) : null);
    if (id === selected) refreshInfo();
  };
  if (thumbs) thumbs.onThumb((id) => refreshPic(id));

  const api = {
    sheet, el: host,
    get selected() { return selected; },
    setSelected(id) {
      if (!WEAPONS[id] || !tiles.has(id)) return;
      selected = id;
      for (const [k, b] of tiles) { b.classList.toggle('on', k === id); b.setAttribute('aria-pressed', k === id ? 'true' : 'false'); }
      if (shown !== catOf(id) && !sheet.isOpen) showCat(catOf(id));
      refreshInfo();
    },
    refresh() { for (const id of tiles.keys()) refreshPic(id); },
  };
  api.refresh();
  onLang(() => { for (const [id, b] of tiles) labelTile(b, WEAPONS[id]); refreshInfo(); });
  showCat(catOf(g.settings.primary));
  api.setSelected(g.settings.primary);
  return api;
}
