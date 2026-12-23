// Self-contained loadout picker: weapon tiles with pictures grouped Rifles / Heavy / Special, a detail
// panel (big picture, easy-to-read stat icons and a CLOSE / MID / LONG tag) and the fixed
// secondary / melee / utility chips. Mounts into any container and reports the choice through onSelect,
// so the menu and a future respawn screen can share it. Pictures come from a WeaponThumbs-like source
// ({ get(id), onThumb(fn) }); a weapon whose picture is missing or failed shows a text tile.
import { WEAPONS, PRIMARIES, WEAPON_CATS } from './config.js';
import { rangeTag, statLevel } from './thumb_math.js';
import { serviceCredits } from './weapon_service_credits.js';
import { injectLoadoutCss } from './loadout_css.js';
import { t, onLang } from './menu_text.js';
import { weaponName, weaponShort, weaponDesc, weaponCountry, weaponClass } from './text_data.js';

const SVG = (body) => '<svg viewBox="0 0 16 16" aria-hidden="true">' + body + '</svg>';
// damage = burst, fire rate = three bullets, range = target, mobility = running shoe-wing (lightning)
const STATS = [
  ['dmg', 'Damage', 'var(--lp-dmg)', SVG('<path d="M8 1l1.6 4.2 4.4-1.6-2.3 4 3.3 2.9-4.5.3.3 4.4L8 12.4 5.2 15l.3-4.4-4.5-.3 3.3-2.9-2.3-4 4.4 1.6z" fill="var(--lp-dmg)"/>')],
  ['rate', 'Fire rate', 'var(--lp-rate)', SVG('<g fill="var(--lp-rate)"><path d="M2 6.5a1.5 1.5 0 013 0V14H2z"/><path d="M6.5 4.5a1.5 1.5 0 013 0V14h-3z"/><path d="M11 2.5a1.5 1.5 0 013 0V14h-3z"/></g>')],
  ['range', 'Range', 'var(--lp-range)', SVG('<g fill="none" stroke="var(--lp-range)" stroke-width="1.6"><circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.6"/></g><circle cx="8" cy="8" r="0.9" fill="var(--lp-range)"/>')],
  ['mobility', 'Speed', 'var(--lp-mob)', SVG('<path d="M9.5 1L3 9h4l-1 6 7-8.5H8.8z" fill="var(--lp-mob)"/>')],
];
// [slot label key, weapon id, key]
const DEFAULT_FIXED = [['slot.secondary', 'revolver', 2], ['slot.melee', 'knife', 3], ['slot.utility', 'frag', 'G']];
const FIXED_NAME = { frag: 'lp.frag2' };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

function groups(opts = {}) {
  const known = new Set(WEAPON_CATS.map(([k]) => k));
  const hide = opts.allowSpecials === false;
  const list = WEAPON_CATS.map(([k]) => ['cat.' + k, PRIMARIES.filter((p) => WEAPONS[p].cat === k && !(hide && k === 'specials'))]);
  const rest = PRIMARIES.filter((p) => !known.has(WEAPONS[p].cat));
  return (rest.length ? [...list, ['cat.other', rest]] : list).filter(([, keys]) => keys.length);
}

// Weapon ids in the order the picker shows them (selected first), for scheduling the pictures.
export function pickerOrder(selected) {
  const ids = [...groups().flatMap(([, k]) => k), ...DEFAULT_FIXED.map((f) => f[1])];
  return selected && ids.includes(selected) ? [selected, ...ids.filter((i) => i !== selected)] : ids;
}

export function tagHtml(w) {
  const tag = rangeTag(w);
  const bars = [5, 7, 9].map((h, i) => '<b class="' + (i < tag.bars ? 'f' : '') + '" style="height:' + h + 'px"></b>').join('');
  return '<span class="lp-tag ' + tag.key + '"><s>' + bars + '</s>' + rangeWord(tag) + '</span>';
}

const rangeWord = (tag) => t('range.' + tag.key);

const meters = (w) => '<span class="lp-meters">' + STATS.slice(0, 3).map(([k, , c]) =>
  '<i style="--c:' + c + ';--v:' + Math.round(statLevel(w.stats[k]) * 20) + '%"></i>').join('') + '</span>';

const statsHtml = (w) => '<div class="lp-stats">' + STATS.map(([k, , c, icon]) => {
  const n = statLevel(w.stats[k]), label = esc(t('stat.' + k));
  const pips = [0, 1, 2, 3, 4].map((i) => '<i class="' + (i < n ? 'f' : '') + '"></i>').join('');
  return '<span title="' + label + '" aria-label="' + esc(t('stat.of5', { label: t('stat.' + k), n })) + '">' + icon + label + '</span><span class="lp-pips" style="--c:' + c + '">' + pips + '</span>';
}).join('') + '</div>';

// Set a picture box: image when ready, shimmer while pending, hidden (text only) when it failed.
function setPic(box, holder, url, pending) {
  holder.classList.toggle('nopic', !url && !pending);
  box.classList.toggle('wait', !url && pending);
  const img = box.querySelector('img');
  if (url && (!img || img.src !== url)) box.innerHTML = '<img alt="" draggable="false" src="' + url + '">';
  else if (!url && img) box.innerHTML = '';
}

// container: element to fill. opts: { selected, onSelect(id), thumbs, fixed: [[label, id, slotKey]] }
export function mountLoadoutPicker(container, opts = {}) {
  injectLoadoutCss(container.ownerDocument || document);
  const thumbs = opts.thumbs || null;
  const pending = (id) => !!thumbs && (!thumbs.urls || !thumbs.urls.has(id)) && thumbs.state !== 'failed';
  const pic = (id) => (thumbs ? thumbs.get(id) : null);
  const root = el('div', 'lp');
  const tiles = new Map(), chips = new Map(), cats = [];
  for (const [label, keys] of groups(opts)) {
    const cat = el('div', 'lp-cat');
    cats.push([cat, label]);
    root.appendChild(cat);
    const grid = el('div', 'lp-tiles');
    for (const key of keys) {
      const b = el('button', 'lp-tile');
      b.type = 'button'; b.dataset.id = key;
      b.addEventListener('click', () => { api.setSelected(key); if (opts.onSelect) opts.onSelect(key); });
      grid.appendChild(b);
      tiles.set(key, b);
    }
    root.appendChild(grid);
  }
  const info = el('div', 'lp-info');
  root.appendChild(info);
  const fixed = el('div', 'lp-fixed');
  const fixedList = opts.fixed || DEFAULT_FIXED;
  for (const [, id] of fixedList) {
    const c = el('div', 'lp-chip');
    fixed.appendChild(c);
    chips.set(id, c);
  }
  // every text in the current language; again after a language switch (pictures are put back by refresh)
  const label = () => {
    for (const [cat, key] of cats) cat.textContent = t(key);
    for (const [key, b] of tiles) {
      const w = WEAPONS[key];
      b.innerHTML = '<span class="lp-pic"></span><span class="lp-name">' + esc(weaponShort(w)) + '</span>' + meters(w) + tagHtml(w);
      b.title = weaponName(w);
      b.setAttribute('aria-label', t('range.aria', { name: weaponName(w), range: rangeWord(rangeTag(w)) }));
    }
    for (const [slotKey, id, slot] of fixedList) {
      const w = WEAPONS[id];
      const name = esc(FIXED_NAME[id] ? t(FIXED_NAME[id]) : w ? weaponName(w) : id);
      chips.get(id).innerHTML = '<span class="lp-pic"></span><span><small><span class="lp-key">' + esc(slot) + ' &middot; </span>' + esc(t(slotKey)) + '</small><b>' + name + '</b></span>';
    }
  };
  root.appendChild(fixed);
  root.appendChild(serviceCredits(container.ownerDocument || document));
  container.appendChild(root);

  let selected = null;
  const refreshInfo = () => {
    const w = WEAPONS[selected];
    if (!w) { info.innerHTML = ''; return; }
    info.innerHTML = '<span class="lp-big"></span><div><div class="lp-head"><b>' + esc(weaponName(w)) + '</b>' + tagHtml(w) +
      '<em>' + esc(weaponCountry(w) || weaponClass(w)) + '</em></div><small class="lp-desc">' + esc(weaponDesc(w)) + '</small>' + statsHtml(w) + '</div>';
    const big = info.querySelector('.lp-big');
    setPic(big, big, pic(selected), pending(selected));
    info.classList.toggle('nopic', !pic(selected) && !pending(selected));
  };
  const refreshPic = (id) => {
    const t = tiles.get(id) || chips.get(id);
    if (t) setPic(t.querySelector('.lp-pic'), t, pic(id), pending(id));
    if (id === selected) refreshInfo();
  };
  const off = thumbs ? thumbs.onThumb((id) => refreshPic(id)) : null;
  label();
  const offLang = onLang(() => { label(); api.refresh(); });

  const api = {
    el: root,
    get selected() { return selected; },
    setSelected(id) {
      if (id === selected || !WEAPONS[id]) return;
      selected = id;
      for (const [k, b] of tiles) { b.classList.toggle('on', k === id); b.setAttribute('aria-pressed', k === id ? 'true' : 'false'); }
      refreshInfo();
    },
    refresh() { for (const id of [...tiles.keys(), ...chips.keys()]) refreshPic(id); },
    destroy() { if (off) off(); if (typeof offLang === 'function') offLang(); root.remove(); },
  };
  api.refresh();
  if (opts.selected) api.setSelected(opts.selected);
  return api;
}
