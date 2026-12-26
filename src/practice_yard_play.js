// The practice yard on a running page (rules: src/practice_yard.js, numbers: YARD in
// src/config_practice.js). An offline team session (mode_tdm.js teamStart with o.yard) whose other side is targets:
// pooled soldiers whose AI never runs. Each stands at its post or walks to and fro, falls when beaten and stands
// again after YARD.backS. Nothing here goes on the wire and nothing of it gives stars.
//   yardRoster(name)        the roster teamStart gets: the player and the targets
//   yardRules()             the session's rules: gadgets on, no kill replay, no streak rewards
//   beginYard(g)            after the first spawns: the targets go to their posts
//   yardFrame(g, dt)        every live frame: posts, new lives, knock-downs, the drone's battery, ammunition
//   yardChangeWeapon(g)     the weapon card without a fall: the player comes back where they stood
//   endYard(g)              the soldiers get their own update back before they return to the pool
import { YARD } from './config_practice.js';
import { yardLayout, yardProbe, yardStart, faceYaw, stepWalk, newDrillRun, noteDown, noteFlight } from './practice_yard.js';
import { PLAYER, RULES, damp } from './config.js';
import { MV } from './config_move.js';
import { TEAM } from './config_team.js';
import { teamSpawnSet } from './maps.js';
import { LOCAL_ID } from './combatants.js';
import { droneTune } from './drone_rules.js';
import { createRespawnHold } from './respawn_hold.js';
import { t } from './menu_text.js';

const NO_END_MS = 1e12; // a clock that never runs out (about 31 years)

export function yardRoster(name) {
  return [
    { id: LOCAL_ID, n: name, team: 0, bot: 0 },
    ...YARD.targets.map((_, i) => ({ id: TEAM.botId0 + i, n: t('yard.target', { n: i + 1 }), team: 1, bot: 1, diff: 'trainee' })),
  ];
}

export function yardRules() { return { kills: TEAM.kills, mins: TEAM.mins, specials: true, kc: false, ks: false }; }

// a target's whole frame: no senses, no brain, no gun. `this` is the pooled soldier (src/bot.js).
function targetUpdate(dt) {
  const b = this.body, g = this.game, y = this.yardPost;
  if (!this.alive) { this._ragdoll(dt); return; }
  this.flinch = damp(this.flinch, 0, 8, dt);
  this.recoil = damp(this.recoil, 0, 14, dt);
  let vx = 0, vz = 0;
  if (y && y.post.walk > 0) {
    const o = stepWalk(y.post, y.walk, b.x, b.z, !!b.hitWall);
    y.walk = o.state; vx = o.vx; vz = o.vz;
    this.yaw = Math.atan2(-vx, -vz);
  } else this.yaw = faceYaw(b, g.player.body);
  b.vx = vx; b.vz = vz; b.vy -= PLAYER.gravity * dt;
  g.physics.mv[MV.DT] = dt; g.physics.mv[MV.STEP] = PLAYER.stepHeight;
  g.physics.moveScratch(b);
  this._pose(dt, 0);
}

function stand(g, tg) {
  const e = tg.c.ent, p = tg.post;
  e.reset(p.x, p.y, p.z, faceYaw(p, g.player.body), e.diff);
  e.protectedUntil = 0; // a target can be hit the moment it stands
  e.yardPost = { post: p, walk: { dir: 1 } };
  tg.life = e.life; tg.backAt = 0;
}

// the posts around the player's feet, and every target to its own (a target without room stays where it is)
function place(g, Y) {
  const b = g.player.body, own = { x: b.x, y: b.y, z: b.z };
  const starts = teamSpawnSet(g.map, 0).points.map((p) => ({ x: p[0], y: p[1], z: p[2], yaw: g._tdmYaw(0, p) }));
  const { origin, yaw, posts, moved } = yardStart(own, g.player.yaw, starts, (o, a) => yardLayout(o, a, yardProbe(g.physics, o, g.nav)));
  if (moved) { b.x = origin.x; b.y = origin.y; b.z = origin.z; b.vx = b.vy = b.vz = 0; } // this start has no room for the drills
  if (posts.length) { g.player.yaw = yaw; g.player.pitch = 0; } // the player looks down the yard, wherever it found room
  Y.targets.forEach((tg, i) => {
    const e = tg.c.ent, eb = e.body;
    tg.post = posts[i] || { x: eb.x, y: eb.y, z: eb.z, walk: 0, ax: eb.x, az: eb.z, bx: eb.x, bz: eb.z };
    stand(g, tg);
  });
  Y.posts = posts.length; Y.life = g.player.life;
}

export function beginYard(g) {
  const targets = g.roster.list.filter((c) => c.kind === 'bot' && c.ent).map((c) => { c.ent.update = targetUpdate; return { c, post: null, life: 0, backAt: 0 }; });
  const Y = { targets, life: -1, posts: 0, run: newDrillRun(), killN: g.tdm.killSeen.size, keep: null, downs: 0 };
  g.tdm.yard = Y;
  // no end: the score authority (mode_tdm_score.js) ends a session at its kill limit or when its clock is out
  g.tdm.score = { ...g.tdm.score, rules: { ...g.tdm.score.rules, kills: Infinity } };
  g.tdm.dur = NO_END_MS;
  place(g, Y);
  return Y;
}

export function endYard(g) {
  const Y = g.tdm && g.tdm.yard;
  if (!Y) return;
  for (const tg of Y.targets) { delete tg.c.ent.update; tg.c.ent.yardPost = null; } // the class's own update again
}

function knockDowns(g, Y) {
  const T = g.tdm, n = T.killSeen.size - Y.killN;
  if (n <= 0) return;
  Y.killN = T.killSeen.size;
  const pb = g.player.body;
  for (const k of T.kills.slice(-n)) {
    const tg = Y.targets.find((x) => x.c.id === k.v);
    if (!tg) continue;
    tg.backAt = g.time + YARD.backS;
    if (k.s !== g.myId) continue;
    const eb = tg.c.ent.body;
    Y.downs++;
    Y.run = noteDown(Y.run, { head: k.head, walk: tg.post.walk > 0, dist: Math.hypot(eb.x - pb.x, eb.z - pb.z), weapon: k.w });
  }
}

// endless supplies: the drone's battery and stock, an empty weapon, the grenades
function supplies(g, Y, dt) {
  const sp = g.specials, me = g.player;
  if (sp && me.alive) {
    const slot = sp.slot(me), max = droneTune(g).drone.batteryMax;
    if (slot.drone.phase !== 'idle') {
      Y.run = noteFlight(Y.run, dt);
      if (slot.drone.battery < max - 1) slot.drone = { ...slot.drone, battery: max };
    }
    if (sp.stock.left(g.myId) < 2) sp.stock.reset();
  }
  const a = g.arsenal, st = a.states[a.current];
  if (st && st.def.reserve > 0 && !st.reloading && st.ammo <= 0 && st.reserve <= st.def.reserve * YARD.ammoBelow) st.reset();
  if (a.grenades <= 0) a.grenades = RULES.grenades;
}

export function yardFrame(g, dt) {
  const Y = g.tdm.yard, me = g.player;
  if (!Y) return;
  if (me.alive && !g.tdm.dead && Y.life !== me.life) {
    const k = Y.keep;
    Y.keep = null;
    if (k) { // back from the weapon card: the same spot, the same view
      const b = me.body;
      b.x = k.x; b.y = k.y; b.z = k.z; b.vx = b.vy = b.vz = 0; me.yaw = k.yaw; me.pitch = k.pitch;
      Y.life = me.life;
    } else place(g, Y); // a new life somewhere else (a fall): the yard comes along
    me.protectedUntil = 0;
  }
  knockDowns(g, Y);
  for (const tg of Y.targets) {
    const e = tg.c.ent;
    if (!e.alive ? tg.backAt > 0 && g.time >= tg.backAt : e.life !== tg.life) stand(g, tg);
  }
  if (!g.paused) supplies(g, Y, dt);
}

export function yardChangeWeapon(g) {
  const T = g.tdm, Y = T && T.yard, e = g.player;
  if (!Y || g.state !== 'live' || g.paused || !e.alive || T.dead) return false;
  const b = e.body;
  Y.keep = { x: b.x, y: b.y, z: b.z, yaw: e.yaw, pitch: e.pitch };
  e.alive = false; e.hp = 0; e.deadT = 0;
  g._tdmDied(null, true); // the shared card and deployment; no death, no kill (as shared practice does)
  T.dead.hold = createRespawnHold(g.time, 0, TEAM.respawnPickMax); // no wait: Deploy works at once
  g._tdmRespawnInteract(); // and the card stays until the player has chosen
  return true;
}
