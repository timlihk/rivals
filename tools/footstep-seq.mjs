// The player's own footstep events as the movement code fires them (pure Node; used by
// tools/footstep-check.mjs and test/footstep.test.mjs). Runs the real Player._steps (src/player.js) on a
// stand-in player at 60 Hz along a speed profile and records each step, its action and the camera-bob
// phase, plus the jump / landing events the profile asks for.
//   simulate(profile, { dt }) -> { events: [{ t, call, args }], steps: [{ t, action, bobY }], bob: [{ t, y }] }
// profile: [{ until (s), speed (m/s), sprint, crouch, air, blocked, land (landing speed m/s at the start) }]
import { Player } from '../src/player.js';
import { PLAYER } from '../src/config.js';
import { createGait, gaitLand } from '../src/step_cadence.js';

function standIn(log) {
  const p = Object.create(Player.prototype);
  Object.assign(p, {
    body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true }, speed: 0, bobAmt: 0, bobPhase: 0, stepDist: 0,
    sprinting: false, crouching: false, sliding: false, shrinkPitch: 1, ads: 0, gait: createGait(),
    game: { myId: 0, noise() {}, audio: { step: (run, pan, dist, ent, foot) => log.push({ run, foot }), tone() {} } },
  });
  return p;
}

// the default 10 s profile: walk, sprint, crouch-walk, a jump and its landing, walk on
export const PROFILE = [
  { until: 3, speed: PLAYER.walk }, { until: 6, speed: PLAYER.sprint, sprint: true }, { until: 8, speed: PLAYER.crouch, crouch: true },
  { until: 8.62, speed: PLAYER.walk, air: true }, { until: 10, speed: PLAYER.walk, land: 6.2 },
];

export function simulate(profile = PROFILE, { dt = 1 / 60 } = {}) {
  const log = [], p = standIn(log), events = [], steps = [], bob = [];
  let t = 0, seg = 0, v = 0, wasAir = false;
  while (seg < profile.length) {
    const S = profile[seg];
    // speed eases toward the target the way _groundMove limits acceleration (about 0.25 s to full)
    const want = S.blocked ? 0 : S.speed;
    v += Math.max(-dt * 30, Math.min(dt * 30, want - v));
    const b = p.body;
    b.onGround = !S.air; p.sprinting = !!S.sprint; p.crouching = !!S.crouch;
    b.vx = S.blocked ? S.speed : v; b.vz = 0;               // blocked: velocity wanted, but no distance moved
    if (wasAir && !S.air && S.land) { gaitLand(p.gait, S.land); events.push({ t, call: 'land', args: [S.land] }, { t, call: 'ownStep', args: ['land'] }); steps.push({ t, action: 'land' }); }
    if (!wasAir && S.air) events.push({ t, call: 'jump', args: [] });
    wasAir = !!S.air;
    const n = log.length;
    p._steps(dt, S.blocked ? 0 : v * dt);
    const y = Math.sin(p.bobPhase * 2) * p.bobAmt;
    bob.push({ t, y });
    if (log.length > n) {
      const { run, foot } = log[n], action = run ? 'sprint' : p.crouching ? 'crouch' : 'walk';
      events.push({ t, call: 'ownStep', args: [action, '', foot ?? -1] });
      steps.push({ t, action, foot, bobY: y });
    }
    t += dt;
    if (t >= S.until - 1e-9) seg++;
  }
  return { events, steps, bob };
}
