// game.teamDebug(): a plain, JSON-safe snapshot of the team lobby and match as THIS client sees it, for the
// multi-player test tools. Read-only; no game state changes.
//   { mode, state, online, me, hostId, isHost, room, lobbyOpen, lobby, map, t0, dur, timeLeft, rules,
//     score: [blue, red], scSeq, over: null | { win },
//     roster: [{ id, name, team, kind, owner, alive, hp, life, k, d, ping, x, y, z, protected }] (by id),
//     kills: [{ v, s, w, head, l }], spawns: [{ id, life, x, z, near, seen, t }],
//     dead, respawnIn (s), spectating: id | 0, net: { stateHz },
//     countdown: the start countdown's number now (5..1, 0 once live; src/team_countdown.js), counting }
import { countdownNumber, teamNow } from './team_countdown.js';
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const copy = (o) => (o == null ? null : JSON.parse(JSON.stringify(o)));

export class TdmDebugPart {
  teamDebug() {
    const T = this.tdm, net = this.net, online = !!(net.open && net.room);
    const me = this.roster.localId;
    return {
      mode: this.mode, state: this.state, online, me: online ? net.me : me, hostId: online ? net.hostId : me, isHost: this.isHost,
      room: online ? net.room : null, lobbyOpen: !!(this.hudLobby && this.hudLobby.open), lobby: copy(this.lobby),
      map: this.mapKey || null, t0: T ? T.t0 : null, dur: T ? T.dur : null, timeLeft: T ? Math.round(this._tdmTimeLeft()) : null,
      rules: T ? copy(T.rules) : null, score: T ? [...T.score.k] : [0, 0], scSeq: T ? T.score.seq : 0, over: T && T.over ? { win: T.over.win } : null,
      roster: this._dbgRoster(),
      kills: T ? T.kills.map((k) => ({ ...k })) : [], spawns: T ? T.spawns.map((s) => ({ ...s })) : [],
      dom: this._holdDebug ? this._holdDebug() : null, // Hold mode's rules state (mode_hold.js), null in TDM
      coop: this._coopDebug ? this._coopDebug() : null, // Co-op Survival's rules state (mode_coop.js)
      dead: !!(T && T.dead), respawnIn: T && T.dead ? r2(Math.max(0, T.dead.until - this.time)) : 0,
      respawnHold: !!(T && T.dead && T.dead.hold && T.dead.hold.held),
      respawnDeploy: !!(T && T.dead && T.dead.hold && T.dead.hold.deploy),
      respawnMaxIn: T && T.dead && T.dead.hold ? r2(Math.max(0, T.dead.hold.maxAt - this.time)) : 0,
      spectating: this.spectate && this.spectate.active ? this.spectate.target : 0,
      net: { stateHz: this.netRate ? this.netRate.stateHz : null },
      countdown: T && !T.practice ? countdownNumber(T.t0, teamNow(this)) : 0, counting: !!(T && T.counting),
    };
  }

  // test pages only (?test): the host's team kills set to k ([blue, red]); the normal end check runs next frame
  //
  tdmTestScore(k) {
    const T = this.tdm;
    if (!this.params?.has('test') || !T || T.over || !this.isHost || !Array.isArray(k) || k.length !== 2) return false;
    T.score = { ...T.score, k: [k[0] | 0, k[1] | 0], seq: T.score.seq + 1 };
    return true;
  }

  _dbgRoster() {
    const T = this.tdm;
    return [...this.roster.list].sort((a, b) => a.id - b.id).map((c) => {
      const e = c.ent || {}, b = e.body || {}, s = T && T.score.tab[c.id];
      const ping = c.kind === 'local' ? (this.mp ? this.net.ping : 0) : c.ping;
      return {
        id: c.id, name: c.name, team: c.team, kind: c.kind, owner: c.owner, alive: !!e.alive, hp: r2(e.hp), life: Number.isFinite(e.life) ? e.life : 0,
        k: s ? s.k : 0, d: s ? s.d : 0, ping: r2(ping) ?? 0, x: r2(b.x), y: r2(b.y), z: r2(b.z), protected: (e.protectedUntil || 0) > this.time,
      };
    });
  }
}
