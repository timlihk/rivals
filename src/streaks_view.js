// What every client draws and hears of the streak state: sentries (pose, team light, the rounds they fire, the
// "spotted" chirp), crates (the fall under the parachute) and the placement / call previews. The rounds a sentry
// fires are drawn here from its replicated firing flag at its own cadence; the damage is the host's alone.
import * as T from 'three';
import { SENTRY, STREAK_LOOK as L, STRIKE } from './config_streaks.js';
import { dropOffset, landed } from './streaks_crate.js';
import { shellPoints } from './streaks_strike.js';
import { parkObject } from './streaks_models.js';

const _m = new T.Vector3(), _t = new T.Vector3(), _q = new T.Euler(0, 0, 0, 'YXZ');
const MUZZLE = new T.Vector3(0, 0.11, -0.66);
const FLASH = 0xffd27a;

function placeTurret(set, s) {
  set.root.position.set(s.x, s.y, s.z);
  set.head.rotation.set(s.pitch, s.aim, 0, 'YXZ');
}

export function muzzleOf(s, out) {
  _q.set(s.pitch, s.aim, 0, 'YXZ');
  return out.copy(MUZZLE).applyEuler(_q).add(_t.set(s.x, s.y + 0.715, s.z));
}

// the sentry's visible rounds: a tracer, a flash and the report at its cadence while it fires
function turretShots(g, s, fx, dt) {
  if (!s.firing) { fx.shotT = Math.min(fx.shotT, 0); fx.n = 0; return; }
  fx.shotT -= dt;
  if (fx.shotT > 0) return;
  fx.n += 1;
  fx.shotT += fx.n % SENTRY.burst === 0 ? SENTRY.burstPause : SENTRY.interval;
  if (fx.shotT < 0) fx.shotT = SENTRY.interval;
  const m = muzzleOf(s, _m), tg = g.roster.get(s.tgt)?.ent;
  if (tg && tg.chest) tg.chest(_t); else _t.set(m.x - Math.sin(s.aim) * 20, m.y, m.z - Math.cos(s.aim) * 20);
  const k = (SENTRY.spread * Math.PI / 180) * m.distanceTo(_t);
  _t.x += (Math.random() - 0.5) * k; _t.y += (Math.random() - 0.5) * k; _t.z += (Math.random() - 0.5) * k;
  g.fx?.tracer?.(m, _t, L.shotWidth, 0.06);
  g.fx?.flash?.(m, FLASH, 2.5, 6, 0.05);
  g.audio?.gunshot?.('mp7', g.distTo(m.x, m.z), g.panTo(m.x, m.z), { x: m.x, y: m.y, z: m.z });
  if (g.isHost) g.noise?.(m.x, m.y, m.z, SENTRY.noise, s.owner);
}

// two rising chirps where a sentry has just spotted someone (everyone near hears it)
function chirp(g, s) {
  const d = g.distTo(s.x, s.z), gain = 0.22 / (1 + d * 0.08), pan = g.panTo(s.x, s.z);
  g.audio?.tone?.({ f0: 1250, f1: 1700, dur: 0.09, gain, type: 'square', pan });
  g.audio?.tone?.({ f0: 1250, f1: 1900, dur: 0.09, gain, type: 'square', pan, delay: 0.13 });
}

export function createStreakView(game, models) {
  const fx = new Map(); // sentry id -> { shotT, n, spot }
  const used = { t: [0, 0], c: 0, r: 0 };
  function parkRest(list, from, get) { for (let i = from; i < list.length; i++) parkObject(get(list[i])); }

  function sentries(S, dt) {
    used.t = [0, 0];
    const live = new Set();
    for (const s of S.turrets) {
      const pool = models.turrets[s.team], set = pool[used.t[s.team]++];
      if (!set) continue;
      placeTurret(set, s);
      live.add(s.id);
      let f = fx.get(s.id);
      if (!f) { f = { shotT: 0, n: 0, spot: s.spot }; fx.set(s.id, f); }
      if (s.spot !== f.spot) { f.spot = s.spot; if (s.tgt) chirp(game, s); }
      turretShots(game, s, f, dt);
    }
    for (const id of fx.keys()) if (!live.has(id)) fx.delete(id);
    parkRest(models.turrets[0], used.t[0], (t) => t.root);
    parkRest(models.turrets[1], used.t[1], (t) => t.root);
  }

  function crates(S) {
    let i = 0;
    for (const c of S.crates) {
      const m = models.crates[i++];
      if (!m) break;
      const y = c.y + dropOffset(c);
      m.box.position.set(c.x, y, c.z);
      if (landed(c)) parkObject(m.chute);
      else m.chute.position.set(c.x, y + 2.05, c.z);
    }
    for (; i < models.crates.length; i++) { parkObject(models.crates[i].box); parkObject(models.crates[i].chute); }
  }

  // o: null | { kind: 'call', x, y, z, yaw, ok } | { kind: 'sentry', x, y, z, yaw, ok }
  function preview(o) {
    const P = models.preview;
    for (const pr of P.rings) { parkObject(pr[0]); parkObject(pr[1]); }
    parkObject(P.sentry.root); parkObject(P.spot[0]); parkObject(P.spot[1]);
    if (!o) return;
    if (o.kind === 'call') {
      shellPoints(o).forEach((p, i) => P.rings[i][o.ok ? 0 : 1].position.set(p.x, o.y + 0.06, p.z));
      return;
    }
    P.sentry.root.position.set(o.x, o.y, o.z);
    P.sentry.head.rotation.set(0, o.yaw, 0, 'YXZ');
    P.spot[o.ok ? 0 : 1].position.set(o.x, o.y + 0.04, o.z);
  }

  return {
    sync(S, dt) {
      if (models.root.parent !== game.scene && game.scene) game.scene.add(models.root);
      sentries(S, dt);
      crates(S);
    },
    preview,
    rings: models.rings,
    hideAll() {
      fx.clear();
      for (const pool of models.turrets) parkRest(pool, 0, (t) => t.root);
      for (const c of models.crates) { parkObject(c.box); parkObject(c.chute); }
      for (const r of models.rings) parkObject(r);
      preview(null);
    },
    shellRadius: STRIKE.radius,
  };
}
