// The start screen: three summary tiles (Mode, Map, Weapon) that open their side panels, the summary line, the
// online strip (1v1 online), the PLAY label and the small Settings / Help / Credits buttons. Static markup is in
// src/index.html (#menu); every string comes from src/menu_text.js.
import { mapKey } from './maps.js';
import { WEAPONS, PRIMARIES } from './config.js';
import { PRESETS } from './weather_presets.js';
import { t, tx, tAttr } from './menu_text.js';
import { mapName, weaponName, weatherLabel } from './text_data.js';
import { langButton } from './lang_ui.js';
import { mapArt } from './menu_map_art.js';
import { readBest } from './coop_best.js';
import { modeTile, summaryLine, playLabel, titleCase, weaponFacts, modeKey } from './menu_facts.js';

const $ = (id) => document.getElementById(id);
const PERSON = (x, c) => '<g fill="' + c + '"><circle cx="' + x + '" cy="9" r="5"/><path d="M' + (x - 8) + ' 30q0-14 8-14t8 14z"/></g>';
const MODE_ICON = {
  solo: PERSON(14, '#62d6ff') + '<g fill="#ff5b3a"><rect x="30" y="5" width="12" height="10" rx="2"/><path d="M28 30q0-13 8-13t8 13z"/></g>',
  lan: PERSON(14, '#62d6ff') + PERSON(34, '#ff5b3a'),
  team: PERSON(8, '#62d6ff') + PERSON(18, '#62d6ff') + PERSON(30, '#ff5b3a') + PERSON(40, '#ff5b3a'),
  coop: PERSON(16, '#62d6ff') + PERSON(32, '#7dff9a'),
};
// gear = a thick dashed ring; help and info = a ring with a letter
const RING = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">';
const SETTINGS_ICON = RING + '<circle cx="12" cy="12" r="7.5" stroke-width="4" stroke-dasharray="3.9 2"/><circle cx="12" cy="12" r="2.5"/></svg>';
const LETTER = (c) => RING + '<circle cx="12" cy="12" r="9.5"/><text x="12" y="17" text-anchor="middle" font-size="14" font-weight="700" fill="currentColor" stroke="none">' + c + '</text></svg>';
const HELP_ICON = LETTER('?'), CREDITS_ICON = LETTER('i');

function tile(id, labelKey) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'tile'; b.id = id;
  b.innerHTML = '<span class="ti-ic"></span><span class="ti-txt"><small></small><b></b><span class="ti-d"></span></span><span class="ti-go"></span>';
  tx(b.querySelector('small'), labelKey);
  tx(b.querySelector('.ti-go'), 'changeGo');
  return b;
}

const util = (b, icon, key, labelKey) => { b.innerHTML = icon + '<span></span>'; tx(b.lastChild, key); if (labelKey) tAttr(b, 'aria', labelKey); };

export function buildHome(g, { onMode, onMap, onWeapon, onSettings }) {
  const tiles = $('menuTiles');
  const mode = tile('tileMode', 'tileMode'), map = tile('tileMap', 'tileMap'), weapon = tile('tileWeapon', 'tileWeapon');
  tiles.append(mode, map, weapon);
  mode.addEventListener('click', () => onMode(mode));
  map.addEventListener('click', () => onMap(map));
  weapon.addEventListener('click', () => onWeapon(weapon));
  util($('settingsBtn'), SETTINGS_ICON, 'settings');
  util($('helpBtn'), HELP_ICON, 'help', 'helpAria');
  $('settingsBtn').addEventListener('click', () => onSettings($('settingsBtn')));
  const lang = Object.assign(document.createElement('button'), { type: 'button', className: 'util lang-btn', id: 'langBtn' });
  $('menuUtil').prepend(langButton(lang));
  $('hostBtn').innerHTML = '<b></b><small></small>';
  tx($('hostBtn').firstChild, 'onlineCreate'); tx($('hostBtn').lastChild, 'onlineCreateDesc');
  $('joinBtn').innerHTML = '<b></b><small></small>';
  tx($('joinBtn').firstChild, 'onlineJoin'); tx($('joinBtn').lastChild, 'onlineJoinDesc');
  tAttr($('roomCode'), 'aria', 'codeField');
  tx($('joinGo'), 'join');
  tx($('joinBack'), 'back');
  $('roomBig').firstChild.textContent = t('yourRoom');
  // Co-op Survival in one press; the next one is PLAY (with a buddy bot) or Create / Join a room
  tx($('coopBtn'), 'coopQuick');
  $('coopBtn').addEventListener('click', () => { g.audio.ui(); g.setSetting('mode', 'coop'); $('playBtn').focus({ preventScroll: true }); });
}

// the Credits button made by src/credits_panel.js gets the same look as the other small buttons
export function styleCreditsButton(b) { if (b) { b.className = 'util'; util(b, CREDITS_ICON, 'credits', 'credits'); } }

// host: the duel host's choices as a guest knows them ({ map, wx, rp }) or null
export function syncHome(g, { rules, host, wins }) {
  const s = g.settings, net = g.net, m = modeKey(s.mode);
  const guest = m === 'lan' && !!net.room && !net.host;
  const shownMap = mapKey(guest && host && host.map ? host.map : s.map);
  const mt = modeTile(s, guest && host && host.rp ? host.rp : rules);
  setTile('tileMode', MODE_ICON[m] ? '<svg viewBox="0 0 48 32" aria-hidden="true">' + MODE_ICON[m] + '</svg>' : '', mt.value, mt.detail);
  const wxKey = guest && host && host.wx ? host.wx : s.weather;
  const wx = Object.hasOwn(PRESETS, wxKey ?? '') ? titleCase(weatherLabel(wxKey)) : wxKey === 'random' ? t('randomWx') : titleCase(weatherLabel('clear'));
  const mapDetail = m === 'team' ? t('firstLobbyMap') : guest ? t('hostChoice') + ' · ' + wx : wx;
  setTile('tileMap', mapArt(shownMap), titleCase(mapName(shownMap)), mapDetail);
  $('tileMap').disabled = guest;
  const w = PRIMARIES.includes(s.primary) && Object.hasOwn(WEAPONS, s.primary) ? WEAPONS[s.primary] : WEAPONS.ar, f = weaponFacts(w);
  setTile('tileWeapon', null, weaponName(w), t('weaponDetail', { range: f.range, rate: f.rate.toLowerCase() }));
  $('menuSub').textContent = summaryLine(s, mapName(shownMap), wins, m === 'coop' ? readBest().wave : 0);
  $('coopBtn').hidden = m === 'coop';
  document.querySelector('.menu-frame')?.classList.toggle('m-coop', m === 'coop');
  const play = playLabel(s.mode, net);
  $('playBtn').textContent = play.text;
  $('playBtn').disabled = play.disabled;
  syncLan(net, m === 'lan');
}

function setTile(id, icon, value, detail) {
  const b = $(id);
  if (icon !== null && b._icon !== icon) { b._icon = icon; b.querySelector('.ti-ic').innerHTML = icon; }
  b.querySelector('b').textContent = value;
  b.querySelector('.ti-d').textContent = detail;
  b.setAttribute('aria-label', b.querySelector('small').textContent + ': ' + value + '. ' + detail + '. ' + t('change'));
}

export function setWeaponThumb(url) {
  const box = $('tileWeapon')?.querySelector('.ti-ic');
  if (!box) return;
  const img = box.querySelector('img');
  if (url && (!img || img.src !== url)) box.innerHTML = '<img alt="" draggable="false" src="' + url + '">';
  if (!url) box.innerHTML = '';
}

// the online strip: two big choices without a room, the code field while joining, the big code once in a room
function syncLan(net, lan) {
  const panel = $('lanPanel');
  panel.classList.toggle('hidden', !lan);
  if (!lan) return;
  const inRoom = !!net.room;
  const joining = !inRoom && !$('joinRow').classList.contains('hidden');
  panel.querySelector('.lan-pick').classList.toggle('hidden', inRoom || joining);
  if (inRoom) $('joinRow').classList.add('hidden');
  const big = $('roomBig');
  big.classList.toggle('hidden', !inRoom);
  if (inRoom) {
    big.firstChild.textContent = net.host ? t('yourRoom') : t('joined');
    big.lastChild.textContent = net.room;
  }
}

export function showJoin(on) {
  $('joinRow').classList.toggle('hidden', !on);
  $('lanPanel').querySelector('.lan-pick').classList.toggle('hidden', on);
  if (on) $('roomCode').focus();
}
