// Host controls of the team lobby: teams (Humans vs bots / mixed), map, weather, weather changes (+ start clear), rules preset (+ reflected friendly fire), team size, bots fill, bot difficulty per team, kill and
// time limits, Balance. Real <select> / checkbox / <button> elements with fixed ids, so tests can set .value
// and dispatch 'change'. Everyone sees them; only the host can change them (disabled for the others).

import { DIFFICULTY, WEATHER } from './config.js';
import { PRESETS } from './weather_presets.js';
import { MAPS, MAP_ORDER } from './maps.js';
import { DOM } from './dom_config.js';
import { CTF } from './config_ctf.js';
import { COOP } from './config_coop.js';
import { offersCtf } from './lobby_state.js';
import { t as tc } from './ctf_text.js';
import { RULE_IDS } from './config_rules.js';
import { rulesLabel } from './rules_ui.js';
import { streaksOn } from './streaks_rules.js';
import { lengthOfRules } from './match_length.js';
import { mapChoices } from './hud_team_format.js';
import { lobbyCheck } from './killcam_hud.js';
import { cleanDroneId } from './drone_rules.js';
import { WX_CHANGE } from './config_weather_change.js';
import { T, el, button, fillSelect, setValue, setChecked, setDisabled, setHidden, setText, call } from './hud_dom.js';
import { t, tx } from './menu_text.js';
import { diffLabel, weatherLabel, guideTip } from './text_data.js';

const diffOptions = () => Object.keys(DIFFICULTY).map((k) => ({ value: k, label: diffLabel(k) }));
const wxOptions = () => WEATHER.choices.map((k) => ({ value: k, label: PRESETS[k] ? weatherLabel(k) : t('lbs.random') }));
const wxcOptions = () => WX_CHANGE.choices.map((k) => ({ value: k, label: `${t('wxc_' + k)} · ${t('wxc_' + k + 'Desc')}` }));
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

// [key, label text key, id, kind]; kind 'num' sends a number, 'str' a string, 'flag' a boolean ('1' / '0')
const FIELDS = [
  ['hvb', 'lbs.teams', 'lobbyTeams', 'flag'],
  ['mode', 'tileMode', 'lobbyMode', 'str'],
  ['map', 'tileMap', 'lobbyMap', 'str'],
  ['wx', 'weather', 'lobbyWeather', 'str'],
  ['wxc', 'wxChange', 'lobbyWxChange', 'str'],
  ['rp', 'rules', 'lobbyRules', 'str'],
  ['size', 'lbs.size', 'lobbySize', 'num'],
  ['len', 'lbs.length', 'lobbyLength', 'str'],
  ['kills', 'lbs.kills', 'lobbyKills', 'num'],
  ['mins', 'lbs.mins', 'lobbyMins', 'num'],
  ['limit', 'lbs.limit', 'lobbyLimit', 'num'],
  ['caps', 'ctfCaps', 'lobbyCaps', 'num'],
  ['diff0', 'lbs.diff0', 'lobbyDiff0', 'str'],
  ['diff1', 'lbs.diff1', 'lobbyDiff1', 'str'],
];
const killsLabel = (n) => t('lbs.killsN', { n });
const minsLabel = (n) => t('lbs.minsN', { n });


export class LobbySettings {
  // cb: () => callbacks object; isHost: () => whether this client may change the settings now
  constructor(cb, isHost) {
    this.el = el('section', 'lb-set');
    const h = tx(el('h3'), 'lbs.title');
    this.who = el('span');
    h.appendChild(this.who);
    const grid = el('div', 'lb-grid');
    this.sel = {};
    this.lab = {};
    for (const [key, label, id, kind] of FIELDS) {
      const s = el('select', 'tm-select');
      s.id = id;
      const l = tx(el('label'), label);
      l.htmlFor = id;
      this.lab[key] = l;
      grid.append(l, s);
      const val = () => (kind === 'num' ? Number(s.value) : kind === 'flag' ? s.value === '1' : s.value);
      s.addEventListener('change', () => { if (isHost()) call(cb().onSet, key, val()); });
      this.sel[key] = s;
    }
    const chk = el('label', 'lb-chk');
    this.fill = el('input');
    this.fill.type = 'checkbox'; this.fill.id = 'lobbyFill';
    chk.append(this.fill, tx(el('span'), 'lbs.fill'));
    chk.style.gridColumn = '1 / -1';
    grid.appendChild(chk);
    this.fill.addEventListener('change', () => { if (isHost()) call(cb().onSet, 'fill', this.fill.checked); });
    const sc = el('label', 'lb-chk');
    this.wxsc = el('input');
    this.wxsc.type = 'checkbox'; this.wxsc.id = 'lobbyWxStartClear';
    sc.append(this.wxsc, tx(el('span'), 'wxStartClear'));
    sc.style.gridColumn = '1 / -1';
    grid.appendChild(sc);
    this.wxsc.addEventListener('change', () => { if (isHost()) call(cb().onSet, 'wxsc', this.wxsc.checked); });
    const companion = el('label', 'lb-chk');
    this.companions = el('input');
    this.companions.type = 'checkbox'; this.companions.id = 'lobbyCompanions';
    companion.append(this.companions, tx(el('span'), 'lbs.companions'));
    companion.style.gridColumn = '1 / -1';
    grid.appendChild(companion);
    this.companions.addEventListener('change', () => { if (isHost()) call(cb().onSet, 'companions', this.companions.checked); });
    const sp = el('label', 'lb-chk');
    this.specials = el('input');
    this.specials.type = 'checkbox'; this.specials.id = 'lobbySpecials'; this.specials.checked = true;
    sp.append(this.specials, tx(el('span'), 'lbs.specials'));
    sp.style.gridColumn = '1 / -1';
    grid.appendChild(sp);
    this.specials.addEventListener('change', () => { if (isHost()) call(cb().onSet, 'specials', this.specials.checked); });
    this.kc = lobbyCheck(grid, 'lobbyKillcam', 'kcHost', (on) => { if (isHost()) call(cb().onSet, 'kc', on); }); // the kill replay
    const ks = el('label', 'lb-chk');
    this.ks = el('input');
    this.ks.type = 'checkbox'; this.ks.id = 'lobbyStreaks';
    ks.append(this.ks, el('span', null, t('ks_lobbySwitch')));
    ks.style.gridColumn = '1 / -1';
    grid.appendChild(ks);
    this.ks.addEventListener('change', () => { if (isHost()) call(cb().onSet, 'ks', this.ks.checked); });
    const ff = el('label', 'lb-chk');
    this.rff = el('input');
    this.rff.type = 'checkbox'; this.rff.id = 'lobbyRff';
    ff.append(this.rff, tx(el('span'), 'lbs.rff'));
    ff.style.gridColumn = '1 / -1';
    grid.appendChild(ff);
    this.rff.addEventListener('change', () => { if (isHost()) call(cb().onSet, 'rff', this.rff.checked); });
    const na = el('label', 'lb-chk');
    this.noAssist = el('input');
    this.noAssist.type = 'checkbox'; this.noAssist.id = 'lobbyNoAssist';
    na.append(this.noAssist, tx(el('span'), 'lobbyNoAssist'));
    na.style.gridColumn = '1 / -1';
    grid.appendChild(na);
    this.noAssist.addEventListener('change', () => { if (isHost()) call(cb().onSet, 'noAssist', this.noAssist.checked); });
    // the drone rule (src/drone_rules.js): ticked = the drone as it was before the sorties
    this.drone = lobbyCheck(grid, 'lobbyClassicDrone', 'classicDrone', (on) => { if (isHost()) call(cb().onSet, 'drone', on ? 'classic' : 'sortie'); });
    this.balance = tx(button('ghost', '', 'lobbyBalance'), 'lbs.balance');
    this.balance.addEventListener('click', () => { if (isHost()) call(cb().onBalance); });
    this.guide = el('p');
    this.guide.style.cssText = 'color:#ffdb83;font-size:14px;line-height:1.4;margin:8px 0';
    this.el.append(h, this.guide, grid, this.balance);
    this.fillStatic();
  }

  // the fixed lists, in the current language (again after a language switch)
  fillStatic() {
    fillSelect(this.sel.wx, wxOptions());
    fillSelect(this.sel.wxc, wxcOptions());
    fillSelect(this.sel.rp, RULE_IDS.map((k) => ({ value: k, label: rulesLabel(k) })));
    fillSelect(this.sel.size, range(T.maxTeam).map((n) => ({ value: n, label: n + ' v ' + n })));
    fillSelect(this.sel.kills, T.killOptions.map((n) => ({ value: n, label: killsLabel(n) })));
    fillSelect(this.sel.mins, T.minOptions.map((n) => ({ value: n, label: minsLabel(n) })));
    fillSelect(this.sel.limit, DOM.limitOptions.map((n) => ({ value: n, label: String(n) })));
    fillSelect(this.sel.diff0, diffOptions());
    fillSelect(this.sel.diff1, diffOptions());
  }

  // opts.hold: the current map offers Hold (placePoints succeeded); opts.holdMode: 'tdm' | 'hold'
  render(lobby, isHost, opts = {}) {
    const size = Number(lobby.size) || 1;
    const hold = opts.hold === true;
    // the host's own map decides; a member cannot ask, and the host's choice is what it sees
    const holdOk = hold || opts.holdMode === 'hold';
    // Capture the Flag: only on the maps in CTF_CAPABLE_MAPS (config_ctf.js)
    const ctfOn = offersCtf(lobby.map), ctfOk = ctfOn || lobby.mode === 'ctf';
    const coopMode = lobby.mode === 'coop', crowd = !coopMode && (lobby.members || []).length > COOP.humansMax;
    fillSelect(this.sel.mode, [
      { value: 'tdm', label: t('lbs.tdm') },
      { value: 'hold', label: t(holdOk ? 'lbs.hold' : 'lbs.holdNo'), disabled: !hold },
      { value: 'ctf', label: tc(ctfOk ? 'ctfMode' : 'ctfModeNo'), disabled: !ctfOn },
      { value: 'coop', label: t(crowd ? 'coop.lobbyFull' : 'coop.lobby'), disabled: crowd },
    ]);
    fillSelect(this.sel.caps, CTF.capsOptions.map((n) => ({ value: n, label: n === 1 ? tc('ctfCaps1') : tc('ctfCapsN', { n }) })));
    fillSelect(this.sel.map, mapChoices(MAP_ORDER, MAPS, size, T.narrowMaps, T.narrowMaxTeam, lobby.map)
      .map((c) => ({ value: c.key, label: c.label, disabled: c.disabled })));
    setText(this.guide, guideTip(lobby.map));
    const rules = lobby.rules || {};
    const diff = Array.isArray(lobby.diff) ? lobby.diff : [];
    // a value from the host that is not in the fixed lists (e.g. a custom kill limit) still shows
    this._ensure(this.sel.kills, rules.kills, killsLabel);
    this._ensure(this.sel.mins, rules.mins, minsLabel);
    if (Number.isFinite(rules.limit)) this._ensure(this.sel.limit, rules.limit, (n) => String(n));
    const holdMode = lobby.mode === 'hold', ctfMode = lobby.mode === 'ctf';
    setHidden(this.lab.limit, !holdMode);
    setHidden(this.sel.limit, !holdMode);
    // Capture the Flag: a capture limit instead of the kill limit
    setHidden(this.lab.caps, !ctfMode); setHidden(this.sel.caps, !ctfMode);
    setHidden(this.lab.kills, ctfMode || coopMode); setHidden(this.sel.kills, ctfMode || coopMode);
    // Co-op Survival has one team, no clock and no limits
    setText(this.lab.diff1, t(coopMode ? 'coop.enemies' : 'lbs.diff1'));
    for (const k of ['hvb', 'size', 'len', 'mins', 'diff0']) { setHidden(this.lab[k], coopMode); setHidden(this.sel[k], coopMode); }
    setHidden(this.fill.parentNode, coopMode); setHidden(this.companions.parentNode, coopMode); setHidden(this.kc.parentNode, coopMode); setHidden(this.balance, coopMode);
    if (Number.isFinite(rules.caps)) this._ensure(this.sel.caps, rules.caps, (n) => tc('ctfCapsN', { n }));
    // Humans vs bots applies while the humans fit on one team (lobby_state.js together)
    const members = Array.isArray(lobby.members) ? lobby.members.length : 0, hvb = lobby.hvb === true, fits = members <= T.maxTeam;
    fillSelect(this.sel.hvb, [
      { value: '1', label: t(hvb && !fits ? 'lbs.hvbFull' : 'lbs.hvb') },
      { value: '0', label: t('lbs.mixed') },
    ]);
    // Standard / Quick (src/match_length.js); other limits show as Custom (not a choice)
    const len = lengthOfRules(rules);
    fillSelect(this.sel.len, [
      { value: 'standard', label: holdMode || ctfMode ? t('lbs.stdMins', { mins: T.mins }) : t('lbs.stdTdm', { kills: T.kills, mins: T.mins }) },
      { value: 'quick', label: holdMode || ctfMode ? t('lbs.quickHold', { mins: T.quickMins }) : t('lbs.quickTdm', { kills: T.quickKills, mins: T.quickMins }) },
      ...(len === 'custom' ? [{ value: 'custom', label: t('lbs.custom'), disabled: true }] : []),
    ]);
    const values = {
      len, hvb: hvb ? '1' : '0',
      mode: holdMode ? 'hold' : ctfMode ? 'ctf' : coopMode ? 'coop' : 'tdm', map: lobby.map, wx: lobby.wx, wxc: lobby.wxc || 'auto', rp: rules.rp || 'standard', size,
      kills: rules.kills, mins: rules.mins, limit: Number.isFinite(rules.limit) ? rules.limit : DOM.limit,
      caps: Number.isFinite(rules.caps) ? rules.caps : CTF.caps,
      diff0: diff[0], diff1: diff[1],
    };
    for (const [key] of FIELDS) {
      setValue(this.sel[key], values[key]);
      setDisabled(this.sel[key], !isHost);
    }
    setDisabled(this.sel.hvb, !isHost || !!lobby.live);
    setChecked(this.wxsc, lobby.wxsc === true);
    setDisabled(this.wxsc, !isHost || lobby.wxc === 'off');
    setChecked(this.fill, !!lobby.fill);
    setDisabled(this.fill, !isHost);
    setChecked(this.companions, rules.companions === true);
    setDisabled(this.companions, !isHost || !!lobby.live);
    setChecked(this.specials, rules.specials !== false);
    setDisabled(this.specials, !isHost);
    setChecked(this.kc, rules.kc !== false);
    setDisabled(this.kc, !isHost);
    setChecked(this.ks, streaksOn(rules));
    setDisabled(this.ks, !isHost);
    setChecked(this.rff, rules.rff === true);
    setDisabled(this.rff, !isHost || !rules.rp);
    setChecked(this.drone, cleanDroneId(rules.drone) === 'classic');
    setDisabled(this.drone, !isHost);
    setChecked(this.noAssist, rules.noAssist === true);
    setDisabled(this.noAssist, !isHost);
    setDisabled(this.balance, !isHost || (hvb && fits)); // Balance is the mixed arrangement's button
    setText(this.who, isHost ? '' : t('lbs.hostDecides'));
  }

  _ensure(sel, v, label) {
    if (!Number.isFinite(v) || [...sel.options].some((o) => Number(o.value) === v)) return;
    const opts = [...sel.options].map((o) => ({ value: Number(o.value), label: o.textContent }));
    fillSelect(sel, [...opts, { value: v, label: label(v) }].sort((a, b) => a.value - b.value));
  }
}
