// The two spy drones a host can pick:
//   sortie   the default since 2026-12-23: bursts, a boost and one grenade; 5 minutes and 200 rounds.
//   classic  the drone as it was: 5 minutes, 200 rounds, 10 per match. It reads DRONE / DRONE_GUN themselves
//            (src/config_specials.js), so it cannot drift from them.
// A tune is { id, drone, gun, boost, low, sound, warn, bot }; drone and gun have every field of DRONE / DRONE_GUN.
// boost, low, sound, warn and bot are null in classic: the code that reads them does what it always did.
// The match's choice is read through droneTune(game) in src/drone_rules.js. Distances m, times s, angles rad.
import { DRONE, DRONE_GUN } from './config_specials.js';

export const DRONE_BOOST_KEY = 'ShiftLeft'; // DEFAULT token of the 'droneBoost' action; touch: SWAP, labelled BOOST

// how much of a sortie's camera bank and speed zoom each Camera movement setting shows (src/camera_comfort.js)
export const DRONE_COMFORT = Object.freeze({
  full: Object.freeze({ roll: 1, fov: 1 }),
  natural: Object.freeze({ roll: 0.6, fov: 0.75 }),
  reduced: Object.freeze({ roll: 0, fov: 0 }),
});

const CLASSIC = Object.freeze({
  id: 'classic', drone: DRONE, gun: DRONE_GUN, boost: null, low: null, sound: null, warn: null, bot: null,
});

const SORTIE = Object.freeze({
  id: 'sortie',
  drone: Object.freeze({
    ...DRONE,
    perMatch: 4,          // drones each combatant may lose per match: each one matters
    batteryMax: 300,      // s of flight (5 min, design decision 2026-12-24)
    maxAccel: 24,         // m/s^2: against drag 2.2 this really reaches about 10.7 m/s (classic tops out at 7.1)
    tiltRate: 10,         // 1/s: a little snappier
    recallCooldown: 3,    // s after a clean recall
    rearmCooldown: 12,    // s after a recall with the grenade gone or the belt empty: a strike has to be earned
                          // again (without it a drop, recall and relaunch would be an endless mortar)
    batteryCooldown: 8,   // s after the battery ran out (the drone is lost too)
    diveSpeed: 18,        // m/s
    diveDmg: 80,          // hp at the centre with the grenade still aboard: the one big strike. Never a kill alone
    diveDmgSpent: 35,     // hp at the centre once the grenade is dropped: only the airframe
    diveProx: 0.8,        // m from a hostile body at which the dive goes off (classic only bursts on a surface)
    diveLos: true,        // the splash needs a clear line to the victim (it does 80, so not through a wall)
    rollFromTilt: -0.7,   // the camera banks into the turn (classic's sign leans it out of the turn)
    turnBank: 0.05,       // rad of bank per rad/s of turning ...
    turnBankMax: 0.12,    // ... at most this
    bankRate: 8,          // 1/s how fast the turn bank follows
    fovKick: 14,          // deg at boostSpeed (classic: 8 at maxSpeed, of which 5 are ever reached)
    fovSpeed: 18,         // m/s at which fovKick is full
  }),
  gun: Object.freeze({
    ...DRONE_GUN,
    dmg: 42,              // hp a body hit (63 head, 31.5 limb): one burst of 3 takes a soldier
    mag: 200,             // rounds a flight (design decision 2026-12-24)
    burst: 3,             // rounds a pull of the trigger fires; held, it goes on in bursts
    burstGap: 0.45,       // s from the last round of a burst to the first of the next
    spread: 0.6,          // deg
    bloom: 0.25,          // deg a round
    noise: 26,            // m bots hear it: a burst gives the drone away
  }),
  // the speed boost: a dash out of trouble or across a gap, with no steering penalty
  boost: Object.freeze({
    time: 1.1,            // s
    cooldown: 5,          // s from its end
    speed: 18,            // m/s
    accel: 46,            // m/s^2 at full tilt
  }),
  low: Object.freeze({
    at: 10,               // s left: the battery plate turns amber and the first beep sounds
    critical: 5,          // s left: red, RECALL NOW
    beeps: Object.freeze([10, 8, 6, 5, 4, 3, 2, 1]), // s left at which the pilot hears a beep
  }),
  sound: Object.freeze({
    range: 90,            // m: the buzz fades to silence here
    gain: 0.95,           // loudness overhead (classic 0.26 on the same scale)
    fall: 1.7,            // exponent of the fall-off
    launch: 18,           // m bots hear the launch, at the pilot's body
    own: 0.2,             // the pilot's own rotor
    allyMul: 0.35,        // a friendly drone is much quieter, so a loud buzz means trouble
    wallMul: 0.55,        // no line to the drone: muffled
    losEvery: 0.15,       // s between line checks of one drone
    pitch: 0.5,           // 0..1 rotor pitch in a hover ...
    pitchSpeed: 0.3,      // ... plus this at boost speed ...
    pitchDive: 0.45,      // ... plus this in a dive (a rising scream)
    doppler: 0.012,       // pitch per m/s of closing speed
  }),
  warn: Object.freeze({
    near: 30,             // m: DRONE warning with a line of sight ...
    nearBlind: 14,        // m: ... or without one
    dive: 24,             // m: INCOMING for a dive this close
    markFresh: 2.5,       // s the "marked" line stays after a new mark
    bodyHit: 2.5,         // s the pilot's "body under fire" line stays
    note: 2.6,            // s the line about a lost drone stays
    downHold: 0.25,       // s the shot-down record rides on the state (as the blast record does)
    downSlack: 6,         // m a shot-down record may be from the drone's last accepted pose
  }),
  bot: Object.freeze({
    maxFlight: 7,         // s a bot stays at the controls (classic 5)
    boostFrom: 16,        // m from its contact: further, and unseen, it dashes
    strikeWait: 0.8,      // s after its grenade fell it comes home
    finishHp: 60,         // dives at a target at or under this with the grenade aboard ...
    finishSpentHp: 25,    // ... and this without: an empty belt alone is no reason to throw a drone away
    rotorMul: 1.7,        // bots hear the louder rotor this much further (14 m -> 24 m)
    diveDodge: 9,         // m: a bot steps out of the way of an enemy drone diving this close
  }),
});

// What helps the pilot find things in the drone's picture, for both drones (src/pilot_view.js, src/hud_minimap.js).
// Each of the three can be switched off by itself. Screen only: nothing here changes what a round does.
export const PILOT_VIEW = Object.freeze({
  minimap: true,        // the corner map stays in the pilot view, centred on the drone, with the body marked
  body: true,           // a marker with the distance on the pilot's own body (on the screen edge when out of view)
  bodyNear: 4,          // m: closer than this no marker is needed (the launch)
  padX: 0.05,           // share of the width kept free at the left and right edge for an edge marker ...
  padPx: 44,            // ... plus this many px (half the marker's own width)
  padY: 0.2,            // share of the height kept free at the top and bottom (the plates and the key line)
  padYTouch: 0.28,      // the same on a touch screen, where the gun plate and the buttons stand higher
  spot: true,           // thin brackets on enemy soldiers the camera sees (in view and in line of sight only)
  spotRange: 70,        // m: no bracket further away than this (the weather's range can make it shorter)
  spotNear: 6,          // m: closer than this the soldier is plain to see
  spotEvery: 0.12,      // s between two line-of-sight tests of one target
  spotMin: 22,          // px: the smallest bracket (a soldier at 60 m is 6 px tall)
  spotGrow: 1.35,       // bracket height as a multiple of the soldier's height on screen
  spotMax: 8,           // brackets at once
  markSight: true,      // the MARK label of a marked enemy is drawn only in line of sight of the viewer's camera, and
                        // not under Realistic (false: it follows the soldier behind cover for the mark's 8 s, as before)
});

export const DRONE_TUNES = Object.freeze({ sortie: SORTIE, classic: CLASSIC });
export const DRONE_DEFAULT = 'sortie';
