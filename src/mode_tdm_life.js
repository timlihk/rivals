// Team Deathmatch deaths and respawns. Mixed into Game.
//   onOwnedDeath(c, info)   a combatant this client owns died (core: Player.damage / Bot.damage): 'kill' to
//                           everyone, the feed line, the host's score, then the respawn after TEAM.respawn s.
//   onRemoteDeath(c, info)  a puppet died (its owner's 'kill' or a state with a: 0): only the spectator cares;
//                           the feed and the score come from the 'kill' message (_tdmKillEvent).
// The local player: 1.5 s orbit of its body facing the killer, then third-person follow of a teammate
// (spectate.js), the respawn screen with the weapon picker; at 0 a new life with protection, full ammo and
// grenades and the chosen primary. On desktop the mouse is free for as long as the player is dead, so the
// picker is clicked like any menu (_tdmFreeMouse; keys: src/respawn_keys.js); the next life takes the pointer
// back (_tdmPickRelock).
// Bots owned here: the same delay and spawn rule; a bot the host is retiring
// (a human took its place) is removed at that moment instead of respawning.
import { TEAM } from './config_team.js';
import { respawnDelay } from './rules.js';
import { createRespawnHold, holdRespawn, requestDeploy, stepRespawnHold } from './respawn_hold.js';
import { warmWhileDead } from './warm_pickables.js';

export class TdmLifePart {
  onOwnedDeath(c, info = {}) {
    const T = this.tdm;
    if (this.mode === 'duel' || !T || !c || !c.ent || this.state !== 'live') return;
    const k = { v: c.id, s: info.by || 0, w: info.weapon || 'gun', head: !!info.head, l: c.ent.life };
    if (this.mp && c.kind === 'local') this._statReport(true); // before the kill: the host may end the match on it
    if (this.mp) this.net.send({ t: 'kill', ...k });
    this._tdmKillEvent(k);
    if (c.kind === 'local') { this._tdmDied(k, false); return; }
    const life = c.ent.life, id = T.id;
    this.later(respawnDelay(this), () => this._tdmBotRespawn(c.id, life, id));
  }

  onRemoteDeath(c) {
    const s = this.spectate;
    if (this.mode !== 'duel' && s && s.active && s.target === c.id) s.lost();
  }

  // the local player is dead (k: the kill, null for a late joiner who has not spawned yet)
  _tdmDied(k, late) {
    const T = this.tdm;
    if (this.input?.aimToggle && !this.input.touch && this.input.clearAdsToggle) this.input.clearAdsToggle();
    const hold = createRespawnHold(this.time, respawnDelay(this), TEAM.respawnPickMax);
    const r = this.deathReport, mine = k && r && r.life === this.player.life && r.mode === this.mode;
    T.dead = { at: this.time, until: hold.minAt, hold, by: k ? k.s : 0, w: k ? k.w : null, late, report: mine ? r : null };
    this._tdmAddStats();
    this.arsenal.root.visible = false;
    this.hud.setScope(false);
    this.spectate.begin(k && k.s !== k.v ? k.s : 0, !late);
    if (!late) this.killcam?.begin(k, hold.minAt); // the replay of the kill, inside the wait (src/killcam_play.js)
  }

  _tdmHold(d) {
    if (!d.hold) {
      const at = Number.isFinite(d.at) ? d.at : this.time;
      const delay = Number.isFinite(d.until) ? Math.max(0, d.until - at) : respawnDelay(this);
      d.hold = createRespawnHold(at, delay, TEAM.respawnPickMax);
    }
    return d.hold;
  }

  _tdmRespawnInteract() {
    const T = this.tdm, d = T && T.dead;
    if (!d || this.state !== 'live') return;
    d.hold = holdRespawn(this._tdmHold(d));
  }

  _tdmDeploy() {
    const T = this.tdm, d = T && T.dead;
    if (!d || this.state !== 'live' || this.paused) return;
    const res = requestDeploy(this._tdmHold(d), this.time);
    d.hold = res.state;
    if (res.spawnNow) this._tdmRespawn();
  }

  // per frame: the respawn countdown and screen, the spectator camera
  _tdmLifeFrame(sdt) {
    const T = this.tdm, d = T.dead;
    if (!d || this.state !== 'live') return;
    this._tdmFreeMouse();
    warmWhileDead(this); // the weapon picked on the card (and any other not yet drawn) is warmed before the next life
    this.spectate.update(sdt);
    const hold = this._tdmHold(d);
    if (hold.held && !hold.deploy && this.input && typeof this.input.hit === 'function' && this.input.hit('Enter')) {
      this._tdmDeploy();
      if (!T.dead) return;
    }
    const step = stepRespawnHold(this._tdmHold(d), this.time);
    if (step.spawn) { this._tdmRespawn(); return; }
    const killer = d.by ? T.names.get(d.by) : null, watch = this.spectate.target ? T.names.get(this.spectate.target) : null;
    this.hudTeam.respawn({
      show: true, seconds: step.minLeft, phase: step.phase, holdSeconds: step.maxLeft, title: d.title || null,
      killer: killer ? killer.n : null, weapon: d.late ? null : d.w, death: d.late ? null : d.report || null,
      spectating: watch ? watch.n : null, primary: this._tdmNextWeapon(), thumbs: this.weaponThumbs,
      onPick: (id) => this._tdmPick(id),
      onInteract: () => this._tdmRespawnInteract(),
      onDeploy: () => this._tdmDeploy(),
    });
  }

  // the weapon the next life starts with, as the arsenal will give it (a special the match has off is the carbine)
  _tdmNextWeapon() {
    const id = (this.tdm && this.tdm.pick) || this.settings.primary, a = this.arsenal;
    return a && typeof a.loadoutOf === 'function' ? a.loadoutOf(id) : id;
  }

  // a weapon picked on the respawn screen: used at respawn and kept as the menu's choice
  _tdmPick(id) {
    if (!this.tdm) return;
    this.tdm.pick = id;
    this.setSetting('primary', id);
    if (this.tdm.dead) this._tdmRespawnInteract();
  }

  _tdmRespawn() {
    const T = this.tdm, c = this.roster.local;
    if (!c) return;
    T.dead = null; T.unspawned = false;
    this.spectate.end();
    this.killcam?.stop();
    this.hudTeam.respawn({ show: false });
    this.arsenal.setLoadout(T.pick || this.settings.primary);
    this.arsenal.reset();
    this.input?.resetToggles?.();
    this.arsenal.root.visible = true;
    this.lastHurtInfo = null;
    this._tdmSpawnAt(c, this._tdmPickSpawn(c));
    this._tdmPickRelock();
  }

  // dead on desktop: the mouse belongs to the respawn card (tiles, Change weapon, Deploy), whatever locked it
  // again (a click on the view, Resume). Quiet: the game must not pause on it (src/main.js _onLock).
  _tdmFreeMouse() {
    const inp = this.input;
    if (!inp || inp.touch || this.noLock || this.paused || !inp.locked || typeof inp.unlock !== 'function') return;
    inp.unlock(true);
  }

  // a new life after the card had the mouse: ask for the pointer again (the browser allows it without a click
  // after the page's own exitPointerLock) and show the click-to-capture hint until it comes back
  // (src/main.js _onLock hides it), in case the browser refuses
  _tdmPickRelock() {
    const inp = this.input;
    if (!inp || inp.touch || this.noLock || this.paused || inp.locked || !inp.quietUnlock || typeof inp.lock !== 'function') return;
    inp.lock();
    const hint = typeof document !== 'undefined' && document.getElementById ? document.getElementById('resumehint') : null;
    if (hint && !inp.locked) hint.classList.remove('hidden');
  }

  // the arsenal's hit stats start again at every reset: keep the match totals for the end screen
  _tdmAddStats() {
    const a = this.arsenal, s = this.tdm.stats;
    this.tdm.stats = { shots: s.shots + a.shots, hits: s.hits + a.hits, heads: s.heads + a.heads, dealt: s.dealt + a.dealt };
    a.shots = 0; a.hits = 0; a.heads = 0; a.dealt = 0;
  }

  // a bot owned here: back after the delay (same match, same life), unless it is being retired
  _tdmBotRespawn(id, life, matchId) {
    const T = this.tdm, c = this.roster.get(id);
    if (!T || T.id !== matchId || this.state !== 'live' || !c || !c.ent || c.ent.alive || c.ent.life !== life) return;
    if (this._tdmRetiring(id)) { this._tdmRetire(id); return; }
    this._tdmSpawnAt(c, this._tdmPickSpawn(c));
  }
}
