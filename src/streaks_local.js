// The local player's side of the rewards: the use key (T, touch REWARD) opens the reward it holds, a preview shows
// where it will go, FIRE uses it, AIM puts it away. With the small reward out, T again drops a supply crate instead
// of the air strike. The request goes to the host (directly on the host's own page), which decides.
// A crate is taken by walking onto it; the refill happens when the host's snapshot lists this player as a taker.
import * as T from 'three';
import { PLAYER } from './config.js';
import { CRATE } from './config_streaks.js';
import { rowOf, nextUse } from './streaks_rules.js';
import { request } from './streaks_host.js';
import { sentrySpot, callSpot } from './streaks_place.js';
import { callInRange } from './streaks_strike.js';
import { canTake } from './streaks_crate.js';
import { st } from './streaks_hud.js';

const _e = new T.Vector3(), _d = new T.Vector3();
const TAKE_GAP = 0.5; // s between take requests for the same crate
const r2 = (v) => Math.round(v * 100) / 100;

export function send(sk, q) {
  const g = sk.g;
  if (g.isHost) return request(sk, g.myId, q);
  g.net.send({ t: 'ku', ...q });
  return 'sent';
}

function refill(sk) {
  const g = sk.g, a = g.arsenal, p = g.player;
  if (a) {
    for (const st of Object.values(a.states || {})) if (st && !st.reloading && st.reset) st.reset();
    a.grenades = Math.max(a.grenades || 0, sk.grenades0);
  }
  if (p && p.alive) p.hp = Math.max(p.hp, Math.min(PLAYER.hp, CRATE.heal));
  sk.hud.note(st('crateTaken'), g.time);
  g.audio?.tone?.({ f0: 660, f1: 990, dur: 0.18, gain: 0.16, type: 'triangle' });
}

function crates(sk) {
  const g = sk.g, me = g.roster.local, p = g.player;
  if (!me || !p) return;
  for (const c of sk.S.crates) {
    if (c.used.includes(me.id)) { if (!sk.taken.has(c.id)) { sk.taken.add(c.id); refill(sk); } continue; }
    if (!p.alive || !canTake(c, { id: me.id, team: me.team, x: p.body.x, y: p.body.y, z: p.body.z })) continue;
    const at = sk.takeAt.get(c.id) ?? -1e9;
    if (g.time - at < TAKE_GAP) continue;
    sk.takeAt.set(c.id, g.time);
    sk.use({ k: 'take', i: c.id });
  }
  for (const id of sk.takeAt.keys()) if (!sk.S.crates.some((c) => c.id === id)) { sk.takeAt.delete(id); sk.taken.delete(id); } // gone crates
}

function notices(sk, row) {
  const prev = sk.prevRow, g = sk.g;
  if (prev && ((row.t3 && !prev.t3) || (row.t5 && !prev.t5))) {
    sk.hud.note(st(row.t5 && !prev.t5 ? 'earned5' : 'earned3', { n: row.n }), g.time, 4);
    g.audio?.tone?.({ f0: 520, f1: 880, dur: 0.22, gain: 0.18, type: 'triangle' });
    g.audio?.tone?.({ f0: 880, f1: 1320, dur: 0.28, gain: 0.16, type: 'triangle', delay: 0.2 });
  }
  sk.prevRow = row;
}

function aimSpot(sk) {
  const g = sk.g, p = g.player;
  const eye = p.eyePos(_e), dir = p.aimDir(_d), s = callSpot(g.physics, eye, dir);
  return { kind: 'call', x: s.x, y: s.y, z: s.z, yaw: p.yaw, ok: s.ok && callInRange(eye, s) };
}

function placeSpot(sk) {
  const p = sk.g.player, s = sentrySpot(sk.g.physics, p.body, p.yaw);
  return { kind: 'sentry', x: s.x, y: s.y, z: s.z, yaw: p.yaw, ok: s.ok };
}

function finish(sk) { sk.mode = null; sk.holdFire = true; sk.view.preview(null); }

function targeting(sk, row, keyEdge, opened) {
  const inp = sk.g.input, fire = !!inp.btnPressed?.[0], cancel = !!inp.btnPressed?.[2];
  if ((sk.mode === 'sentry' && !row.t5) || (sk.mode === 'call' && !row.t3)) { finish(sk); return; }
  if (cancel) { finish(sk); inp.clearAdsToggle?.(); return; }
  const spot = sk.mode === 'sentry' ? placeSpot(sk) : aimSpot(sk);
  sk.view.preview(spot);
  sk.bad = spot.ok ? '' : 'badSpot';
  const again = keyEdge && !opened;
  if (sk.mode === 'call' && again) { sk.use({ k: 'crate' }); finish(sk); return; }
  if (!(fire || (sk.mode === 'sentry' && again)) || !spot.ok) return;
  const q = sk.mode === 'sentry' ? { k: 'sentry', p: [r2(spot.x), r2(spot.y), r2(spot.z)], y: r2(spot.yaw) } : { k: 'strike', p: [r2(spot.x), r2(spot.y), r2(spot.z)], y: r2(spot.yaw) };
  sk.use(q);
  finish(sk);
}

export function localFrame(sk) {
  const g = sk.g, inp = g.input, p = g.player, row = rowOf(sk.S, g.myId);
  notices(sk, row);
  crates(sk);
  if (sk.holdFire && !inp.btn?.[0]) sk.holdFire = false;
  const keyEdge = !!(inp.hit('KeyT') || inp.hit('streak'));
  if (!p.alive || g.paused || p.pilotLocked) { if (sk.mode) finish(sk); sk.holdFire = false; return; }
  let opened = false;
  if (!sk.mode && keyEdge) { sk.mode = nextUse(row); opened = !!sk.mode; }
  if (sk.mode) targeting(sk, row, keyEdge, opened);
}
