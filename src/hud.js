// DOM heads-up display and menus.
import { holdEndButtons } from './end_guard.js';
import { teamLike } from './menu_facts.js';
import { HIT_FEEL } from './config_gunfeel.js';
import { heartEdge } from './hit_feel.js';
import { horizontalFov } from './view_fov.js';
import { hurtAfterHit, hurtDecay } from './hurt_flash.js';
import * as THREE from 'three';
import { RULES } from './config.js';
import { buildLoadout, syncLoadout, startThumbs, slotsHtml, thumbVersion } from './hud_loadout.js';
import { setSimpleMarkup } from './hud_dom.js';
import { fitRoomKeyboard, roomFeedback } from './hud_room_feedback.js';
import { TeamPanel } from './hud_team_panel.js';
import { LobbyView } from './hud_lobby.js';
import { TeamHud } from './hud_team.js';
import { HelpView } from './hud_help.js';
import { HudCoach } from './hud_coach.js';
import { Minimap } from './hud_minimap.js';
import { MedalBanner } from './hud_medals.js';
import { rulesOf } from './rules.js';
import { rulesLabel } from './rules_ui.js';
import { crosshairShown, ammoShown, ammoLow } from './hud_rules.js';
import { ReloadHint } from './hud_reload_hint.js';
import { confirmQuit } from './hud_quit_confirm.js';
import { stockFull, stockShown } from './drone_stock.js';
import { droneTune } from './drone_rules.js';
import { underdogOf } from './duel_underdog.js';
import { mountTouchSettings } from './touch_settings.js';
import { mountKeybindSettings } from './keybind_ui.js';
import { nadeHudKey } from './keybind_hints.js';
import { mountCredits } from './credits_panel.js';
import { createSheet, closeAllSheets } from './menu_sheet.js';
import { buildModeSheet } from './menu_mode.js';
import { buildMapSheet } from './menu_map.js';
import { buildSettingsBlock } from './menu_settings.js';
import { buildHome, syncHome, showJoin, setWeaponThumb, styleCreditsButton } from './menu_home.js';
import { mountCareer } from './career_home.js';
import { getRules, bindRules } from './menu_rules.js';
import { createVeilHold } from './veil_hold.js';
import { VEIL_HOLD } from './config_prep.js';
import { winsFor, cleanWins } from './match_length.js';
import { sendOpts } from './menu_net.js';
import { mountSafariNotice } from './browser_notice.js';
import { injectAccessCss } from './access_css.js';
import { formatAccessOutput } from './access_settings.js';
import { updateCrosshairGap } from './access_crosshair.js';
import { resolveCameraMotion, cameraMotionForcedBy } from './camera_comfort.js';
import { motionScreenFlashMul, motionExplosionFlashMul, isReducedMotionSetting } from './access_motion.js';
import { REDUCED_MOTION } from './config_access.js';
import { t, onLang, relabel } from './menu_text.js';
import { tMsg } from './text_msg.js';
import { weaponName, guideTip, qualityName } from './text_data.js';
import { injectI18nCss } from './i18n_css.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();
const tt = t;

// DOM writes allocate a string (and, for innerHTML, nodes) on every assignment. Skip when the value is unchanged.
export function putText(el, value) {
  if (!el || el._tx === value) return false;
  el._tx = value;
  el.textContent = value;
  return true;
}
export function putHtml(el, value) {
  if (!el || el._ht === value) return false;
  el._ht = value;
  el.innerHTML = value;
  return true;
}
function putStyle(el, prop, value) {
  if (!el) return false;
  const bag = el._sy || (el._sy = {});
  if (bag[prop] === value) return false;
  bag[prop] = value;
  el.style[prop] = value;
  return true;
}
function putClass(el, name, on) {
  if (!el) return false;
  const bag = el._cl || (el._cl = {});
  if (bag[name] === on) return false;
  bag[name] = on;
  el.classList.toggle(name, on);
  return true;
}

import { COMBAT as C } from './config_combat.js';
import { DuelDeathCard } from './hud_death.js';
export class HUD {
  constructor(game) {
    this.game = game;
    this.bannerTok = 0;
    this.hurt = 0;
    this.slotKey = '';
    this.fpsT = 0; this.fpsN = 0;
    this._loadFloor = 0;
    this.roomText = roomFeedback(game.net);
    this._build();
    this.medals = new MedalBanner(game);
    this.deathCard = new DuelDeathCard(game); // duel: who shot you and from where (src/hud_death.js)
  }

  // fill a side panel with nodes owned by another view, then open or close it from its button
  _panel(sheet, nodes, from) {
    this.game.audio.ui();
    const list = nodes.filter(Boolean);
    if (!sheet.isOpen && list.length) sheet.body.replaceChildren(...list);
    sheet.toggle(from);
  }

  _build() {
    const g = this.game;
    injectAccessCss();
    bindRules(g);
    injectI18nCss();
    relabel(document);
    onLang(() => this._onLang());
    const frame = document.querySelector('#menu .menu-frame');
    const sheetOpts = { behind: frame };
    const ui = () => { g.audio.ui(); };
    // asset credits (CREDITS.md -> src/credits_data.js): a small button on the start screen, one scrollable sheet
    this.credits = mountCredits($('menuUtil'), { onOpen: ui, openWith: (b) => this._panel(this.creditsSheet, [...this.credits.body.children], b) });
    styleCreditsButton(this.credits.button);
    // the three side panels behind the start screen's tiles (src/menu_mode.js, menu_map.js, menu_weapon.js)
    this.modeSheet = buildModeSheet(g, sheetOpts);
    this.mapSheet = buildMapSheet(g, sheetOpts);
    this.weaponSheet = buildLoadout(g, { ...sheetOpts, openCredits: () => $('creditsBtn').click() });
    // Help and Credits show in the same panel; the pause menu keeps the Help overlay (src/hud_help.js)
    this.helpSheet = createSheet('sheetHelp', 'gControls', sheetOpts);
    this.creditsSheet = createSheet('sheetCredits', 'credits', sheetOpts);
    g.weaponThumbs.onThumb((id) => { if (id === g.settings.primary) setWeaponThumb(g.weaponThumbs.get(id)); });
    this.settingsSheet = createSheet('sheetSettings', 'settingsTitle', sheetOpts);
    const home = $('settingsHome') || Object.assign(document.createElement('div'), { id: 'settingsHome' });
    this.settingsSheet.body.appendChild(home);
    const open = (sheet) => (from) => { ui(); sheet.toggle(from); };
    this.career = mountCareer(g, { sheetOpts, ui }); // stars, ranks, the sticker book and the match goal
    buildHome(g, { onMode: open(this.modeSheet.sheet), onMap: open(this.mapSheet.sheet), onWeapon: open(this.weaponSheet.sheet), onSettings: open(this.settingsSheet) });
    mountSafariNotice();
    $('hostBtn').addEventListener('click', () => { ui(); g.lanHost(); });
    $('joinBtn').addEventListener('click', () => { ui(); showJoin(true); });
    $('joinBack').addEventListener('click', () => { ui(); showJoin(false); $('joinBtn').focus(); });
    $('joinGo').addEventListener('click', () => { ui(); $('roomCode').blur(); g.lanJoin($('roomCode').value); });
    $('roomCode').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('joinGo').click(); if (e.key === 'Escape') $('joinBack').click(); });
    $('roomCode').addEventListener('keyup', (e) => e.stopPropagation());
    $('roomCode').addEventListener('input', (e) => { const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); if (v !== e.target.value) e.target.value = v; });
    for (const screen of [$('menu'), $('lobby')]) fitRoomKeyboard(screen);
    // A paused match still owns a document-level touchmove guard.
    $('pause').addEventListener('touchmove', e => e.stopPropagation(), { passive: true });
    // settings (one block in four groups, moved between the Settings panel and the pause screen)
    const block = buildSettingsBlock();
    this.settingsEl = block.el;
    mountTouchSettings(g, block.controls);
    this.keybindUi = mountKeybindSettings(g, block.controls);
    home.appendChild(this.settingsEl);
    this.settingsEl.addEventListener('input', (e) => {
      const t = e.target, k = t.dataset.k;
      if (!k || t.tagName === 'SELECT') return; // a list fires input and then change: applied once, on change
      g.setSetting(k, t.type === 'checkbox' ? t.checked : t.type === 'range' ? parseFloat(t.value) : t.value);
    });
    this.settingsEl.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT' && e.target.dataset.k) g.setSetting(e.target.dataset.k, e.target.value); });
    // buttons
    const click = (id, fn) => $(id).addEventListener('click', () => { ui(); fn(); });
    click('playBtn', () => (teamLike(g.settings.mode) ? $('teamOfflineBtn')?.click() : g.startMatch()));
    click('resumeBtn', () => g.resume());
    click('restartBtn', () => g.startMatch());
    // team play: leave the room (lobby_team.js). A running solo match asks once more first: its stars would be lost
    click('quitBtn', () => { if (confirmQuit(g, $('quitBtn'))) (g.mode !== 'duel' ? g.teamLeave() : g.toMenu()); });
    // the controls help (src/hud_help.js builds it from src/help_data.js); reachable from the menu and pause
    this.help = new HelpView(g);
    this.coach = new HudCoach(g, this.help);
    click('helpBtn', () => { this.help.refresh(g.keybinds); this._panel(this.helpSheet, this.help.parts, $('helpBtn')); });
    click('helpPauseBtn', () => this.help.open());
    click('againBtn', () => g.startMatch());
    click('menuBtn', () => g.toMenu());
    document.querySelectorAll('button').forEach((b) => b.addEventListener('mouseenter', () => g.audio.ui(true)));
    // pips
    this.setPips(RULES.winsNeeded);
    // team play views (src/hud_team_panel.js, hud_lobby.js, hud_team.js); the TDM code wires their data
    this.teamPanel = new TeamPanel(g);
    g.hudLobby = new LobbyView(g, {});
    g.hudTeam = new TeamHud(g);
    this.minimap = new Minimap(g);
    this.reloadHint = new ReloadHint(g);
    this.syncSettings();
  }

  // a language switch: cached HUD strings are drawn again, the menus re-synced (src/i18n.js already re-labelled
  // every data-t element)
  // a language switch: drop the cached texts so the next frame writes them again, and re-fit the touch labels
  _onLang() {
    this._wname = this._nades = this._fragTime = this._flags = this._slotVer = undefined;
    this._remountKeybinds();
    this.syncSettings();
    if (this.game.input?.touchOn) this.game.input.layoutTouch();
  }

  // the key bindings panel (src/keybind_ui.js) is built in one language: build it again in place
  _remountKeybinds() {
    const old = this.keybindUi?.panel;
    if (!old?.parentNode) return;
    this.keybindUi.cancel();
    const next = mountKeybindSettings(this.game, old.parentNode);
    old.replaceWith(next.panel);
    this.keybindUi = next;
  }

  syncSettings() {
    const s = this.game.settings;
    for (const d of this.settingsEl.querySelectorAll('[data-k]')) {
      const k = d.dataset.k;
      if (d.type === 'checkbox') d.checked = !!s[k];
      else d.value = k === 'cameraMotion' ? resolveCameraMotion(s) : s[k]; // unset: show the mode in effect, not a blank
      const out = d.nextElementSibling;
      if (out && out.tagName === 'OUTPUT') {
        const acc = formatAccessOutput(k, s[k]);
        out.textContent = acc !== null ? acc : k === 'vol' || k === 'voiceVol' ? Math.round(s[k] * 100) + '%' : k === 'fov' ? this._fovText() : k === 'sens' || k === 'adsSens' || k === 'touchSens' ? (+s[k]).toFixed(2) : k === 'quality' && s[k] === 'auto' ? qualityName(this.game.qualityLevel) : '';
      }
    }
    // Camera movement under Reduced motion: the list is locked on Reduced and a line says why
    const cam = this.settingsEl.querySelector('select[data-k="cameraMotion"]'), why = this.settingsEl.querySelector('#camForced');
    if (cam && why) {
      const by = cameraMotionForcedBy(s), key = by === 'device' ? 'camForcedDevice' : 'camForcedSetting';
      cam.disabled = !!by; why.hidden = !by;
      if (by && why.dataset.t !== key) { why.dataset.t = key; why.textContent = tt(key); }
    }
    this.keybindUi?.sync?.();
    this.help?.refresh?.(this.game.keybinds);
    this._nades = -1;
    this._slotVer = -1;
    this.minimap?.sync();
    syncLoadout(s.primary);
    setWeaponThumb(this.game.weaponThumbs?.get(s.primary));
    const host = this.game.hostOpts || null;
    this.modeSheet.sync(host && host.rp, host && host.wn, host && host.drone);
    this.mapSheet.sync();
    this._syncTeamMenu(teamLike(s.mode));
    syncHome(this.game, { rules: getRules(), host, wins: this._menuWins() });
    sendOpts(this.game, getRules());
  }

  // the field of view in the menu is horizontal, for the shape the picture has now (src/view_fov.js)
  _fovText() {
    const g = this.game, aspect = (g.viewWidth ?? window.innerWidth) / (g.viewHeight ?? window.innerHeight);
    return Math.round(horizontalFov(g.settings.fov, aspect)) + '°';
  }
  syncFov() { // the window changed shape
    const out = this.settingsEl?.querySelector('[data-k="fov"]')?.nextElementSibling;
    if (out) putText(out, this._fovText());
  }

  // TEAM BATTLE: its panel (name, players, Create / Join a room) replaces the duel's; PLAY starts the offline
  // lobby with bots, and map and weather can still be changed there
  _syncTeamMenu(team) {
    const panel = $('teamPanel');
    if (panel) panel.classList.toggle('hidden', !team);
    if (this.teamPanel) this.teamPanel.sync();
  }

  show(id, v) {
    if (id === 'pause' && v) $('routeGuide').textContent = guideTip(this.game.mapKey);
    if (id === 'menu' && !v) closeAllSheets();
    if (id === 'end' && v) holdEndButtons($(id), $(id).classList.contains('hidden')); // src/end_guard.js
    $(id).classList.toggle('hidden', !v);
    if (id === 'hud' && !v && this._blur) { this._blur = 0; putStyle($('game'), 'filter', ''); }
    this.coach?.onShow(id, v);
  }
  _playAction() { syncHome(this.game, { rules: getRules(), host: this.game.hostOpts || null, wins: this._menuWins() }); }

  setLan(status, share) {
    setSimpleMarkup($('lanStatus'), this.roomText(status));
    setSimpleMarkup($('lanShare'), share);
    this._playAction();
  }
  // level: '' | 'warn' | 'bad' (round trip over NET.pingWarn / NET.pingBad)
  setNet(text, level = '') { const el = $('net'); if (el.textContent !== text) el.textContent = text; if ((el.dataset.lv || '') !== level) { el.dataset.lv = level; el.className = level; } }
  // the dropped-hit warning (src/net_sync.js): text, or '' to clear
  setNetWarn(text) { const el = $('netWarn'); if (el.textContent !== text) el.textContent = text; el.classList.toggle('hidden', !text); }
  // the "new version available" menu banner (src/version_check.js): text, or '' to hide
  setVersionBanner(text) { const el = $('versionBanner'), t = $('versionText'); if (t.textContent !== text) t.textContent = text; el.classList.toggle('hidden', !text); }
  setFoe(name) { $('foeName').textContent = name; }

  loadingStart(text = t('loadStarting')) {
    this._loadFloor = 0;
    const el = $('loading');
    if (el) {
      el.classList.remove('map-progress');
      el.classList.remove('hidden');
    }
    this.loading(0, text);
  }

  loading(p, text) {
    this._dropVeilHold(); // a new load owns the overlay: a hold left from the last deploy must not hide it
    const raw = Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;
    const next = Math.max(this._loadFloor || 0, raw);
    this._loadFloor = next;
    const pct = Math.round(next * 100);
    const bar = $('loadbar');
    if (bar) {
      bar.style.width = pct + '%';
      bar.parentElement?.setAttribute('aria-valuenow', pct);
    }
    const pctEl = $('loadpct');
    if (pctEl) pctEl.textContent = pct + '%';
    const txtEl = $('loadtext');
    if (txtEl && text) {
      txtEl.textContent = tMsg(text
        .replace(/^(Loading|Downloading) (tex-|sky-|props-|vehicles|weapons|audio).*/i, 'Downloading map')
        .replace(/^(Prepared|Preparing) (tex-|sky-|props-|vehicles|weapons|audio).*/i, 'Preparing arena artwork'));
    }
  }
  // At the end of a match deploy the overlay stays until the game draws steadily (src/veil_hold.js): whatever the
  // first frames of the arena still cost is spent behind it, and the countdown the player sees runs smoothly.
  loadingDone() {
    this._loadFloor = 0;
    const g = this.game;
    if (g?._inMatch?.() && !g.menuScene && !g.manual && !this._veilHold) {
      this._veilHold = createVeilHold(VEIL_HOLD, performance.now());
      this._veilTimer = setTimeout(() => this._hideLoading(), VEIL_HOLD.capMs + 100);
      return;
    }
    if (!this._veilHold) this._hideLoading();
  }
  // one drawn frame (src/main.js _tick): the overlay goes once the hold is satisfied
  veilFrame(intervalMs, nowMs) {
    if (this._veilHold?.frame(intervalMs, nowMs)) this._hideLoading();
  }
  // the overlay at once (leaving the match, a failed load)
  endVeil() { if (this._veilHold) this._hideLoading(); }
  _dropVeilHold() {
    if (this._veilTimer) clearTimeout(this._veilTimer);
    this._veilTimer = null; this._veilHold = null;
  }
  _hideLoading() {
    this._dropVeilHold();
    const el = $('loading');
    if (el) {
      el.classList.add('hidden');
      el.classList.remove('map-progress');
    }
    startThumbs(this.game);
  }

  banner(title, sub, cls, dur) {
    const el = $('banner');
    el.className = 'show ' + (cls || '');
    el.querySelector('h2').textContent = title;
    el.querySelector('p').textContent = sub || '';
    const tok = ++this.bannerTok;
    if (dur) this.game.later(dur, () => { if (tok === this.bannerTok) el.classList.remove('show'); });
  }
  hideBanner() { this.bannerTok++; $('banner').classList.remove('show'); }

  count(text) {
    const el = $('count');
    el.textContent = text;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }

  // weight 0..1: a heavy hit draws a larger marker (src/hit_feel.js); a kill has its own shape
  hitmarker(kind, weight = 0) {
    if (!rulesOf(this.game).hud.markers) return; // realistic: the hit sound stays, the marker goes
    const el = $('hitmarker');
    el.className = '';
    void el.offsetWidth;
    const [lo, hi] = HIT_FEEL.scale;
    el.style.setProperty('--hs', (lo + (hi - lo) * weight).toFixed(2));
    el.className = 'show ' + (kind || '');
  }

  // a faint "pending" hit marker for a remote-human hit, shown at the shooter's local detection; the receipt
  // upgrades it to hitmarker() above. Returns the element so the receipt / timeout can drop it quietly.
  pendingHit(head) {
    if (!rulesOf(this.game).hud.markers) return null;
    const el = document.createElement('i');
    if (head) el.className = 'head';
    $('pending').appendChild(el);
    return el;
  }
  dropPending(el) {
    if (!el || el.parentNode !== $('pending')) return;
    el.classList.add('off');
    setTimeout(() => el.remove(), 260);
  }
  clearPending() {
    for (const el of [...$('pending').children]) el.remove();
  }

  num(worldPos, amount, head) {
    if (!rulesOf(this.game).hud.numbers) return;
    const cam = this.game.camera;
    _v.copy(worldPos).project(cam);
    const w = this.game.viewWidth ?? window.innerWidth, h = this.game.viewHeight ?? window.innerHeight;
    let x = (_v.x * 0.5 + 0.5) * w, y = (-_v.y * 0.5 + 0.5) * h;
    if (_v.z > 1) { x = w / 2; y = h / 2; }
    // beside the hit, never on it: the target and how it reacts stay in view
    const step = HIT_FEEL.steps[this._numStep = ((this._numStep ?? -1) + 1) % HIT_FEEL.steps.length];
    x = Math.min(w - 80, Math.max(80, x + HIT_FEEL.beside[0] + step[0]));
    y = Math.min(h - 80, Math.max(80, y + HIT_FEEL.beside[1] + step[1]));
    const s = document.createElement('span');
    if (head) s.className = 'head';
    s.textContent = Math.round(amount);
    s.style.left = x + 'px'; s.style.top = y + 'px';
    $('nums').appendChild(s);
    setTimeout(() => s.remove(), 760);
    return s;
  }

  // more pellets of the same blast: its number counts up in place
  numAdd(el, amount, head) {
    if (!el) return;
    el.textContent = Math.round(amount);
    if (head) el.className = 'head';
  }

  damageDir(deg) {
    const i = document.createElement('i');
    i.style.transform = 'rotate(' + deg + 'deg)';
    $('dmgdir').appendChild(i);
    setTimeout(() => i.remove(), 1100);
  }

  flashHurt(amount) {
    this.hurt = hurtAfterHit(this.hurt, amount, motionScreenFlashMul(this.game.settings));
  }

  setScope(v) { $('scope').style.opacity = v ? 1 : 0; }

  // Large-map seek pip (src/seek.js): alpha 0 hides it; x in -1..1 across the strip; edge = pinned.
  setSeek(alpha, x, edge, dist) {
    const el = $('seek');
    if (!el) return;
    el.style.opacity = alpha > 0.01 ? alpha.toFixed(2) : 0;
    if (!(alpha > 0.01)) return;
    el.firstElementChild.style.left = ((x + 1) * 50).toFixed(1) + '%';
    el.classList.toggle('edge', !!edge);
    el.lastElementChild.textContent = '~' + Math.round(dist / 5) * 5 + ' M';
  }

  toast(text, dur) {
    const el = $('toast');
    el.textContent = tMsg(text);
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), dur || 2600);
  }

  // one pip per round to win (the match length, src/match_length.js)
  setPips(n) {
    for (const id of ['pipsYou', 'pipsFoe']) {
      const box = $(id);
      if (box.children.length === n) continue;
      box.replaceChildren(...Array.from({ length: n }, () => document.createElement('i')));
    }
  }

  // rounds to win as the start screen shows them: a duel guest sees the host's choice
  _menuWins() {
    const g = this.game, host = g.hostOpts;
    return host && g.net?.room && !g.net.host ? cleanWins(host.wn) : winsFor(g.settings.length);
  }

  setScore(a, b) {
    $('pipsYou').querySelectorAll('i').forEach((p, i) => p.classList.toggle('on', i < a));
    $('pipsFoe').querySelectorAll('i').forEach((p, i) => p.classList.toggle('on', i < b));
  }

  showEnd(win, a, b, st) {
    const t = $('endTitle'), tr = tt;
    t.textContent = win ? tr('victory') : tr('defeat');
    t.className = win ? 'win' : 'lose';
    $('endSub').textContent = win ? tr('endWinSub') : tr('endLoseSub');
    $('endYou').textContent = a; $('endFoe').textContent = b;
    $('stAcc').textContent = st.shots ? Math.round((st.hits / st.shots) * 100) + '%' : '—';
    $('stHead').textContent = st.heads;
    $('stDmg').textContent = Math.round(st.dealt);
    $('stTaken').textContent = Math.round(st.taken);
    this.show('end', true);
    this.medals?.fillDuel(win, a, b, st);
  }

  // per-frame refresh while playing. Strings and HTML are built only when the shown value changes.
  update(dt) {
    const g = this.game, p = g.player, bot = g.bot, ar = g.arsenal;
    this.deathCard?.update();
    const hp = Math.max(0, Math.ceil(p.hp)), fhp = Math.max(0, Math.ceil(bot.hp));
    if (hp !== this._hp) {
      this._hp = hp;
      const w = hp + '%';
      putText($('hpnum'), hp);
      putText($('hpy'), hp);
      putStyle($('hpybar'), 'width', w);
      putStyle($('hpbar').firstElementChild, 'width', w);
      putClass($('hpbar'), 'low', hp <= 35);
    }
    const flags = rulesOf(g).hud;
    if (flags !== this._flags) this._applyFlags(flags, rulesOf(g).id);
    if (fhp !== this._fhp) { this._fhp = fhp; putText($('hpf'), fhp); putStyle($('hpfbar'), 'width', fhp + '%'); }
    // stamina / breath: one bar, only shown while not full. Scoped, the aim_optics breath budget is what runs
    // out first and what the sway follows, so the bar shows the lower of the two (they are the same timer's
    // state, not a second guess) and turns orange while the aim is exhausted.
    const sta = p.stamina, sf = sta.frac, br = sta.breath, sb = $('stbar');
    const bar = p.scoped ? Math.min(sf, br.value) : sf;
    const barDeci = Math.round(bar * 1000);
    if (barDeci !== this._barDeci) { this._barDeci = barDeci; putStyle(sb.firstElementChild, 'width', (barDeci / 10) + '%'); }
    putClass(sb, 'on', (bar < 0.995 || sf < 0.995) && p.alive);
    putClass(sb, 'out', p.scoped ? br.state === 'exhausted' || sta.exhausted : sta.exhausted);
    const shield = underdogOf(g); // a duel's underdog shield: a gold frame on the health bar it protects (src/duel_underdog.js)
    putClass($('hpybar'), 'shield', shield.me < 1); putClass($('hpfbar'), 'shield', shield.foe < 1);
    const t = Math.max(0, Math.ceil(g.roundTime));
    putClass($('timer'), 'hold', g.mode === 'duel' && g.state === 'live' && !!(g._hold && g._hold.held)); // the clock waits for a drone
    if (t !== this._sec) {
      this._sec = t;
      const s = t % 60;
      putText($('timer'), Math.floor(t / 60) + ':' + (s < 10 ? '0' : '') + s);
      putClass($('timer'), 'low', t <= 10);
    }
    const st = ar.states[ar.current], d = st.def;
    if (d.name !== this._wname) { this._wname = d.name; putText($('wname'), weaponName(d)); }
    // the spy drone in hand: the drones left this match where the rounds would be (src/drone_stock.js)
    const drones = d.id === 'drone' && g.specials?.stock ? stockShown(g.specials.stock.left(g.myId)) : null;
    if (drones !== null) {
      if (this._ammo !== 'd' + drones) { this._ammo = 'd' + drones; this._reserve = ''; putText($('ammoCur'), drones); putText($('ammoRes'), '/ ' + stockFull(droneTune(g).drone.perMatch)); }
    } else if (d.melee) {
      if (this._ammo !== '—') { this._ammo = '—'; this._reserve = ''; putText($('ammoCur'), '—'); putText($('ammoRes'), ''); }
    } else if (st.ammo !== this._ammo || st.reserve !== this._reserve) {
      this._ammo = st.ammo; this._reserve = st.reserve;
      putText($('ammoCur'), st.ammo); putText($('ammoRes'), st.reserve);
    }
    putClass($('ammo'), 'low', drones !== null ? drones <= Math.min(2, droneTune(g).drone.perMatch / 4) : ammoLow(st, d)); // not red while the magazine is out (src/hud_rules.js)
    if (flags.ammo !== 'always') putStyle($('ammo'), 'opacity', ammoShown(flags, { now: g.time, peekAt: ar.peekAt, reloading: st.reloading, melee: d.melee }) ? 1 : 0);
    putStyle($('reload'), 'opacity', st.reloading ? 1 : 0);
    this.reloadHint?.update(flags.markers);
    const ver = thumbVersion();
    if (this._slotsDirty(ar.slots, ar.current, ver)) {
      const ids = this._slotIds || (this._slotIds = []);
      ids.length = ar.slots.length;
      for (let i = 0; i < ar.slots.length; i++) ids[i] = ar.slots[i];
      this._slotCur = ar.current; this._slotVer = ver;
      this.slotKey = ids.join(',') + '|' + ar.current + '|' + ver;
      putHtml($('slots'), slotsHtml(ar.slots, ar.current, g.keybinds));
    }
    const fuse = ar.heldFrag?.holder ? Math.max(0, ar.heldFrag.fuse).toFixed(1) : '';
    if (fuse !== this._fragTime) {
      this._fragTime = fuse;
      putText($('fragCue'), fuse ? tt('hudFragFuse', { s: fuse }) : '');
      putClass($('fragCue'), 'urgent', !!fuse && Number(fuse) <= C.urgent);
      if (g.input.tb?.nade) putText(g.input.tb.nade, fuse || tt('tb.nade'));
    }
    if (ar.grenades !== this._nades) {
      this._nades = ar.grenades;
      putHtml($('nade'), tt('hudFrag') + ' <b>' + '●'.repeat(ar.grenades) + '○'.repeat(Math.max(0, RULES.grenades - ar.grenades)) + '</b> <span style="opacity:.6">' + nadeHudKey(g.keybinds) + '</span>');
    }
    const blur = p.alive ? Math.round(C.blur * 10 * (p.concussion || 0) / C.concussion * motionExplosionFlashMul(g.settings)) / 10 : 0;
    if (blur !== this._blur) { this._blur = blur; putStyle($('game'), 'filter', blur ? 'blur(' + blur + 'px)' : ''); }
    // crosshair
    const ch = $('crosshair');
    const hide = !crosshairShown(flags, { ads: ar.ads, alive: p.alive, roundEnd: g.state === 'roundEnd', throwing: !!ar.heldFrag?.holder });
    putStyle(ch, 'opacity', hide ? 0 : 1);
    if (!hide) {
      const spread = ar.spread(p) * Math.PI / 180;
      const gap = Math.round(4 + Math.tan(spread) / Math.tan(g.camera.fov * Math.PI / 360) * ((g.viewHeight ?? window.innerHeight) / 2));
      this._gap = gap;
      updateCrosshairGap(ch, gap, g.settings);
    }
    this.hurt = hurtDecay(this.hurt, dt);
    const hurtQ = Math.round(this.hurt * 50) / 50;
    if (hurtQ !== this._hurtQ) { this._hurtQ = hurtQ; putStyle($('hurt'), 'opacity', hurtQ); }
    const rm = isReducedMotionSetting(g.settings);
    const lowOp = p.alive && p.hp <= 35 ? (rm ? REDUCED_MOTION.lowHpSteady : Math.round(heartEdge(g.time, g.heartAt ?? -9) * 25) / 25) : (p.alive ? 0 : (rm ? REDUCED_MOTION.deadTint : 0.9));
    if (lowOp !== this._lowOp) { this._lowOp = lowOp; putStyle($('lowhp'), 'opacity', lowOp); }
    this.coach?.update(dt);
    this.minimap.update(dt);
    this.medals?.update(dt);
    this.career?.update(dt);
  }

  // Drawn-frame FPS readout: called from main.js only when a frame is rendered,
  // so the frame gate (battery saver) reports drawn FPS rather than simulation ticks.
  countFrame(dt) {
    if (!(dt > 0)) return;
    this.fpsT += dt; this.fpsN++;
    if (this.fpsT > 0.5) {
      if (this.game.settings.showFps) putText($('fps'), Math.round(this.fpsN / this.fpsT) + ' FPS');
      this.fpsT = 0; this.fpsN = 0;
    }
  }

  // the preset's fixed parts of the HUD: its name under the clock, the opponent's health bar, the ammo counter
  _applyFlags(flags, id) {
    this._flags = flags;
    const tag = $('rulesTag');
    if (tag) { tag.textContent = rulesLabel(id); tag.classList.toggle('hidden', id === 'standard'); }
    const foe = $('hpf')?.closest('.side');
    if (foe) foe.style.visibility = flags.foeHealth ? '' : 'hidden';
    if (flags.ammo === 'always') putStyle($('ammo'), 'opacity', 1);
  }

  _slotsDirty(slots, current, ver) {
    const prev = this._slotIds;
    if (this._slotVer !== ver || this._slotCur !== current || !prev || prev.length !== slots.length) return true;
    for (let i = 0; i < slots.length; i++) if (prev[i] !== slots[i]) return true;
    return false;
  }
};
