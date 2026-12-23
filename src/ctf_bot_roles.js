// Capture the Flag bot roles (pure: no DOM, no three.js).
//   assignRoles({ team, bots, flags, bases, now, size }) -> Map(id -> { role, x, y, z, at, key })
//     bots:  [{ id, x, z, alive, cur }]   this team's AI bots (cur: last time's { role, at, key } or null)
//     flags: [own, enemy] each { s: FLAG.*, x, y, z, by }   (own = this team's flag; by = carrier id)
//            enemy carrier's position as the team knows it is flags[0].x/z while carried (the caller decides
//            how fresh that is: the ping, as a human team sees it)
//     carrier: { id, x, y, z } | null   this team's own carrier (a bot or a human), for the escorts
//     size:  the living team, humans included (the defender share is of the whole team)
// Priority, re-decided whenever the situation (both flags' states, who carries) changes, else every
// CTF.rethink s:
//   1. our carrier runs home ('home')
//   2. our dropped flag: the nearest CTF.returners go to it ('return')
//   3. our flag carried: the nearest CTF.chasers chase the carrier ('chase')
//   4. the enemy's dropped flag: the nearest free bot picks it up ('pick')
//   5. we carry: the nearest CTF.escorts stay with the carrier ('escort')
//   6. the rest: CTF.defendShare of the team (at least one from three up) defend, the others attack
import { CTF } from './config_ctf.js';
import { FLAG } from './ctf_rules.js';

export const ROLE = Object.freeze({ home: 'home', ret: 'return', chase: 'chase', pick: 'pick', escort: 'escort', defend: 'defend', attack: 'attack' });

const d2 = (a, x, z) => (a.x - x) * (a.x - x) + (a.z - z) * (a.z - z);

export function situation(flags, carrier) {
  return flags[0].s + ':' + flags[1].s + ':' + (flags[0].by || 0) + ':' + (carrier ? carrier.id : 0);
}

// the nearest `n` free bots to (x, z), taken out of `free`
function nearest(free, x, z, n) {
  const out = [];
  for (let k = 0; k < n && free.length; k++) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < free.length; i++) { const d = d2(free[i], x, z); if (d < bd) { bd = d; bi = i; } }
    out.push(free.splice(bi, 1)[0]);
  }
  return out;
}

export function defenders(size, bots) {
  const want = Math.round(size * CTF.defendShare);
  return Math.min(bots, Math.max(size >= 3 ? 1 : 0, want));
}

export function assignRoles(o = {}) {
  const out = new Map(), now = Number.isFinite(o.now) ? o.now : 0;
  const flags = o.flags, bases = o.bases, team = o.team;
  if (!flags || !bases || (team !== 0 && team !== 1)) return out;
  const own = flags[0], foe = flags[1], home = bases[team], away = bases[1 - team];
  const carrier = o.carrier || null, key = situation(flags, carrier);
  const live = (o.bots || []).filter((b) => b && b.alive);
  const set = (b, role, x, y, z, keep) => out.set(b.id, { role, x, y, z, at: keep ? b.cur.at : now, key });
  // a bot keeps its role while the situation is the same and its role is young (no flip-flop)
  const steady = (b) => b.cur && b.cur.key === key && now - b.cur.at < CTF.rethink;
  let free = live.slice();
  if (carrier) {
    const me = free.find((b) => b.id === carrier.id);
    if (me) { set(me, ROLE.home, home[0], home[1], home[2], false); free = free.filter((b) => b !== me); }
  }
  if (own.s === FLAG.dropped) for (const b of nearest(free, own.x, own.z, CTF.returners)) set(b, ROLE.ret, own.x, own.y, own.z, false);
  if (own.s === FLAG.carried) for (const b of nearest(free, own.x, own.z, CTF.chasers)) set(b, ROLE.chase, own.x, own.y, own.z, false);
  if (foe.s === FLAG.dropped) for (const b of nearest(free, foe.x, foe.z, 1)) set(b, ROLE.pick, foe.x, foe.y, foe.z, false);
  if (carrier) {
    const n = CTF.escorts + (live.length >= 4 ? 1 : 0);
    for (const b of nearest(free, carrier.x, carrier.z, n)) set(b, ROLE.escort, carrier.x, carrier.y, carrier.z, false);
  }
  // the rest: defenders and attackers, keeping a steady bot's choice
  const nDef = defenders(Number.isFinite(o.size) ? o.size : live.length, live.length);
  let def = 0;
  for (const r of out.values()) if (r.role === ROLE.ret || r.role === ROLE.chase) def++;
  const keepDef = free.filter((b) => steady(b) && b.cur.role === ROLE.defend);
  const keepAtk = free.filter((b) => steady(b) && b.cur.role === ROLE.attack);
  for (const b of keepDef) { if (def >= nDef) break; set(b, ROLE.defend, home[0], home[1], home[2], true); def++; }
  free = free.filter((b) => !out.has(b.id));
  // new defenders: the free bots nearest home (the steady attackers last)
  const fresh = free.filter((b) => !keepAtk.includes(b));
  for (const b of nearest(fresh, home[0], home[2], Math.max(0, nDef - def))) { set(b, ROLE.defend, home[0], home[1], home[2], false); def++; }
  for (const b of free) {
    if (out.has(b.id)) continue;
    const keep = keepAtk.includes(b);
    set(b, ROLE.attack, foe.s === FLAG.home ? away[0] : foe.x, foe.s === FLAG.home ? away[1] : foe.y, foe.s === FLAG.home ? away[2] : foe.z, keep);
  }
  return out;
}
