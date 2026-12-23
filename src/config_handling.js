// Lower the outgoing item, then raise and settle the incoming one (seconds).
export const SWAP = Object.freeze({
  knife: [0.12, 0.19],
  revolver: [0.125, 0.195],
  mp7: [0.13, 0.205], grapple: [0.13, 0.205], shrink: [0.13, 0.205], sticky: [0.13, 0.205],
  m4a1: [0.135, 0.21], plasma: [0.135, 0.21], drone: [0.135, 0.21], dronegun: [0.135, 0.21], disc: [0.135, 0.21],
  ar: [0.14, 0.22], qbz191: [0.14, 0.22], crossbow: [0.14, 0.22], freeze: [0.14, 0.22],
  ak12: [0.145, 0.225], shotgun: [0.145, 0.225], benelli: [0.145, 0.225], tesla: [0.145, 0.225], gl: [0.145, 0.225],
  sniper: [0.15, 0.235], qbu203: [0.15, 0.235], flamer: [0.15, 0.235], railgun: [0.15, 0.235],
  bazooka: [0.155, 0.245], homing: [0.155, 0.245],
  minigun: [0.16, 0.25], m82: [0.16, 0.25],
});

// Arena handling, in seconds and degrees. All input devices share the ready clock.
export const HANDLING = Object.freeze({
  raise: { revolver: 0.09, mp7: 0.11, m4a1: 0.14, ar: 0.15, qbz191: 0.16, ak12: 0.17,
    shotgun: 0.17, benelli: 0.16, sniper: 0.21, m82: 0.24, qbu203: 0.20, minigun: 0.24 },
  handoffSeconds: 0.30,
  sprintMargin: 0.35, // bot pace above its weapon's loaded walking speed
  turnShare: 0.25, turnTimeShare: 0.20, maxTurnLag: 0.65, // degrees, only for profiled weapons
  tapBuffer: 0.16, shotSprintBlock: 0.30,
  landFrom: 3.5, landFull: 8, landSeconds: 0.18, landSpread: 0.85,
  ironSway: 0.32, passRecovery: 0.65, passSway: 2.0, passStep: 0.42,
  hurtPitch: 0.8, hurtSide: 1.1, hurtFull: 40, softHit: 0.16,
  magOut: 0.10, magIn: 0.55, chamber: 0.84,
});
