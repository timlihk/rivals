// Team Deathmatch spawns. Each client places only what it owns (its player; the host
// and offline also its bots) with spawn_pick.js over maps.js teamSpawnSet: living enemies far away and out of
// sight, not on a teammate. The match start uses the same selector with a seed every client shares, so the
// whole roster spreads over its end with no two on one point; puppets wait at their start point for their
// owner's first state. Every spawn performed here is logged (tdm.spawns, capped) with spawnSafety.
// On a large map, a later life uses spawn_forward.js (a point near the fight) when one is safe. The owner
// still places the body; the position leaves in the existing state packet. No separate spawn message.
// The fight comes from mirrored positions, so a guest's own respawn follows the same rule as the host's bots.
import { TEAM } from './config_team.js';
import { teamSpawnSet } from './maps.js';
import { pickSpawn, spawnSafety } from './spawn_pick.js';
import { endsApart, fightFront, forwardPick, teamCentre } from './spawn_forward.js';
import { spawnYaw, prepareFacings } from './spawn_facing.js';
import { seeded } from './mathx.js';

export { seeded };

const EYE = 1.6;          // m above a spawn point / a body: line-of-sight checks
const SPAWN_LOG = 200;    // entries kept in tdm.spawns
const r2 = (v) => Math.round(v * 100) / 100;

const at = (e) => ({ x: e.body.x, y: e.body.y, z: e.body.z });

export class TdmSpawnPart {
  // living combatants hostile to / on the same team as c (positions as this client sees them)
  _tdmSides(c) {
    const enemies = [], mates = [];
    for (const o of this.roster.list) {
      if (o === c || !o.ent || !o.ent.alive || (o.ent.remote && !o.seen)) continue;
      (o.team === c.team ? mates : enemies).push(at(o.ent));
    }
    return { enemies, mates };
  }

  // can an enemy standing at e see a spawn point p? (eye height at both ends)
  _tdmLos() {
    const ph = this.physics;
    return (p, e) => ph.los(e.x, e.y + EYE, e.z, p[0], p[1] + EYE, p[2]);
  }

  // start of a match: one point per combatant from its team's main points, in id order with a shared seed
  _tdmStartSpawns(list, seed, late) {
    const rnd = seeded(seed), taken = [[], []], starts = new Map(), none = () => false;
    for (const r of [...list].sort((a, b) => a.id - b.id)) {
      const set = teamSpawnSet(this.map, r.team), flex = new Set(set.flex);
      const main = set.points.filter((_, i) => !flex.has(i));
      const p = main[Math.max(0, pickSpawn(main, [], taken[r.team], none, rnd))];
      taken[r.team].push({ x: p[0], y: p[1], z: p[2] });
      starts.set(r.id, p);
    }
    this.tdm.starts = starts;
    for (const c of this.roster.list) {
      const p = starts.get(c.id);
      if (!p) continue;
      if (c.kind === 'local' && late) this._tdmLateWait(c, p);
      else if (this.roster.isMine(c.id)) this._tdmSpawnAt(c, p);
      else this._tdmPlacePuppet(c, p);
    }
  }

  // The facing of a spawn point p: the map's fixed end yaw, unless that looks into a wall from here, in
  // which case src/spawn_facing.js turns it towards the enemy end far enough to see out. Measured from the
  // map's own colliders and cached per arena, so every client reaches the same yaw with no new message.
  _tdmYaw(team, p) {
    const fallback = team === 1 ? this.map.yawB : this.map.yawA;
    if (!p) return fallback;
    return spawnYaw(this.physics, this.map, p, teamCentre(this.map, team === 1 ? 0 : 1, teamSpawnSet), fallback);
  }

  // a puppet stands at its start point until its owner's states arrive (its life counter is the owner's)
  _tdmPlacePuppet(c, p) {
    const e = c.ent, life = e.life;
    e.reset(p[0], p[1], p[2], this._tdmYaw(c.team, p), e.diff);
    e.life = life;
  }

  _prepareTeamFacings() {
    const m = this.map;
    if (!m?.teamSpawns) return;
    prepareFacings(this.physics, m, [0, 1].map(team => ({
      points: team === 1 ? m.teamSpawns.B : m.teamSpawns.A,
      fallback: team === 1 ? m.yawB : m.yawA,
      aim: teamCentre(m, 1 - team, teamSpawnSet),
    })));
  }

  // the base point (every team point, flex points only when safe)
  _tdmBaseSpawn(set, enemies, mates) {
    const i = pickSpawn(set.points, enemies, mates, this._tdmLos(), Math.random, { flex: set.flex });
    return set.points[Math.max(0, i)];
  }

  // the best point for combatant c now. The first life is always a base point. A later life on a large
  // map with far-apart ends is a forward point (spawn_forward.js) when three safe ones exist, otherwise
  // the base point. A forward point carries a fourth entry: the yaw facing the fight.
  _tdmPickSpawn(c) {
    const set = teamSpawnSet(this.map, c.team), { enemies, mates } = this._tdmSides(c);
    // Hold: an owned point clear of the enemy is the forward anchor (mode_hold.js _holdAnchorSpawn)
    const anchor = this.mode === 'hold' && this._holdAnchorSpawn ? this._holdAnchorSpawn(c) : null;
    if (anchor) return anchor;
    const been = this.tdm && this.tdm.been;
    const p = this.map && this.map.large && been && been.has(c.id) ? this._tdmForward(c, enemies, mates) : null;
    return p || this._tdmBaseSpawn(set, enemies, mates);
  }

  _tdmForward(c, enemies, mates) {
    const nav = this.nav;
    if (!nav || !nav.nodeAt || endsApart(this.map, teamSpawnSet) < TEAM.forwardApart) return null;
    const front = fightFront(mates, enemies), home = teamCentre(this.map, c.team, teamSpawnSet);
    if (!front || !home) return null;
    const frontNode = nav.main ? nav.nodeAt(front.x, front.y, front.z) : null;
    const frontMain = !!(frontNode && nav.main[frontNode.id]);
    const p = forwardPick({
      front, home, enemies, mates, los: this._tdmLos(), id: c.id, life: c.ent ? c.ent.life : 0,
      nodeAt: (x, y, z, r) => nav.nodeAt(x, y, z, r),
      // O(1) strongly-connected component fast path before falling back to A* (drop ledges, etc.)
      reach: (q) => {
        if (frontNode) {
          const qn = nav.nodeAt(q[0], q[1], q[2]);
          if (frontMain && qn && nav.main[qn.id]) return true;
          // Destruction locally relinks the grid. Until the next restore
          // only the original bounded query is authoritative there.
          if (!this.destruct?.nav?.dirty && nav.routeExcluded?.(qn, frontNode)) return false;
        }
        // canRoute: findPath's answer without building the route (src/nav.js)
        if (nav.canRoute) return nav.canRoute(q[0], q[1], q[2], front.x, front.y, front.z);
        return !nav.findPath || !!nav.findPath(q[0], q[1], q[2], front.x, front.y, front.z);
      },
    });
    // its own yaw faces the fight; turn it further only when that faces a wall (src/spawn_facing.js)
    if (p) p[3] = spawnYaw(this.physics, this.map, p, front, p[3]);
    return p;
  }

  // a new life for combatant c (owned here) at point p: full health, protection, logged
  _tdmSpawnAt(c, p) {
    const e = c.ent, yaw = Number.isFinite(p[3]) ? p[3] : this._tdmYaw(c.team, p), { enemies } = this._tdmSides(c);
    if (c.kind === 'local') { e.reset(p[0], p[1], p[2], yaw); e.frozen = false; } else e.reset(p[0], p[1], p[2], yaw, e.diff);
    e.protectedUntil = this.time + TEAM.protect;
    const s = spawnSafety(p, enemies, this._tdmLos());
    const log = this.tdm.spawns;
    const row = { id: c.id, life: e.life, x: r2(p[0]), z: r2(p[2]), near: Number.isFinite(s.near) ? r2(s.near) : null, seen: s.seen, t: r2(this.time) };
    log.push(p.length > 3 ? { ...row, fwd: true } : row);
    if (log.length > SPAWN_LOG) log.splice(0, log.length - SPAWN_LOG);
    const been = this.tdm.been || (this.tdm.been = new Set());
    been.add(c.id);
  }

  // a late joiner: waits a normal respawn delay before its first spawn, watching its team
  _tdmLateWait(c, p) {
    const e = c.ent;
    e.reset(p[0], p[1], p[2], this._tdmYaw(c.team, p));
    e.alive = false; e.hp = 0; e.deadT = 1;
    this.tdm.unspawned = true;
    this._tdmDied(null, true);
  }
}
