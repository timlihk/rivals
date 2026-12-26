// Bots against enemy drones: an AI soldier that sees or hears an
// enemy spy drone turns to it and shoots it down with the gun in its hands. Every number of that behaviour is
// here and is GAME TUNING. The pure rules are src/bot_dronehunt_rules.js; the runtime src/bot_dronehunt.js.
//
// Units: distances in m, times in s, angles in deg unless the name says rad, rates in 1/s, speeds in m/s,
// 0..1 values are shares. The drone's own numbers (hp, gun, battery, range) stay in DRONE / DRONE_GUN.
export const DRONEHUNT = {
  enabled: true,          // the one switch: false and no bot notices, looks at or fires at a drone (the old
                          // watchDrone aim of src/bot_specials.js comes back then, as before this job)

  // ---- perception (the same vision cone, weather sight and line of sight as soldiers, src/bot_senses.js)
  checkHz: 8,             // 1/s: how often one bot looks for drones (staggered by bot id); between checks it
                          // keeps what it knows
  sizeMul: 2.2,           // a drone is small: the noticing time grows with distance as for a soldier this many
                          // times further away (noticeTime's dist / noticeDist term)
  noticeMul: 1.4,         // and every noticing time is this much longer (a small dark shape against the sky)
  sightRange: 70,         // m: no drone is noticed further than this, whatever the weather
  forget: 2.5,            // s out of sight after which a seen drone is no longer known (it may come back)
  velTau: 0.3,            // s: low-pass of the drone velocity the bot reads from its own sightings

  // ---- hearing (src/specials_play_drone.js hum, src/specials_play_gun.js rounds, the grenade's release)
  rotorHear: 14,          // m: the rotor is heard this close (times the bot's hearing and the weather); it turns
                          // the bot's eyes toward the sound, it never gives the position for a shot
  shotHear: 45,           // m: drone-gun fire is heard this far (the gun is quiet, DRONE_GUN.noise 18 m, but
                          // a burst from above draws every eye)
  dropHear: 30,           // m: the grenade's release click
  soundMatch: 2,          // m: a gunshot noise this close to the shooter's drone came from the drone
  cueErr: 0.12,           // m of position error per m of distance in what a sound tells
  cueHold: 1.6,           // s the bot looks toward a heard drone (or a drone that shot it)
  cueDelayMul: 0.8,       // the turn starts after this share of the bot's reaction time

  // ---- engaging
  soldierGrace: 1.2,      // s after its soldier target was last in view before a bot turns to a drone
                          // (a visible enemy soldier always comes first)
  rangeMul: 2.2,          // a drone is shot at up to the weapon's preferred range (AI_RANGE) times this ...
  maxRange: 50,           // m ... and never further
  minRange: 2,            // m: closer than this it is not a shooting target (it is overhead)
  teamCap: 2,             // bots of one team engaging one drone at once; the others carry on
  claimHold: 0.6,         // s an engagement claim lasts without renewal (a dead or busy bot frees its place)
  reactMul: 1,            // reaction time to a drone = the bot's reaction (DIFFICULTY.reaction) times this
  fireSlack: 0.35,        // deg added to the drone's angular size before the bot pulls the trigger
  burstMax: 4,            // rounds in one burst at a drone (an auto weapon taps it)

  // ---- aim error (rad): sigma = hypot(sigmaDeg, angSpeed * trackLag) * (1 + ownSpeed * moveErr) * settle
  //      * (1 + max(0, dist - distStart) * distPerM) * (1 + suppression * D.suppressK)
  //      sigmaDeg: the steady error on a hovering drone, deg. trackLag: s the aim trails a crossing drone (the
  //      error grows with its crossing speed angSpeed, rad/s, as the bot reads it from its own sightings).
  //      settle: DIFFICULTY.settle easing to 1 over AI.settleTau after the bot turned to the drone.
  levels: {
    TRAINEE: { engage: true, sigmaDeg: 2.2, trackLag: 0.5 }, // shoots at a drone, and mostly misses
    ROOKIE:  { engage: true, sigmaDeg: 1.1, trackLag: 0.3 }, // Easy shoots at drones (by design)
    VETERAN: { engage: true, sigmaDeg: 0.95, trackLag: 0.28 },
    ELITE:   { engage: true, sigmaDeg: 0.5, trackLag: 0.22 },
  },
  moveErr: 0.12,          // aim error per m/s of the bot's own speed
  distStart: 15,          // m: beyond this the error grows ...
  distPerM: 0.01,         // ... by this share per m
  errRefresh: [0.18, 0.38], // s: the wandering error target is redrawn this often
};
