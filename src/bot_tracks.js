// What a bot knows about one enemy: one Track per hostile combatant of the roster,
// each with its own noticing progress, sight state and Memory. Pure (no THREE / DOM).
//   Track { id, ent, notice, inSight, visible, spotted, lostT, fightT, spotT, angle, dist, hurtT, mem,
//           hp, conf (filled for target choice, src/bot_target.js), checkT (game time of its last vision
//           check), life (the enemy life it describes: a new life means it respawned somewhere else) }
//   syncTracks(tracks, roster, me)   one track per enemy of `me` (teammates never, friendly fire or not);
//                                    returns true when the set changed
//   ageTrack(tr)                     clears a track whose enemy died or came back with a new life
import { Memory } from './bot_memory.js';

export class Track {
  constructor(id, ent = null) {
    this.id = id;
    this.ent = ent;
    this.mem = new Memory();
    this.clear();
    this.life = -1;
  }

  clear() {
    this.mem.forget();
    this.soundDue = Infinity;
    this.soundTime = -Infinity;
    this.soundX = this.soundY = this.soundZ = this.soundConf = this.soundErr = 0;
    this.soundLook = false;
    this.soundShot = false;
    this.notice = 0;        // 0..1 progress toward noticing this enemy
    this.inSight = false;   // in the view cone with a clear line, noticed or not
    this.visible = false;   // in sight and noticed
    this.spotted = false;   // combat awareness (lapses after AI.loseSight s out of sight)
    this.recent = false;    // when spotted: it had fought this enemy a moment before
    this.lostT = 99;        // s since last in sight
    this.fireT = this._shadeT = -Infinity; this._inSun = true;
    this.spotT = -1e9;      // game time it was last spotted afresh
    this.fightT = -1e9;     // game time it last saw this enemy while spotted
    this.hurtT = -1e9;      // game time this enemy last hurt the bot
    this.angle = 180; this.dist = 99;
    this.hp = 100; this.conf = 0;
    this.checkT = -1e9;
    this.life = -1;
  }
}

// enemies only: never a teammate, even with friendly fire on
const enemy = (R, me, c) => !!c.ent && c.id !== me && R.hostile(me, c.id, false);

export function syncTracks(tracks, R, me) {
  let changed = false;
  for (const [id, tr] of tracks) {
    const c = R.get(id);
    if (!c || !enemy(R, me, c)) { tracks.delete(id); changed = true; } else if (tr.ent !== c.ent) { tr.ent = c.ent; tr.clear(); changed = true; }
  }
  for (const c of R.list) {
    if (!enemy(R, me, c) || tracks.has(c.id)) continue;
    tracks.set(c.id, new Track(c.id, c.ent));
    changed = true;
  }
  return changed;
}

export function ageTrack(tr) {
  const e = tr.ent, alive = !!(e && e.alive), life = e ? e.life : 0;
  if (alive ? tr.life === life : tr.life === -1) return false;
  tr.clear();
  tr.life = alive ? life : -1;
  return true;
}
