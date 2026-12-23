// An air strike as every client sees and hears it: red smoke at the marked spot, a ring on the ground where each
// shell will land, a siren at the call and a falling whistle before each shell, then the shells. Each shell is the
// game's own explosion (src/blast.js): every client draws it at the same point; only the caller's client (the
// host for a bot) applies the damage, breaks glass and props and marks the buildings, as for a rocket.
// A shell bursts on the first surface its slanted fall meets, so a roof over someone takes the shell.
import * as T from 'three';
import { STRIKE, STREAK_LOOK as L, STREAK_WEAPONS } from './config_streaks.js';
import { shellPoint, shellAt, lastShellAt, fallDir } from './streaks_strike.js';
import { blast } from './blast.js';
import { parkObject } from './streaks_models.js';

const LATE_MS = 1500;     // a shell this late (a page that stalled, a late joiner) is not replayed
const hit = {}, _p = new T.Vector3(), _v = new T.Vector3(), SMOKE = new T.Color(...L.smoke);

// where shell i bursts: the first surface along its fall, else the marked height
export function impactPoint(physics, s, i, out) {
  const p = shellPoint(s, i), f = fallDir(s), H = STRIKE.dropHeight;
  const ox = p.x - f.x * H, oy = s.y - f.y * H, oz = p.z - f.z * H;
  if (physics && physics.raycast(ox, oy, oz, f.x, f.y, f.z, H * 2, hit)) return out.set(ox + f.x * hit.t, oy + f.y * hit.t, oz + f.z * hit.t);
  return out.set(p.x, s.y, p.z);
}

function groundY(physics, x, y, z) {
  return physics && physics.raycast(x, y + 2, z, 0, -1, 0, 12, hit) ? y + 2 - hit.t : y;
}

function siren(g, s) {
  const d = g.distTo(s.x, s.z), gain = 0.3 * Math.min(1, STRIKE.warnRadius / Math.max(STRIKE.warnRadius, d * 1.5)), pan = g.panTo(s.x, s.z);
  for (let k = 0; k < 3; k++) {
    g.audio?.tone?.({ f0: 560, f1: 940, dur: 0.5, gain, type: 'sawtooth', pan, delay: k * 0.9 });
    g.audio?.tone?.({ f0: 940, f1: 560, dur: 0.38, gain: gain * 0.8, type: 'sawtooth', pan, delay: k * 0.9 + 0.5 });
  }
}

function whistle(g, x, z) {
  const d = g.distTo(x, z), gain = 0.2 / (1 + d * 0.04);
  g.audio?.tone?.({ f0: 2300, f1: 700, dur: STRIKE.whistleLead, gain, type: 'sine', pan: g.panTo(x, z) });
}

function smoke(g, s) {
  g.fx?.spawn?.({ pos: _p.set(s.x + (Math.random() - 0.5) * 0.6, s.y + 0.3, s.z + (Math.random() - 0.5) * 0.6),
    vel: _v.set((Math.random() - 0.5) * 0.6, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6), life: 4.5, size0: 0.6, size1: 3.2,
    color: SMOKE, alpha: 0.55, drag: 0.6, map: g.fx && g.fx.S && g.fx.S.smoke });
}

function burst(g, s, i) {
  const pos = impactPoint(g.physics, s, i, new T.Vector3());
  blast(g, pos, { radius: STRIKE.radius, dmg: STRIKE.dmg, owner: s.owner, weapon: STREAK_WEAPONS.strike, selfMul: STRIKE.selfMul, big: true });
  g.noise?.(pos.x, pos.y, pos.z, STRIKE.warnRadius * 1.5, s.owner);
}

export function createStrikeFx(game, rings) {
  const seen = new Map(); // strike id -> { fired: Set, whistled: Set, smokeT, ground: [y] }
  function record(s, now) {
    let r = seen.get(s.id);
    if (!r) {
      r = { fired: new Set(), whistled: new Set(), smokeT: 0, ground: Array.from({ length: STRIKE.shells }, (_, i) => { const p = shellPoint(s, i); return groundY(game.physics, p.x, s.y, p.z); }) };
      seen.set(s.id, r);
      if (now < shellAt(s, 0)) siren(game, s);
    }
    return r;
  }
  function shells(s, r, now) {
    for (let i = 0; i < STRIKE.shells; i++) {
      const at = shellAt(s, i), p = shellPoint(s, i);
      if (!r.whistled.has(i) && now >= at - STRIKE.whistleLead * 1000 && now < at) { r.whistled.add(i); whistle(game, p.x, p.z); }
      if (r.fired.has(i) || now < at) continue;
      r.fired.add(i);
      if (now - at <= LATE_MS) burst(game, s, i);
    }
  }
  return {
    frame(S, now, dt) {
      let ring = 0;
      const live = new Set();
      for (const s of S.strikes) {
        live.add(s.id);
        const r = record(s, now);
        shells(s, r, now);
        if (now >= lastShellAt(s)) continue;
        r.smokeT -= dt;
        if (r.smokeT <= 0) { r.smokeT = STRIKE.smokeEvery; smoke(game, s); }
        const k = 1 + 0.12 * Math.sin(game.time * L.ringPulse);
        for (let i = 0; i < STRIKE.shells; i++) {
          if (r.fired.has(i) || !rings[ring]) continue;
          const p = shellPoint(s, i), m = rings[ring++];
          m.position.set(p.x, r.ground[i] + 0.05, p.z);
          m.scale.set(k, 1, k);
        }
      }
      for (; ring < rings.length; ring++) parkObject(rings[ring]);
      for (const id of seen.keys()) if (!live.has(id)) seen.delete(id);
    },
    reset() { seen.clear(); for (const m of rings) parkObject(m); },
  };
}
