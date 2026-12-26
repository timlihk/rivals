// Tuning of the kill replay: when the local player is killed, a short replay of the last
// seconds from the killer's eyes, fitted inside the respawn wait. Every number of the feature lives here.

export const KILLCAM = {
  // ---- recording (src/killcam_record.js, src/killcam_ring.js)
  rate: 30,             // Hz: poses sampled per second (the puppets' own state rate is 20-30 Hz in team play)
  keep: 8,              // s of history kept: lead + tail + the replay's own playing time must fit inside
  slots: 12,            // combatants tracked at once (a team match has at most 8; spare for joins and leaves)
  items: 8,             // grenades / rockets / bolts in flight recorded per sample
  events: 96,           // shots and blasts kept (a minigun burst of 3 s fits)

  // ---- timing (src/killcam_plan.js)
  lead: 3,              // s of replay before the fatal hit
  tail: 0.45,           // s after it: the victim falls
  slowLast: 0.3,        // s before the fatal hit played in slow motion ...
  slowRate: 0.5,        // ... at this speed
  margin: 0.3,          // s left between the replay's end and the earliest respawn
  minLead: 1.2,         // s: a replay shorter than this before the hit is not worth showing (it is left out)
  skipGuard: 0.25,      // s at the start in which a press does not skip (the press that was firing when you died)

  // ---- the duel (src/killcam_plan.js planDuelReplay, src/mode_duel.js endRound)
  duel: true,           // a round lost to the opponent's kill shows a short replay inside the round end; false: the
                        // round end exactly as it was (no recording, no wire field, RULES.roundEnd s)
  duelLead: 1.5,        // s of replay before the fatal hit (team play: lead)
  duelExtraMax: 0.6,    // s: the most a round end may grow beyond RULES.roundEnd while a replay plays (the replay
                        // is shortened to fit); the host's number online, refused above this on the wire

  // ---- camera (src/killcam_plan.js lockWeight / replayFov / framedFov)
  lockS: 0.9,           // s before the fatal hit over which the view turns onto the victim
  shotBlend: 0.12,      // s either side of each of the killer's shots over which the view takes the shot's exact aim
  refDist: 22,          // m: farther than this the opening view zooms in so the victim stays findable (sniper kills)
  minFov: 14,           // deg: the narrowest opening zoom
  // the close-up at the hit (killcam_plan.js framedFov / zoomWeight): the view narrows until the victim fills
  // frameShare of the picture's height, at any distance; a kill closer than that stays at the player's own fov
  frameShare: 0.3,      // the victim's height as a share of the view's height at the hit
  bodyH: 1.8,           // m: the height framed (a standing soldier)
  tightMinFov: 3,       // deg: the narrowest close-up (a sniper kill past 100 m stops here)
  zoomFrom: 0.45,       // s before the hit the close-up starts (the aim is already turning onto the victim) ...
  zoomTo: 0.08,         // ... and the s before the hit it is complete; it holds through the fall. With reduced
                        // motion (Settings, src/access_motion.js) it cuts at the midpoint instead (killcam_plan.js cutWeight)
  chestUp: 1.25,        // m above the victim's feet the camera aims at
  // the long-shot close-up camera (src/killcam_shot.js): farther than longShot the close-up cuts to a camera on
  // the shot line closeDist from the victim (less distance haze between them), nudged sideways or up (metres,
  // [side, up]) until the colliders leave the line to the victim's chest and head clear; else the killer's eye
  longShot: 25,         // m
  closeDist: [16, 26],  // m from the victim along the shot line, tried in order
  nudges: [[0, 0], [1, 0], [-1, 0], [0, 1], [2, 0], [-2, 0], [0, 2], [3, 0], [-3, 0], [0, 3]],
  headUp: 0.5,          // m above the chest point: the second line that must be clear
  // the markers drawn over the world (src/killcam_marks.js): a bracket on the victim, the killer's name
  markH: 1.8,           // m: the bracket's height on a standing soldier ...
  markFallenH: 0.8,     // ... and once fallen
  markMinPx: 34,        // px: the smallest bracket (a far victim stays findable)
  markTagPx: 22,        // px: the label's height above the head (kept inside the picture)
  maxShotRange: 400,    // m: a replayed tracer stops at the first wall within this range

  // ---- replayed effects (src/killcam_play.js)
  fxId: -7,             // shooter id for replayed muzzle flashes, so live barrel heat is untouched
  tracerWidth: 0.016,   // m
  tracerLife: 0.09,     // s
  itemGlow: 0.35,       // m: the glow drawn on a grenade / rocket in flight
  itemGlowLife: 0.06,   // s
  sound: true,          // the killer's shots and blasts are heard in the replay

  // ---- what plays
  modes: ['tdm', 'hold', 'ctf'], // team modes with a respawn wait; the duel has its own switch (duel, above)
  noReplayKinds: ['fall', 'self'], // death kinds (src/death_report.js deathKind) without a killer to show
  droneWeapons: ['dronegun', 'drone'], // a kill by these is seen from the drone
  // kill-streak rewards (src/config_streaks.js STREAK_WEAPONS): the owner's eye is not where a sentry fired from,
  // and an air strike's shells are not recorded, so these kills show no replay
  noReplayWeapons: ['sentry', 'airstrike'],
};
