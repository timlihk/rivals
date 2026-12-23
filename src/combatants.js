// Who is in the fight: one roster of combatants, each a local Player, a remote human's puppet or an AI bot.
// Pure core (no THREE): the entities only need { alive, raycast(ox, oy, oz, dx, dy, dz, maxT) }.
//   combatant { id, team (0 blue | 1 red | -1 none), kind: 'local' | 'remote' | 'bot',
//               owner (member id that simulates it), name, ent (Player | Bot), life (ent.life), k, d }
// Ids are small integers: humans use their relay member id (1..99; 1 offline), bots 100 and up, owned by
// the host (offline: by this page). Owners of bullets, projectiles, grenades, charges, blasts, flame and arc
// ticks are combatant ids; the client that owns the shooter resolves the hits (isMine).
import { DRONE } from './config_specials.js';
import { sphereRay } from './specials_logic.js';
import { botDamageScale } from './rules.js';

export const LOCAL_ID = 1;    // the local player's id offline
export const BOT_ID0 = 100;   // first bot id

export class Roster {
  constructor() {
    this.list = [];
    this.me = LOCAL_ID;   // member id of this client (net.me online, LOCAL_ID offline)
    this.ff = false;      // friendly fire
  }

  // empty the roster; me: this client's member id
  reset(me = LOCAL_ID) { this.list = []; this.me = me; }

  add(c) {
    this.remove(c.id);
    const e = {
      id: c.id, team: Number.isInteger(c.team) ? c.team : -1, kind: c.kind || 'bot',
      owner: c.owner !== undefined ? c.owner : this.me, name: c.name || '', ent: c.ent || null, k: 0, d: 0,
      ping: 0, diff: c.diff || null,
      get life() { return this.ent && Number.isFinite(this.ent.life) ? this.ent.life : 0; },
    };
    this.list.push(e);
    return e;
  }
  remove(id) { this.list = this.list.filter((c) => c.id !== id); }
  get(id) { for (const c of this.list) if (c.id === id) return c; return null; }
  // the local Player's combatant, and its id (this client's member id when there is none)
  get local() { for (const c of this.list) if (c.kind === 'local') return c; return null; }
  get localId() { const c = this.local; return c ? c.id : this.me; }
  teamOf(id) { const c = this.get(id); return c ? c.team : -1; }

  // this client applies damage to (and resolves the shots of) this combatant
  isMine(id) { const c = this.get(id); return !!c && c.owner === this.me; }

  // can a hurt b? never yourself; teammates only with friendly fire; no team (-1) is hostile to everyone
  hostile(a, b, ff = this.ff) {
    if (a === b) return false;
    const ta = this.teamOf(a), tb = this.teamOf(b);
    return ff || ta < 0 || tb < 0 || ta !== tb;
  }

  // living combatants this shooter can hurt (no self; no teammates with friendly fire off)
  targetsOf(shooterId, ff = this.ff) {
    return this.list.filter((c) => c.ent && c.ent.alive && this.hostile(shooterId, c.id, ff));
  }

  // the first combatant hostile to id, alive or not (one enemy per side until team mode)
  foeOf(id, ff = this.ff) {
    for (const c of this.list) if (this.hostile(id, c.id, ff)) return c;
    return null;
  }

  // the first living combatant hostile to id, else the first hostile one (an AI bot's default foe)
  liveFoeOf(id, ff = this.ff) {
    let first = null;
    for (const c of this.list) {
      if (!this.hostile(id, c.id, ff)) continue;
      if (c.ent && c.ent.alive) return c;
      if (!first) first = c;
    }
    return first;
  }

  // nearest hit along a ray over the shooter's targets: { c, t, zone, point } or null
  rayHit(shooterId, ox, oy, oz, dx, dy, dz, maxT, ff = this.ff, out = null) {
    let best = null, near = maxT;
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i];
      if (!c.ent?.alive || !c.ent.raycast || !this.hostile(shooterId, c.id, ff)) continue;
      const pose = this.specials && this.specials.dronePose(c.id);
      const droneT = pose ? sphereRay(ox, oy, oz, dx, dy, dz, pose, DRONE.radius, near) : null;
      const h = c.ent.raycast(ox, oy, oz, dx, dy, dz, near, out?.candidate);
      if (droneT != null && droneT <= near && (!h || droneT < h.t)) {
        near = droneT;
        const px = ox + dx * droneT, py = oy + dy * droneT, pz = oz + dz * droneT;
        if (!out) best = { c, t: droneT, zone: 'drone', point: { x: px, y: py, z: pz } };
        else { best = out; best.c = c; best.t = droneT; best.zone = 'drone'; best.point.set(px, py, pz); }
        continue;
      }
      if (h && h.t <= near) {
        near = h.t;
        if (!out) best = { c, t: h.t, zone: h.zone, point: h.point };
        else {
          best = out; best.c = c; best.t = h.t; best.zone = h.zone;
          best.point.copy(h.point);
        }
      }
    }
    const tur = this.streaks && this.streaks.rayTurret(shooterId, ox, oy, oz, dx, dy, dz, near); // a sentry (src/streaks_play.js)
    const tc = tur && tur.t <= near ? this.get(tur.owner) : null;
    if (!tc) return best;
    const px = ox + dx * tur.t, py = oy + dy * tur.t, pz = oz + dz * tur.t;
    if (!out) return { c: tc, t: tur.t, zone: 'turret', point: { x: px, y: py, z: pz } };
    out.c = tc; out.t = tur.t; out.zone = 'turret'; out.point.set(px, py, pz);
    return out;
  }

  // the shooter's damage scale: an AI bot's difficulty multiplier under the match's preset, 1 for humans
  dmgMul(id) {
    const c = this.get(id);
    return c && c.kind === 'bot' && c.ent && c.ent.diff ? botDamageScale(this.rules, c.ent.diff) : 1;
  }
}
