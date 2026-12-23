// The drone's grenade in the game: a 'drop' event of the drone reducer becomes one frag of src/grenades.js, owned
// by the pilot, so fuse, damage, radius, sound, effect and building damage are the frag's own. The owner's client
// (the host for its bots) sends the usual 'nade' message with dr: 1; every receiver checks it (dropRefusal) before
// it flies a copy, and the victim's owner checks a drone-grenade hit against the copy's burst (bombHitOk).
// The pilot's own body is hurt by the frag like any thrower's; drones in the burst (the pilot's own too) are hurt
// here, since the frag's blast only knows soldiers. Tuning: src/config_dronebomb.js.
import * as THREE from 'three';
import { DRONE } from './config_specials.js';
import { DRONE_BOMB, DRONE_BOMB_ID } from './config_dronebomb.js';
import { GRENADE } from './config.js';
import { bombHitOk, dropRefusal, droneBlastShare, landingPoint, releasePoint } from './special_drone_bomb.js';
import { droneTune, topSpeed } from './drone_rules.js';
import { t } from './menu_text.js';
import { DRONE_BOMB_KEY } from './config_dronebomb.js';
import { v2 } from './net_bot.js';
import { droneCue } from './bot_dronehunt.js';
import { sendsDroneFire } from './specials_play_gun.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _fall = { x: 0, y: 0, z: 0 };

// the pilot's client (or the host for a bot): fly the frag, play the release, tell the others
export function dropBomb(sp, ownerId, e) {
  const g = sp.g;
  if (!g.nades) return;
  const n = g.nades.spawn(_p.set(e.x, e.y, e.z), _v.set(e.vx, e.vy, e.vz), ownerId, null, 0);
  tagBomb(sp, n, true);
  if (g.audio && g.audio.pin) g.audio.pin(ownerId === g.myId ? null : n.pos);
  droneCue(g, ownerId, e.x, e.y, e.z); // the release click gives the drone away to the bots below
  if (g.net && sendsDroneFire(g, ownerId)) g.net.send({ t: 'nade', s: ownerId, id: n.id, p: v2(n.pos), v: v2(n.vel),
    m: g.tdm?.id ?? g.mpId, r: g.round, held: 0, fuse: n.fuse, dr: 1 });
}

// a drone grenade (the owner's or a remote copy): its kill-feed id, the drone hull as extra collision (a pitched
// roof the drone hovers over has no collision box, and the grenade must not fall through it), and its burst hook
export function tagBomb(sp, n, mine) {
  n.tag = DRONE_BOMB_ID;
  n.contacts = bombContacts(sp);
  n.after = (pos) => afterBurst(sp, n.owner, pos, mine);
}

// a remote 'nade' with dr: 1 from shooter s: taken only for a drone that is out, not diving, with its grenade still
// on this flight, from near the drone's last accepted pose. Remembers the drop so the copy and its hits are known.
// retry: called again once the drone's first record arrives, when there is none yet (a late joiner) - see flushDrop.
export function acceptDrop(sp, d, s, retry) {
  const rec = sp.remote.get(s), g = sp.g;
  const memo = bombMemo(sp, s);
  if (retry && (!rec || !rec.sd)) {
    (sp._pendDrops || (sp._pendDrops = new Map())).set(s, { retry, at: g.time });
    memo.waiting++;
    return false;
  }
  const why = dropRefusal({
    phase: rec && rec.sd ? rec.sd.phase : null, age: rec ? g.time - rec.at : Infinity,
    pose: sp._poses.get(s) || null, flight: rec ? rec.flight || 0 : 0, lastFlight: memo.flight,
    sinceLast: g.time - memo.at, maxSpeed: topSpeed(droneTune(g)), msg: d,
  });
  if (why) { memo.refused++; return false; }
  memo.flight = rec.flight || 0; memo.at = g.time; memo.boom = null; memo.hit = new Set();
  if (d.p) droneCue(g, s, d.p[0], d.p[1], d.p[2]); // the release click, as for a drone owned here
  return true;
}

// the victim's owner: a 'dronebomb' hit from s lands only near the burst of a drop accepted here, soon after it,
// and once per victim (body or drone) per burst. The hit budget of src/net_sync.js prices a hit by the weapon's
// fire interval; the drone grenade has none (one per flight), so this is its rate limit.
export function bombHit(sp, d) {
  const memo = sp._bombs && sp._bombs.get(d.s);
  if (!memo || !memo.boom) return false;
  const c = sp.g.roster && sp.g.roster.get(d.v);
  if (!c || !c.ent) return false;
  const b = c.ent.body;
  const at = d.dk ? sp.dronePose(d.v) : { x: b.x, y: b.y + b.h * 0.5, z: b.z };
  const key = (d.dk ? 'd' : 'b') + d.v;
  if (memo.hit.has(key) || !bombHitOk(memo.boom, sp.g.time - memo.boomAt, at)) return false;
  memo.hit.add(key);
  return true;
}

// does a remote drone still carry its grenade? Its state says so, unless a drop was accepted on this flight
export function remoteCarries(sp, id, rec) {
  if (!rec || !rec.sd || rec.sd.bomb === false) return false;
  const memo = sp._bombs && sp._bombs.get(id);
  return !memo || memo.flight !== (rec.flight || 0);
}

// readState, once s has an accepted drone record: a drop that waited for it is handled now (if not too old)
export function flushDrop(sp, s) {
  const p = sp._pendDrops && sp._pendDrops.get(s);
  if (!p) return;
  sp._pendDrops.delete(s);
  if (sp.g.time - p.at <= DRONE_BOMB.pendWait) p.retry();
}

// readState: a drone record that appears after none is a new flight (a new grenade)
export function noteFlight(rec, had) {
  if (!had && rec.sd) rec.flight = (rec.flight || 0) + 1;
}

function bombMemo(sp, s) {
  const map = sp._bombs || (sp._bombs = new Map());
  let m = map.get(s);
  if (!m) { m = { flight: -1, at: -Infinity, boom: null, boomAt: -Infinity, refused: 0, waiting: 0, hit: new Set() }; map.set(s, m); }
  return m;
}

function afterBurst(sp, owner, pos, mine) {
  if (!mine) {
    const m = bombMemo(sp, owner);
    m.boom = { x: pos.x, y: pos.y, z: pos.z }; m.boomAt = sp.g.time; m.hit = new Set();
    return;
  }
  if (sp.g.state !== 'live') return;
  hurtDrones(sp, owner, pos);
}

// every drone in the burst that the owner may hurt (its own, and enemies'), in line of sight, linear falloff
function hurtDrones(sp, owner, pos) {
  const g = sp.g, R = g.roster;
  if (!R) return;
  for (const c of R.list) {
    if (!c.ent || !c.ent.alive || (c.id !== owner && !R.hostile(owner, c.id))) continue;
    const at = sp.dronePose(c.id);
    if (!at) continue;
    const dist = Math.hypot(at.x - pos.x, at.y - pos.y, at.z - pos.z);
    const share = droneBlastShare(Math.max(0, dist - DRONE.radius));
    if (share <= 0 || (g.physics && !g.physics.los(pos.x, pos.y, pos.z, at.x, at.y, at.z))) continue;
    sp.hurtDrone(c.id, Math.round(GRENADE.dmg * share * 10) / 10, DRONE_BOMB_ID, owner);
  }
}

const _grown = new WeakMap();
// a hull box grown by DRONE_BOMB.hullPad (one frozen copy per box, kept as long as the hull is)
function grown(b) {
  let g = _grown.get(b);
  if (!g) {
    const p = DRONE_BOMB.hullPad;
    g = Object.freeze({ minX: b.minX - p, maxX: b.maxX + p, minY: b.minY - p, maxY: b.maxY + p, minZ: b.minZ - p, maxZ: b.maxZ + p, droneOnly: true });
    _grown.set(b, g);
  }
  return g;
}

// the frag's own contact world plus the drone hull's boxes near the grenade (built on demand, src/drone_hull.js)
function bombContacts(sp) {
  if (sp._bombWorld) return sp._bombWorld;
  const list = [];
  const base = () => sp.g.fx.contacts;
  sp._bombWorld = {
    get solids() { return base().solids; },
    get count() { return base().count; },
    get version() { return base().version; },
    get contactSolids() { return base().contactSolids; },
    get water() { return base().water; },
    invalidate() { base().invalidate(); },
    near(p, r, dx, dz) {
      const near = base().near(p, r, dx, dz), hull = sp.g.droneHull;
      if (!hull) return near;
      const pad = r + DRONE_BOMB.hullPad + 0.05; // a box reaches hullPad past its own faces once grown
      const n = hull.boxesIn(Math.min(p.x, p.x + dx) - pad, Math.min(p.z, p.z + dz) - pad,
        Math.max(p.x, p.x + dx) + pad, Math.max(p.z, p.z + dz) + pad, list, 0);
      if (!n) return near;
      for (let i = 0; i < n; i++) list[i] = grown(list[i]);
      list.length = n;
      for (let i = 0; i < near.length; i++) list.push(near[i]);
      return list;
    },
  };
  return sp._bombWorld;
}

// the drop aid: a marker on the drone feed where the grenade would land now (no bounce, no walls), while it is
// carried. add is the HUD's own indicator (src/specials_present.js addIndicator); off screen it is not drawn.
export function bombAid(sp, mine, cam, add) {
  const d = mine && mine.drone;
  if (!cam || !d || d.phase !== 'flying' || !(d.bomb && d.bomb.left > 0)) return;
  const from = releasePoint(d.pos, sp._sweep);
  _fall.x = d.vel.x * DRONE_BOMB.inherit; _fall.y = d.vel.y * DRONE_BOMB.inherit - DRONE_BOMB.push; _fall.z = d.vel.z * DRONE_BOMB.inherit;
  const at = landingPoint(from, _fall, (x, y, z) => sp._floor(x, y, z));
  if (at) add(sp, cam, at, t('droneBombAid'), -1);
}

// the drone feed's hint next to FIRE / DIVE: the key and the grenades left ('G BOMB ×1'), 'NO BOMB' once dropped.
// Touch leaves the key out: the FRAG button itself reads BOMB while flying.
// key: the player's bound drop key as the HUD names it (src/keybind_hints.js droneHudHints), G by default
export function bombHint(hud, touch, key = DRONE_BOMB_KEY.replace('Key', '')) {
  if (!hud) return '';
  if (!(hud.bomb > 0)) return t('droneBombGone');
  return t('droneBombKey', { key: touch ? '' : key, n: hud.bomb }).trim();
}
