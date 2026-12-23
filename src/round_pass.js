import { Vector3 } from 'three';
import { AI, BALLISTICS } from './config.js';
import { sideOf } from './hit_feel.js';

const target = new Vector3();
const round2 = n => Math.round(n * 100) / 100;

// Only the shot owner calls this for remote victims. The owner's swept segment
// already ends at the first world or body contact.
export function reportPasses(g, b, x, y, z, dx, dy, dz, length, victim) {
  const R = g.roster;
  for (let i = 0; i < R.list.length; i++) {
    const c = R.list[i], bit = 1 << i;
    if ((b.botPassMask & bit) || !c.ent?.remote || !c.ent.alive || c.id === victim ||
      !R.hostile(b.owner, c.id, false) || c.ent.protectedUntil > g.time) continue;
    const bot = c.kind === 'bot', radius = bot ? AI.suppressRadius : BALLISTICS.whizDist;
    if (bot) c.ent.chest(target); else c.ent.head(target);
    const along = (target.x-x)*dx + (target.y-y)*dy + (target.z-z)*dz;
    if (along < 0 || along > length) continue;
    const px = x+dx*along, py = y+dy*along, pz = z+dz*along;
    const miss = Math.hypot(target.x-px, target.y-py, target.z-pz);
    if (miss >= radius || !g.physics.los(target.x,target.y,target.z,px,py,pz)) continue;
    b.botPassMask |= bit;
    g.net.send({ t:'pass', s:b.owner, v:c.id, l:c.ent.life, r:g.round || 0, m:g.tdm?.id ?? g.mpId,
      w:b.def.id, p:[round2(px),round2(py),round2(pz)], dir:[round2(dx),round2(dy),round2(dz)],
      k:round2(1-miss/radius), speed:Math.round(Math.hypot(b.vx,b.vy,b.vz)), vt:g.netSync.renderTs(c.ent) });
  }
}

export function receivePass(g, d) {
  const c = g.roster.get(d.v);
  if (!c || !g.roster.isMine(d.v) || d.l !== c.ent.life || d.m !== (g.tdm?.id ?? g.mpId) ||
      !g.roster.hostile(d.s,d.v,false) || !g.netSync.acceptHit({...d, dmg:0},c)) return;
  if (c.kind === 'bot') c.ent.senses.pressurePass(d.s, d.dir[0], d.dir[2]);
  else c.ent.nearMiss(d.k, d.p && c.ent.body ? sideOf(d.p[0] - c.ent.body.x, d.p[2] - c.ent.body.z, c.ent.yaw) : 0); // the crack itself: this client's own copy of the round (src/ballistics.js _whiz)
}
