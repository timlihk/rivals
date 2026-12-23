// Kill-streak rewards: every tuning number in one place. Units: m, s, hp, degrees where named.
// Team modes only (Team Deathmatch, Hold and Capture the Flag, online or offline with bots; a flag carrier may use them); the duel ends a round on every kill,
// so a "streak" there would be round wins and would only snowball a 1 v 1.
// Reference points from the rest of the game (src/config.js): a soldier has 100 hp; the KR-7 carbine does 36 a body
// hit every 0.092 s; a frag does 115 at the centre over 7.5 m; the GOLIATH rocket 125 over 4.5 m.

import { NET_LIMITS as L } from './config_net.js';

// Streak counting and the two reward tiers.
export const STREAK = {
  tier3: 3,             // kills in a row for the small reward (air strike or supply crate, the player's choice at use)
  tier5: 5,             // kills in a row for the sentry turret
  maxCount: 99,         // the counter stops here (the wire carries 0..maxCount)
  keepOnDeath: true,    // an earned, unused reward survives a death (the counter itself always goes back to 0)
};

// The host switch, by rule preset (src/config_rules.js ids). The lobby can override it either way.
export const STREAK_DEFAULTS = { standard: true, realistic: false };

// Weapon ids of the rewards themselves: hits and kills carry these. A kill made by a reward does not count towards
// a streak (no turret buying the next turret).
export const STREAK_WEAPONS = Object.freeze({ strike: 'airstrike', sentry: 'sentry' });

// Air strike: the caller marks a spot it can see, everyone nearby gets a warning, then a line of shells lands.
export const STRIKE = {
  range: 90,            // m: farthest spot the caller may mark (from the eye)
  minRange: 0,          // m: nearest (0: the caller may call it on itself; it hurts the caller too)
  warn: 3.2,            // s from the call to the first shell: smoke, siren, ground rings
  shells: 5,            // shells along the line
  spacing: 4,           // m between shells (the line is centred on the marked spot, along the caller's facing)
  gap: 0.35,            // s between shells
  dmg: 120,             // hp at the centre of one shell (frag 115, rocket 125)
  radius: 5.5,          // m of one shell's blast (frag 7.5, rocket 4.5)
  selfMul: 1,           // share a human caller takes of its own shell (bots take none from any blast: src/blast.js)
  dropHeight: 70,       // m above the marked spot the shell's fall is traced from (first surface down is where it bursts)
  slant: 0.12,          // horizontal share of the fall direction (a little slant, from the caller's side)
  warnRadius: 40,       // m: inside this the siren is heard at full level
  dangerPad: 1.5,       // m added to the blast radius for the "move" warning on the HUD and for bots
  smokeEvery: 0.12,     // s between red smoke puffs at the marked spot during the warning
  whistleLead: 0.55,    // s before each shell its whistle starts
  sendWindow: 6,        // s after the last shell before a strike is forgotten (late hits are refused after it)
  hitSlack: 1.5,        // m: a victim may report a strike hit up to radius + this from a shell point
};

// Supply crate: drops on the caller; each team-mate may take it once; refills magazines, grenades and health.
export const CRATE = {
  dropHeight: 9,        // m above the ground it starts its fall
  fallSpeed: 4.5,       // m/s under its parachute
  useRadius: 1.8,       // m from the crate's centre (horizontal) where a team-mate takes it
  life: 45,             // s on the ground before it goes
  hostSlack: 2.5,       // m the host allows on a remote player's position when it checks a take
  enemyUse: false,      // enemies cannot take it (decision: the design notes)
  heal: 100,            // hp after a take (full)
};

// Sentry turret: placed on the ground in front of the player; watches an arc, shoots visible enemies.
export const SENTRY = {
  place: 1.6,           // m ahead of the player
  placeMax: 3.5,        // m: farthest the host accepts a placement from the player's position
  maxSlope: 0.5,        // m of height difference allowed across the tripod's footprint
  hp: 150,              // hp (a KR-7 needs 5 body hits, 0.37 s of fire at its cadence)
  life: 40,             // s before it switches off
  range: 26,            // m it engages at
  arc: 70,              // degrees each side of its facing it watches and turns within
  turnRate: 110,        // degrees per second the gun turns
  react: 0.65,          // s a new target must stay in sight before the first round (a careful player uses it)
  aimTol: 4,            // degrees: it fires only when the gun points this close to the target
  interval: 0.16,       // s between rounds
  burst: 6,             // rounds per burst
  burstPause: 0.55,     // s between bursts
  dmg: 10,              // hp per body hit (no headshots): 10 hits kill a soldier
  spread: 1.8,          // degrees of random cone per round (imperfect aim)
  moveSpread: 0.35,     // degrees added per m/s of the target's speed
  head: 0.9,            // m: sensor height above its feet
  radius: 0.45,         // m: the hit sphere around its body (players and bots shoot it there)
  sphereY: 0.55,        // m above its feet of that sphere's centre
  lostAfter: 0.8,       // s without sight before it drops a target
  scanRate: 0.6,        // rad/s of the idle sweep
  noise: 26,            // m: how far bots hear it fire
};

// Bots: simple rules for earning and using, and how they answer the others' rewards.
export const STREAK_BOTS = {
  think: 0.5,           // s between reward decisions per bot
  useDelay: [1.5, 4],   // s after earning before a bot uses it (random in range)
  strikeMin: 12,        // m: nearest target a bot strikes (it keeps clear of its own shells)
  strikeMemory: 5,      // s: a remembered enemy younger than this is a strike target
  crateHp: 60,          // hp under which a bot drops the crate instead of striking
  crateAfter: 20,       // s holding the small reward with no strike target before it drops the crate anyway
  crateSeek: 14,        // m: a bot walks to a team crate it has not used within this range
  answerRange: 30,      // m: a bot shoots an enemy turret it can see within this
  answerEvery: 0.7,     // s between a bot's bursts at a turret
  answerRounds: 3,      // rounds per burst
  answerHit: { ROOKIE: 0.35, VETERAN: 0.55, ELITE: 0.75 }, // chance each round hits, by bot rank
};

// The network: host snapshot rate and the request limits.
export const STREAK_NET = {
  every: 1,             // s between full snapshots with nothing moving (late joiners get the state from this)
  live: 0.1,            // s between snapshots while a turret is up (its aim)
  reqGap: 0.25,         // s: a member's requests closer than this are dropped by the host
  maxPlayers: L.ksRows, // rows in a snapshot (the wire's caps live in src/config_net.js NET_LIMITS)
  maxTurrets: L.ksTurrets, maxCrates: L.ksCrates, maxStrikes: L.ksStrikes,
  maxUsed: L.ksUsed,    // ids in one crate's "taken by" list
  pos: L.pos,           // m: coordinate limit
};

// The look (src/streaks_models.js) and the HUD.
export const STREAK_LOOK = {
  ringRadius: 1.1,      // m: one ground ring per shell during the warning
  ringPulse: 6,         // rad/s
  blue: 0x3fb4ff, red: 0xff4a3a,
  smoke: [1.0, 0.22, 0.16], // red smoke colour
  park: -5000,          // m: y of the pooled meshes while unused (in the scene so the warm-up compiles them)
  previewOk: 0x55ff77, previewBad: 0xff5544,
  chuteSize: 1.6,       // m across
  shotWidth: 0.012,     // tracer width
};
