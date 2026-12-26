// Team Deathmatch: match set-up and the per-frame hook. Mixed into Game.
//   game.teamStart(o, remote)  o: { id, map, wx, ws, t0, dur, rules, roster: [{ id, n, team, bot, diff }], sc }
//       host / offline (remote false): builds the match, broadcasts 'start' (mode 'tdm') online. t0, when the
//       match goes live, lies TEAM.startCountdown s ahead (practice: now); until then everyone counts down at the
//       spawn (src/team_countdown.js). Nothing is announced here: the banner, 5-4-3-2-1 and "Fight" come from the
//       first frames after the loading overlay has gone (_modeClock).
//       clients: the host's 'start' (net_game.js -> _tdmStartMsg, after the soldier pool is ready). A 'start'
//       carrying sc is a late join: the joiner waits a normal respawn delay before its first spawn.
//   game.teamStop()  back to the menu; every pooled soldier goes back to the pool.
//   game.startYard()  the solo practice yard: an offline scoreless session against targets that
//       never shoot (src/practice_yard_play.js); game.yardEntry(host) puts its button on the Mode sheet.
// The rest of the mode: spawns (mode_tdm_spawn.js), score / clock / end authority (mode_tdm_score.js), death,
// respawn and spectating (mode_tdm_life.js), HUD (mode_tdm_hud.js), end screen (mode_tdm_end.js), debug
// (mode_tdm_debug.js). Duel hooks return early in 'tdm' mode (mode_duel.js).
import { MAPS } from './maps.js';
import { TEAM } from './config_team.js';
import { LOCAL_ID } from './combatants.js';
import { cleanName } from './names.js';
import { pickWeather, PRESETS } from './weather_presets.js';
import { withChange, cleanWc, wireChange } from './weather_change_plan.js';
import { createPractice } from './shared_practice.js';
import { openPractice, practiceFrame, openYard, yardHudFrame, yardButton } from './hud_practice.js';
import { YARD } from './config_practice.js';
import { yardRoster, yardRules, beginYard, endYard, yardFrame } from './practice_yard_play.js';
import { presentBehindVeil, finishLoading } from './start_present.js';
import { prepShare } from './load_progress.js';
import { newMatch, normRules, addPlayer, merge } from './tdm_rules.js';
import { cleanRules } from './net_validate_lobby.js';
import { setMatchRules } from './rules.js';
import { matchT0, countdownFields, countdownFrame, teamNow, holdAtSpawn } from './team_countdown.js';
import { t } from './menu_text.js';

const $ = (id) => document.getElementById(id);
const SEED_MAX = 4294967296;
const OBJECTIVE = new Set(['hold', 'ctf', 'coop']); // modes whose 'start' waits for the host's placement (points, bases)

// a roster list from teamStart / 'start': unique ids, teams 0 | 1, at most TEAM.maxPlayers
export function rosterOf(list) {
  const seen = new Set(), out = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || !Number.isInteger(r.id) || r.id <= 0 || seen.has(r.id) || (r.team !== 0 && r.team !== 1)) continue;
    if (out.length >= TEAM.maxPlayers) break;
    seen.add(r.id);
    const bot = r.bot ? 1 : 0;
    out.push({ id: r.id, n: cleanName(r.n, (bot ? 'BOT ' : 'PLAYER ') + r.id), team: r.team, bot, diff: typeof r.diff === 'string' ? r.diff : undefined });
  }
  return out;
}

// the match state every client keeps (score: tdm_rules state; host: authoritative, others: merged 'sc')
function newTdm(o) {
  const score0 = { ...newMatch(o.rules), rules: o.rules };
  return {
    id: o.id, rules: o.rules, t0: o.t0, dur: o.dur, online: o.online, map: o.map, wx: o.wx, ws: o.ws, wc: o.wc || 0,
    score: o.roster.reduce((s, r) => addPlayer(s, r.id), score0), pings: {},
    names: new Map(o.roster.map((r) => [r.id, { n: r.n, team: r.team, bot: !!r.bot }])),
    kills: [], killSeen: new Set(), spawns: [], over: null, scT: 0, zeroT: 0, tagT: 0,
    dead: null, pick: null, unspawned: false, stats: { shots: 0, hits: 0, heads: 0, dealt: 0 }, starts: null,
    // end-screen stats (mode_tdm_stats.js): damage taken here by shooter, shots of bots run here, clients' reports, host rows
    dmgTo: {}, shots: {}, reports: {}, st: null, psLast: null, psAt: -1e9, stResend: null,
    counting: false, cd: null, // the start countdown (src/team_countdown.js): set by teamStart
  };
}

export class TdmPart {
  teamStart(o = {}, remote = false) {
    const net = this.net, online = net.open && !!net.room, me = online ? net.me : LOCAL_ID;
    const list = rosterOf(o.roster);
    if (!list.some((r) => r.id === me && !r.bot)) return false;
    if (online && !remote && !net.host) return false;
    const rules = cleanRules(o.rules) || normRules(o.rules);
    const map = MAPS[o.map] ? o.map : this.settings.map;
    const w = o.wx && PRESETS[o.wx] ? { wx: o.wx, ws: o.ws >>> 0, wc: cleanWc(o.wc) } : withChange(pickWeather(o.wx || this.settings.weather || 'clear', (Math.random() * SEED_MAX) >>> 0), this.settings, map);
    const id = remote ? o.id : ++this.mpId;
    const dur = Number.isInteger(o.dur) && o.dur > 0 ? o.dur : rules.mins * 60000;
    const yard = !remote && !online && !!o.yard; // the solo practice yard: this page only, never on the wire
    const practice = !!rules.practice || yard;   // no start countdown
    const t0 = remote ? o.t0 : (online ? matchT0(Math.round(net.serverNow()), practice) : 0);
    // 'tdm' (the default), 'hold' (mode_hold.js), 'ctf' (mode_ctf.js) or 'coop' (mode_coop.js). A rematch keeps the mode it was played in.
    const mode = OBJECTIVE.has(o.mode) ? o.mode : o.mode == null && OBJECTIVE.has(this.mode) ? this.mode : 'tdm';
    const startMsg = (extra) => ({ t: 'start', mode, id, map, wx: w.wx, ws: w.ws, ...wireChange(w), t0, dur, rules, roster: list, ...extra });
    // Hold's 'start' waits until the host has placed its points (below): the client decodes snapshots with them
    if (online && !remote && !OBJECTIVE.has(mode)) { net.send(startMsg({})); net.flush(); }
    this._tdmLast = { map, wx: o.wx, rules, dur, roster: list, mode };
    const queued = this._tdmQueue || [];
    this._tdmQueue = [];
    this._tdmSetup({ id, map, w: { ...w, wt: online ? t0 : undefined }, online, me, list, mode }); // wt: the change clock
    setMatchRules(this, rules); // the host's rule preset, from the start's rules (src/rules.js)
    const late = remote && !!o.sc;
    this.tdm = newTdm({ id, rules, t0: online ? t0 : matchT0(this.time * 1000, practice), dur, online, map, wx: w.wx, ws: w.ws, wc: w.wc, roster: list });
    this._meReset?.(mode);
    Object.assign(this.tdm, countdownFields(this.tdm.t0, teamNow(this), practice));
    if (late) this.tdm.score = merge(this.tdm.score, o.sc);
    // Hold places A, B, C on the host (cached per map) and refuses a map that cannot host the mode
    if (mode === 'hold' && !this._holdBegin(o, remote)) return false;
    if (mode === 'ctf' && !this._ctfBegin(o, remote)) return false; // CTF: the host places the two bases
    if (mode === 'coop' && !this._coopBegin(o, remote)) return false; // Co-op Survival (mode_coop.js)
    const extra = () => (mode === 'ctf' ? this._ctfStartFields() : mode === 'coop' ? this._coopStartFields() : this._holdStartFields());
    if (online && !remote && OBJECTIVE.has(mode)) { net.send(startMsg(extra())); net.flush(); }
    this._tdmUi();
    this.state = 'live';
    this._tdmStartSpawns(list, (w.ws ^ id) >>> 0, late && !rules.practice);
    if (this.tdm.counting) holdAtSpawn(this.player, true); // at the spawn until t0 (the spawn has just freed it)
    if (rules.practice) {
      this.tdm.practice = createPractice(this);
      openPractice(this);
    }
    if (yard) { beginYard(this); openYard(this); }
    if (this.isHost) this._tdmSendSc();
    // building soldiers stalls the page: the states queued meanwhile arrive in one burst after it. The puppet
    // buffers know they waited for the page (net_interp.js page stalls), so they do not inflate the delay.
    for (const d of queued) this._onTeamMatchMsg(d);
    return true;
  }

  // Mode sheet -> Practice yard: the soldiers behind the loading overlay, then an offline session on the chosen map
  async startYard() {
    if (!YARD.on || this.deploying || this._starting || this._inMatch?.() || (this.net.open && this.net.room)) return false;
    const map = this.settings.map, w = withChange(pickWeather(this.settings.weather || 'clear', (Math.random() * SEED_MAX) >>> 0), this.settings, map);
    const roster = yardRoster(cleanName(this.settings.name, 'PLAYER 1'));
    this.deploying = true;
    let started = false;
    try {
      this._showMenuMapBg?.(false);
      this.hud.loadingStart('Starting match');
      await this._paintFrame?.();
      this.audio.init();
      await this.prepareMatch({
        map, weather: w.wx, weatherSeed: w.ws, primary: this.settings.primary, specials: true, poolCount: roster.length - 1, team: true, countdownMs: 0,
        onProgress: (f, text) => { if (this.deploying) this.hud.loading(prepShare(f), text); },
      });
      if (!this.deploying) return false; // left while loading
      started = this.teamStart({ map, wx: w.wx, ws: w.ws, wc: w.wc, rules: yardRules(), roster, mode: 'tdm', yard: true });
      if (started) { await presentBehindVeil(this); await finishLoading(this); }
    } finally {
      this.deploying = false;
      this.hud.loadingDone();
    }
    if (started && this.tdm?.yard) this.hud.banner(t('yard.banner'), t('yard.bannerSub'), '', 3.2);
    return started;
  }

  // the yard's button for the Mode sheet (src/menu_mode.js)
  yardEntry(host) { if (YARD.on && host) host.append(yardButton(this)); }

  teamStop() {
    this._tdmClear();
    this._releaseAll();
    if (!(this.net.open && this.net.room)) this.mp = null;
    this.toMenu();
  }

  // the world for a new match: map, weather, effects cleared, the roster built
  _tdmSetup({ id, map, w, online, me, list, mode = 'tdm' }) {
    this.audio.init();
    this.input?.resetMagicMouseMatch?.();
    this._tdmClear();
    this.mp = online ? { role: this.net.role, map, wx: w.wx, ws: w.ws, id } : null;
    if (this._releaseTimers) this._releaseTimers(); else this.timers.length = 0;
    this.timeScale = 1; this.paused = false;
    if (this.mapKey !== map || (this.assetJob?.settled && !this.builtWithProps)) this.loadMap(map);
    // 'tdm' goes after the map: this can be the page's first arena build (a guest that joined while the menu's
    // preview was still loading has no world yet), loadMap then builds it lazily (main.js -> ensureArena) and
    // the toMenu at the end of that resets the mode and the duel roster (hits.js _syncRoster). The team roster
    // below replaces it either way.
    this.mode = mode;
    this.weather.begin(w);
    this._clearGrenades(); this._clearProjectiles(); this.ballistics.reset(); this.trails.reset(); this.fx.reset();
    this.destruct.reset(id); // the map whole again (src/destruct.js); r of the 'dx' messages
    this._tdmRoster(list, me, online ? this.net.hostId : me);
  }

  // forget the last match's views and state (the roster is rebuilt by the caller)
  _tdmClear() {
    this.tdm?.practice?.bar?.remove();
    this.tdm?.yard?.bar?.remove();
    endYard(this); // the targets get their own update back before the pool takes them
    this.tdm = null;
    if (this.spectate) this.spectate.end();
    const t = this.hudTeam;
    if (t) { t.reset(); t.show(false); t.end({ show: false }); }
    if (this.input) this.input.matchActive = false;
    const rb = $('restartBtn');
    if (rb) rb.classList.remove('hidden');
  }

  _tdmRoster(list, me, host) {
    this._releaseAll();
    const R = this.roster, mine = list.find((r) => r.id === me);
    R.reset(me);
    R.add({ id: me, team: mine.team, kind: 'local', owner: me, name: mine.n, ent: this.player });
    for (const r of list) if (r.id !== me) this._tdmAdd(r, host);
    this._updateRates();
  }

  // a combatant from a roster entry: a remote human's puppet, or a bot (owned by the host)
  _tdmAdd(r, host = this.mp ? this.net.hostId : this.roster.me) {
    const c = this.addCombatant({ id: r.id, team: r.team, kind: r.bot ? 'bot' : 'remote', owner: r.bot ? host : r.id, name: r.n, diff: r.diff });
    if (!c) return null; // refused (bad id, no soldier): no name, no score row
    if (c.ent && c.ent.remote) { c.seen = false; c.ent.model.root.visible = false; } // shown from its first state
    if (this.tdm) {
      this.tdm.names.set(r.id, { n: r.n, team: r.team, bot: !!r.bot });
      this.tdm.score = addPlayer(this.tdm.score, r.id);
    }
    return c;
  }

  _tdmUi() {
    const hud = this.hud;
    hud.show('menu', false); hud.show('end', false); hud.show('pause', false);
    if (this.hudLobby) this.hudLobby.hide();
    if (this.teamCtx) this.teamCtx.screen = false;
    $('restartBtn').classList.add('hidden'); // the pause screen's Restart is the duel's
    $('settingsHome').appendChild(hud.settingsEl);
    hud.show('hud', true);
    this.score = [0, 0]; this.round = 0; this.taken = 0; this.lastHurtInfo = null;
    this.arsenal.setLoadout(this.settings.primary);
    this.arsenal.reset();
    this.arsenal.root.visible = true;
    hud.setFoe(t('tm.enemy'));
    const ht = this.hudTeam, me = this.roster.local;
    ht.reset(); ht.show(true); ht.setMe(me ? me.name : '');
    hud.hideBanner();
    this.seek.reset();
    this.input.resetToggles();
    this.input.matchActive = true;
    this.input.setTouchVisible(this.touchMode);
    this.input.lock();
    if (this.noLock) $('resumehint').classList.add('hidden');
  }

  // the match's banner, at the start of the countdown (src/team_countdown.js); Hold has its own (mode_hold.js)
  _tdmBanner() {
    if (this.mode === 'hold') { this._holdUi(); return; }
    if (this.mode === 'ctf') { this._ctfUi(); return; }
    if (this.mode === 'coop') { this._coopUi(); return; }
    const rules = this.tdm.rules, me = this.roster.local;
    this.hud.banner(t('tm.tdm'), t('tm.firstTo', { n: rules.kills, team: t(me && me.team === 1 ? 'team.red' : 'team.blue') }), '', 2.6);
  }

  // main.js calls this where the duel's round clock runs (state 'live'). The start countdown goes first: while it
  // runs the score / end authority (and Hold's capture tick, which overrides _tdmScoreFrame) waits.
  _modeClock(sdt, dt) {
    if (this.mode === 'duel') { this._roundClock(sdt); return; }
    if (!this.tdm) return;
    if (this.tdm.yard) { // no countdown, no clock, no end: the targets, the drills and the bar
      this._tdmLifeFrame(sdt);
      this._tdmHudFrame(dt);
      yardFrame(this, sdt);
      yardHudFrame(this, dt);
      return;
    }
    const counting = countdownFrame(this);
    this._tdmPuppets();
    this._tdmLifeFrame(sdt);
    if (this.tdm.practice) {
      this._tdmHudFrame(dt);
      practiceFrame(this);
      return;
    }
    if (!counting) { this._meTickAlive?.(sdt); this._tdmScoreFrame(dt); }
    if (this.state === 'live') this._tdmHudFrame(dt);
  }

  // a remote puppet stays hidden until its first state arrives (a late joiner, a new bot)
  _tdmPuppets() {
    for (const c of this.roster.list) {
      const e = c.ent;
      if (!e || !e.remote || c.seen) continue;
      if (e.hasView) { c.seen = true; e.model.root.visible = true; }
    }
  }

  // messages of the next match that arrive while its soldiers are still being built wait here (teamStart
  // replays them)
  _tdmDefer(d) {
    if (!this._tdmLoading) return false;
    this._tdmQueue = [...(this._tdmQueue || []), d];
    return true;
  }
}
