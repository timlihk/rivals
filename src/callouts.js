// Team voice callouts: game events -> the director (src/voice_director.js) -> one line at a time,
// spoken (src/voice_speech.js) on the radio (src/voice_radio.js) or in the room when the speaker is near, and
// captioned (src/voice_captions.js). Team play only (TDM, Hold, Capture the Flag); words in the page language (src/i18n.js); the listener is the local player.
//   game.callouts.tick(dt)            every live frame (src/main.js)
//   game.callouts.perceive(kind, bot, pos)  a host bot's perception line (src/bot_team.js): said here, sent as 'vo'
//   game.callouts.onNet(d, f)         a cleaned 'vo' from the host and its relay sender (src/net_game.js)
//   game.callouts.onFlag(t, ev, by)   a CTF flag event (src/ctf_view.js): a team-mate took their flag / returned ours
//   game.callouts.onKill(k)           every death once (src/mode_tdm_score.js): man down, enemy down / clear
//   game.callouts.matchEnd(won)       the result line (src/mode_tdm_end.js)
//   game.callouts.hush()              cut the line being said (the kill replay starts: src/killcam_quiet.js); while
//                                     a replay plays no new line is said (the live fight is not the replayed moment)
//   game.callouts.log                 the lines said this match { t, kind, who, text, radio, spoken } (tools)
//   game.callouts.raised              per kind, how many lines the game offered the director this match
import { VOICE, VOICE_LINES } from './config_voice.js';
import { VoiceDirector, speechSecs } from './voice_director.js';
import { placeOf } from './voice_place.js';
import { lineText } from './voice_lines.js';
import { encodeVo, acceptVo, voSendOk, voKindOk } from './voice_wire.js';
import { Speech } from './voice_speech.js';
import { Radio } from './voice_radio.js';
import { Captions } from './voice_captions.js';
import { createWatch, poll } from './voice_watch.js';
import { areaLookup, areaLabel } from './death_area.js';
import { FoeVoice } from './foe_voice.js';
import { getLang } from './i18n.js';

const LOG_MAX = 400;
const AREA_LINES = new Set(['spot', 'nadeWarn', 'air']);

export class Callouts {
  constructor(game) {
    this.g = game;
    this.director = new VoiceDirector();
    const measure = !!(game.params && game.params.has && game.params.has('vospeak'));
    this.speech = new Speech(undefined, { measure });
    this.radio = new Radio(game.audio);
    this.captions = new Captions();
    this.foes = new FoeVoice(game); // the other side's bots shout (src/foe_voice.js)
    this.log = [];
    this._raise = (kind, id, pos, extra) => this.raise(kind, id, pos, extra);
    this._perceive = (kind, bot, pos) => this.perceive(kind, bot, pos);
    this.reset();
  }

  // a new match: forget the queue, the watch and the log; decode the radio buffers now (the warm-up)
  reset() {
    this.director.reset();
    this.watch = createWatch();
    this.log = [];
    this.wireLast = new Map(); // one entry per bot, for this match
    this.wireBudget = new Map(); // the per-sender 'vo' budget (src/voice_wire.js); the host spends its own
    this.wireKinds = new Map(); // the host's last send per team and kind (voKindOk)
    this.raised = {};
    this.t0 = this.g.time || 0;
    this.variant = 0;
    this.counting = true;
    this._end = null;
    this._area = null;
    this.speech.stop();
    this.captions.clear();
    this.radio.warm();
    this.speech.warm();
  }

  get settings() { return this.g.settings || {}; }
  on() { const s = this.settings, g = this.g; return !!(s.callouts || s.captions) && g.mode !== 'duel' && !!g.tdm && !g.tdm.practice; }
  team() { const me = this.g.roster && this.g.roster.local; return me ? me.team : -1; }

  listener() {
    const p = this.g.player;
    if (p && p.alive && p.body) return { x: p.body.x, y: p.body.y, z: p.body.z, yaw: p.yaw };
    const cam = this.g.camera;
    if (!cam) return null;
    const e = cam.matrixWorld.elements; // the camera looks down its -Z: forward = (-e[8], -e[10])
    return { x: cam.position.x, y: cam.position.y - 1.6, z: cam.position.z, yaw: Math.atan2(e[8], e[10]) };
  }

  raise(kind, id, pos = null, extra = {}) {
    this.foes.heard(kind, id);
    if (!this.on()) return false;
    const c = this.g.roster.get(id), L = VOICE_LINES[kind];
    if (!c || !L || c.team !== this.team() || c.kind === 'local' || !c.ent) return false;
    if (L.bot && c.kind !== 'bot') return false;
    const ls = this.listener(), at = pos || c.ent.body;
    const distM = ls && at ? Math.hypot(at.x - ls.x, at.y - ls.y, at.z - ls.z) : NaN;
    const ok = this.director.raise({ kind, speaker: id, pos, distM, name: extra.name || '', cover: !!extra.cover }, this.g.time);
    this.raised[kind] = (this.raised[kind] || 0) + 1;
    return ok;
  }

  perceive(kind, bot, pos = null) {
    const g = this.g;
    if (!bot || !g.isHost || g.mode === 'duel') return;
    if (g.mp && g.net && g.net.send) {
      const m = encodeVo(kind, bot.id, pos, this._matchId());
      if (m && voKindOk(this.wireKinds, bot.team, kind, g.time) && voSendOk(this.wireBudget, g.time)) g.net.send(m);
    }
    this.raise(kind, bot.id, pos ? { x: pos.x, y: pos.y, z: pos.z } : null);
  }

  _matchId() { const g = this.g; return (g.tdm && g.tdm.id) ?? g.mpId ?? 0; }

  // a cleaned 'vo' and its relay-stamped sender (src/net_game.js)
  onNet(d, from) {
    const g = this.g;
    if (g.isHost) return;
    const v = acceptVo(d, {
      roster: g.roster, hostId: g.net && g.net.hostId, from, last: this.wireLast, budget: this.wireBudget,
      now: g.time, matchId: this._matchId(), live: g.state === 'live', bounds: g.map && g.map.bounds,
    });
    if (v) this.raise(v.kind, v.speaker, v.pos);
  }

  // a death, once per victim and life, on every machine
  // a Capture the Flag event from the host's snapshot (src/ctf_view.js), once per event on every machine:
  // flagTeam whose flag, ev 'take' | 'pick' | 'drop' | 'return' | 'auto' | 'capture', by the combatant who did it
  onFlag(flagTeam, ev, by) {
    if (!this.on() || !(by > 0)) return;
    const mine = this.team();
    if ((ev === 'take' || ev === 'pick') && flagTeam !== mine) this.raise('flagGot', by);
    else if (ev === 'return' && flagTeam === mine) this.raise('flagBack', by);
  }

  onKill(k) {
    this.foes.onKill(k);
    const g = this.g, R = g.roster, v = R && R.get(k.v);
    if (!v || !this.on()) return;
    if (v.team === this.team() && v.kind !== 'local') {
      const sp = this._nearestBot(v.ent && v.ent.body, v.id);
      if (sp) this.raise('manDown', sp.id, null, { name: v.name || (v.ent && v.ent.name) || '' });
    }
    const s = R.get(k.s), bot = s && s.ent;
    if (g.isHost && s && s.kind === 'bot' && bot && !bot.remote && bot.senses && R.hostile(s.id, v.id, false)) {
      this.perceive(this._otherFoes(bot, v.id) ? 'enemyDown' : 'clear', bot, null);
    }
  }

  matchEnd(won) {
    const sp = this._nearestBot(null, 0);
    if (!sp || !this.on()) return;
    this.director.release(this.g.time);
    if (this.raise(won ? 'won' : 'lost', sp.id)) this._sayNext();
  }

  tick(dt) {
    this.foes.tick(dt);
    if (!this.on()) return;
    const g = this.g, T = g.tdm, now = g.time;
    if (T !== this._match) { this._match = T; this.reset(); this.foes.reset(); }
    if (this.counting && T && !T.counting) { this.counting = false; const sp = this._nearestBot(null, 0); if (sp) this.raise('roundStart', sp.id); }
    poll(this.watch, g, dt, this.team(), this._raise, this._perceive);
    this.captions.tick(now);
    if (this._end && now >= this._end.at) this._finish();
    if (!(g.killcam && g.killcam.playing)) this._sayNext();
  }

  hush() {
    this.speech.stop();
    this._finish();
  }

  _sayNext() {
    const ev = this.director.next(this.g.time);
    if (ev) this._say(ev);
  }

  _place(ev) {
    if (!ev.pos) return null;
    if (!this._area || this._area.map !== this.g.mapKey) this._area = { map: this.g.mapKey, at: areaLookup(this.g.mapKey) };
    const world = this.g.audio && this.g.audio.world;
    const env = {
      indoorAt: world && world.grid ? (x, y, z) => world.sourceIndoor(x, y, z) > 0.5 : null,
      areaAt: AREA_LINES.has(ev.kind) ? this._area.at : null,
    };
    const place = placeOf(this.listener(), ev.pos, env);
    return place && place.area ? { ...place, areaLabel: areaLabel(place.area) } : place;
  }

  _say(ev) {
    const g = this.g, s = this.settings, lang = getLang(), c = g.roster.get(ev.speaker);
    if (!c || !c.ent) return;
    if (ev.cut) this._finish();
    const text = lineText(ev.kind, lang, this._place(ev), { variant: this.variant++, name: ev.name, cover: ev.cover });
    const ls = this.listener(), b = c.ent.body;
    const d = ls && b ? Math.hypot(b.x - ls.x, b.y - ls.y, b.z - ls.z) : Infinity;
    const radio = !(d < VOICE.nearM && c.ent.alive);
    const vol = Math.max(0, Math.min(1, (s.voiceVol ?? 0) * (g.audio ? g.audio.vol : 1)));
    const near = radio ? 1 : 0.6 + 0.4 * (1 - d / VOICE.nearM);
    const hold = speechSecs(text);
    const end = { at: g.time + hold, radio: radio && !!s.callouts, stopBed: null, vol };
    const spoken = !!s.callouts && vol > 0 && this.speech.speak(text, lang, ev.speaker, vol * near, () => this._spokenEnd(end));
    if (end.radio) { this.radio.keyIn(vol); if (spoken) end.stopBed = this.radio.bed(vol); }
    this._end = end;
    this.director.hold(g.time, hold, ev.prio);
    const who = c.name || c.ent.name || '';
    if (s.captions || (s.callouts && !spoken)) this.captions.show(who, text, radio, g.time);
    this.log.push({ t: +(g.time - this.t0).toFixed(2), kind: ev.kind, who, text, radio, spoken });
    if (this.log.length > LOG_MAX) this.log.shift();
  }

  _spokenEnd(end) {
    if (this._end !== end) return;
    end.at = this.g.time;
  }

  _finish() {
    const e = this._end;
    if (!e) return;
    this._end = null;
    if (e.stopBed) e.stopBed();
    if (e.radio) this.radio.keyOut(e.vol);
    this.director.release(this.g.time);
  }

  // the living team-mate bot nearest to b (any of them when b is null), other than id
  _nearestBot(b, id) {
    let best = null, bd = Infinity;
    for (const c of this.g.roster.list) {
      const e = c.ent;
      if (c.team !== this.team() || c.kind !== 'bot' || c.id === id || !e || !e.alive || !e.body) continue;
      const d = b ? Math.hypot(e.body.x - b.x, e.body.z - b.z) : c.id;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  // does the bot still see or remember a living enemy other than the one it just killed?
  _otherFoes(bot, victim) {
    for (const tr of bot.senses.tracks.values()) {
      if (tr.id === victim || !tr.ent || !tr.ent.alive) continue;
      if (tr.visible || (tr.mem && tr.mem.valid)) return true;
    }
    return false;
  }
}
