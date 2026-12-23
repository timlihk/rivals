// Arena feedback and input tuning. Distances are world units and time is simulation seconds.
export const COMBAT = Object.freeze({
  tossMin: 0.68, swipe: 86, flick: 0.40, pulse: 0.5, urgentPulse: 0.25, urgent: 1,
  bankOffset: 2.4, bankClear: 3.5, botWindup: 0.55, pulseMs: 22, handLock: 0.9,
  core: 0.15, probeSkin: 0.025, doorLoss: 0.15, edgeShare: 0.18, cornerReach: 1.35, pressureShare: 0.18,
  sideSample: 0.8, lowSample: 0.25, highSample: 0.91,
  shove: 2.2, maxShoveSpeed: 3, concussion: 0.8, blur: 1.4,
  hitRecovery: 0.36, limbRecovery: 0.54, limp: 0.76, headKick: 1.35, armKick: 1.15, legKick: 0.72,
  warnSpeed: 12, landingToastMs: 1100,
  landingShare: Object.freeze({ earth: 0.85, grass: 0.85, sand: 0.7, rubber: 0.7 }),
  passPunch: 0.18, safeLanding: 13, hardLanding: 27,
});

// Explosion cover & physical impulse tuning (src/blast.js, src/blast_impulse.js, src/frag_exposure.js).
// legacyCover: true restores the old flat coverLeak share through solid walls for non-frag blasts.
export const BLAST = {
  legacyCover: false,
  coverLeak: 0.15,
  originLift: 0.25,
  probeLift: 0.08,
  minDamage: 1,
  bigScale: 1.35,
  // Living actor knockback (stagger, not a launch): horizontal velocity m/s capped safely
  actorSpeedSmall: 3.4,
  actorSpeedBig: 4.6,
  actorMaxTotalSpeed: 5.5,
  actorSelfMul: 0.6,
  actorMinExposure: 0.05,
  actorStaggerSlow: 0.28,
  actorStaggerMinDmg: 25,
  actorLedgeProbe: 1.0,
  actorLedgeDrop: 2.4,
  actorLedgeScale: 0.25,
  actorBoundMargin: 0.6,
  // Camera shake scaling (distance, blast size, cover)
  fragShake: 2.0,
  shakeCoverMul: 0.35,
  // Loose objects / FX push
  coneRadiusMul: 1.1,
  casingRadiusMul: 1.0,
  casingSpeed: 5.5,
  casingLift: 2.6,
  casingSpin: 24,
  debrisRadiusMul: 1.15,
  debrisSpeed: 6.5,
  debrisLift: 3.2,
  debrisSpin: 16,
  smokeRadiusMul: 1.4,
  smokeSpeed: 4.5,
  smokeLift: 1.1,
  // Sleeping / active ragdoll wake & push
  ragdollRadiusMul: 1.15,
  ragdollSmallPower: 1.1,
  ragdollBigPower: 1.65,
  ragdollMinExp: 0.08,
  ragdollMemory: 0.45,
};
