// Online play tuning (re-exported by config.js). Times in ms unless noted. See src/net_interp.js for the
// snapshot buffer, src/net_sync.js for how the game uses it, src/net.js for sending.
export const NET = {
  stateHz: 30,           // 'st' state messages per second (never lower)
  maxSendHz: 50,         // most frames per second to the relay: extra events in between ride in one batch
                         // (relay pings and logical actions also consume the socket budget)
  // remote avatar: render the other player this far in the past, between two of their snapshots
  delayMin: 60, delayMax: 200,
  delayMargin: 12,       // added to (snapshot gap + p95 lateness) for the target delay
  delaySlew: 0.1,        // the delay changes at most this many ms per ms (playback runs 90..110 % speed)
  window: 3000,          // clock-offset (fastest packet) and lateness are measured over this much history
  stallMin: 40,          // a snapshot handed over after no page frame for this long, and for stallFrames usual
  stallFrames: 2.5,      // frames, waited for the page (not the network): left out of the lateness and offset
  warmup: 600,           // a sender's first snapshots (this many ms after a full reset) are left out of the lateness
  keep: 600,             // snapshots older than the render time by this much are dropped
  extrapMax: 150,        // buffer ran dry: keep moving along the last velocity for this long...
  extrapEase: 100,       // ...then slow to a stop over this long (adds extrapEase / 2 of travel)
  extrapDistance: 2.5,   // m: hard spatial bound even for a tiny gap between position stamps
  burstRatio: 0.25,      // consecutive deliveries this close versus their stamp gap are one TCP burst
  resumeMin: 100,        // ms between puppet draws before re-anchoring to the last visible pose
  resumeStep: 0.95,       // m per displayed update during recovery, including forward motion
  resumeEase: 420,       // ms to close a large offscreen error at the initial recovery speed
  resumeTau: 70,         // ms to fade the tail of a post-stall correction
  resumeWindow: 1000,    // ms after a frame stall in which large corrections can catch up faster
  teleport: 3,           // m between two snapshots, faster than teleportSpeed m/s: a respawn / teleport,
  teleportSpeed: 25,     // never interpolated across
  smoothTau: 120,        // late data that moves the avatar's current spot is blended in with this time constant,
  catchUp: 12,           // but no faster than this many m/s
  // round trip to the relay (its pong carries server time; the HUD adds the other player's reported one)
  pingEvery: 1000, rttAlpha: 0.2, pingWarn: 120, pingBad: 220,
  // Keepalive: the relays close a socket that sends nothing (900 s on both: server.js POLICY.idleMs,
  // edge IDLE_MINUTES). Lobby traffic stops between changes and a match's tick stops on the menu and the end
  // screen, so src/net.js pings on this interval whenever the socket is open, whatever the game state. Its
  // pong is kept out of the clock estimate (measure() feeds that). One ping per 25 s is ~0.08 of the
  // relay's 256 tokens/s budget (server.js LIMITS, edge limitsFrom).
  keepaliveMs: 25000,
  // hits: the shooter decides, against the avatar it saw. The victim refuses a hit on a pose of theirs older
  // than this (server time), so a long stall cannot kill someone well after they reached cover. This is the
  // hit-acceptance window: a hit, pass or receipt whose stamps fall outside it is dropped, and the HUD warns
  // past it. A pose the shooter renders is already delayed by the victim->shooter one-way, so the window is
  // really a round-trip bound (~hitWindow of player-to-player round trip).
  hitWindow: 1500,
  // Clock-corruption guards (NOT hit acceptance): a message stamped this far in the future, a frozen-clock
  // jump in NetClock, and the NetClock / snapshot render histories all keep the tighter 600 ms so a device
  // sleep cannot corrupt the clock estimate (see net_interp.js, net_validate_play.js, net.js).
  maxRewind: 600,
  // The HUD warns "hits are not registering" after this many stale hit/pass drops within dropWarnWindow ms,
  // or when the smoothed relay round trip exceeds hitWindow (past which every hit is dropped as stale).
  dropWarnCount: 3, dropWarnWindow: 5000,
  // remote projectiles / grenades / charges are flown forward by their age on arrival, at most this much
  ffMax: 250, ffStep: 1 / 60, // s per simulation step while flying forward
};

// Message rates by room size. The duel keeps NET.stateHz / NET.maxSendHz as they are;
// team rooms send one frame per state tick, so maxSendHz only bounds a burst of extra frames.
export const TEAM_RATES = [[2, 30], [4, 25], [8, 20]]; // [up to this many combatants, state Hz]
export const TEAM_SEND_EXTRA = 2;                       // maxSendHz = stateHz + this in team rooms

// { stateHz, maxSendHz } for a room of n combatants (humans and bots); team: a team room (else the duel's)
export function netRates(n, team = true) {
  if (!team) return { stateHz: NET.stateHz, maxSendHz: NET.maxSendHz };
  let hz = TEAM_RATES[TEAM_RATES.length - 1][1];
  for (const [most, rate] of TEAM_RATES) if (n <= most) { hz = rate; break; }
  return { stateHz: hz, maxSendHz: hz + TEAM_SEND_EXTRA };
}

// Bounds of incoming in-match messages (src/net_validate.js). Anything outside is dropped.
export const NET_LIMITS = {
  pendingHits: 128,
  batch: 64, remoteObjects: 32, deferred: 32,
  effectBurst: 48, effectRate: 60, matchStartGapMs: 1500,
  // victim-side hit budget per shooter and victim (src/net_sync.js acceptHit, src/net_rate.js shotCost): a hit
  // costs the seconds of shooting it stands for; the budget refills at hitRate s/s (1 = a perfect-aim stream of
  // one weapon) up to hitBurst s (a 1.5 s stall delivered at once, plus a rocket or charges still in flight)
  hitRate: 1.25, hitBurst: 3, grenadeShotS: 1,
  hitMinShare: 0.1, // the least a hit costs, as a share of one pellet's shot: the weakest honest hit (falloff to
                    // its minimum on a limb, or a blast's edge) is a larger share, and one blast hits a victim once
  // requests that make the receiver answer: a member's lobby 'want' (the host re-broadcasts the lobby) and a
  // duel 'ver' asking for a reply. Per sender, rate per s and burst; a new player tapping buttons sends a few a second
  wantRate: 8, wantBurst: 24, verRate: 2, verBurst: 6,
  // Capture the Flag 'ctf' snapshots, per sender (only the host may send them): CTF.wireHz (2 a second) plus one at
  // once per flag event; the busiest honest second seen is a take, a drop and a return of both flags (6 events),
  // so 8 a second refills it and a 2 s stall delivered at once fits in the burst
  ctfRate: 8, ctfBurst: 16,
  // Co-op Survival 'coop' snapshots, per sender (only the host may send them): COOP.wireHz (3 a second) plus one at
  // once per arrival, kill, fall and rescue; the same margin for a stall delivered at once
  coopRate: 14, coopBurst: 30,
  meGapMs: 200,     // ms between two accepted duel match-end tables ('me', src/matchend_part.js): the host sends
                    // one at the last round, one with the end screen 3 s later, and after a late guest report at
                    // most one per MATCHEND.duelResendMs (250 ms) for MATCHEND.duelGraceMs
  meRows: 2,        // rows in an 'me': a duel has two players
  deathGapMs: 1000, // ms between two accepted death reports ('kill') for one combatant: a respawn takes
                    // TEAM.respawn (4 s), so honest reports are never this close even after a stalled link
  pos: 1000,       // m, any coordinate
  vel: 300,        // m/s, any velocity component (bullets are not sent, rockets fly at 42)
  yaw: 1e5,        // rad (the player's yaw is not wrapped in the duel)
  pitch: 2,        // rad
  hp: 1000,
  life: 1e7,       // life counter
  id: 999,         // combatant ids (humans 1..99, bots 100+)
  objId: 1e9,      // projectile / grenade / charge ids
  fx: 2047,        // state flag bits: 1..512 are taken (net_special.js stateFx, net_reload.js RELOAD_BIT),
                   // the next free bit is FX_NEXT_FREE (1024); the cap keeps 1024..2047 free for it, so a new
                   // flag does not need a wire change
  ping: 10000,     // ms
  ends: 16,        // bullet end points in one 'fire' (pellets)
  bundle: 16,      // bot states in one 'S'
  roster: 16,      // entries in a roster list
  dmg: 2000,       // one hit
  dmgSlack: 1.02,  // maxDamage tolerance (damage is sent rounded to 0.1)
  dxObj: 65535,    // breakable object ids in a 'dx' (src/destruct_state.js checks them against the map)
  dxLevel: 3,      // highest destruction level
  dxList: 8192,    // numbers in a 'dx' full set (id, level pairs)
  dxMarks: 1664,   // numbers in a 'dx' list of building damage marks: DAMAGE.marks.cap x MARK_FIELDS (src/config_damage.js)
  dxStruct: 336,   // numbers in a 'dx' list of structural records: 48 x STRUCT_FIELDS (src/config_struct.js)
  dxMarkInt: 2147483647, // largest magnitude of one of them (src/damage_marks.js decodeMarks checks every field)
  // team callouts ('vo', src/voice_wire.js), per sender (only the host may send): the host spends the same
  // budget before sending. Honest worst case: the director says one line per VOICE.gap (3.5 s) and a host's bots
  // offer about 2 perception lines a second in a busy fight (130 spots in 120 s measured on pier); 4 a second
  // with a burst of 12 covers a grenade and a kill landing in the same moment
  voRate: 4, voBurst: 12,
  lethal: 999,     // a backstab
  str: 40,         // map / weather / build strings
  name: 24,        // a player name before cleaning
  // kill-streak rewards (src/streaks_wire.js): the host's 'ks' snapshot and members' 'ku'
  ksRows: 16,      // streak rows: one per combatant, a room holds at most roster (16) combatants
  ksTurrets: 8,    // sentries: one per owner, and the host refuses a ninth (STREAK_NET.maxTurrets)
  ksCrates: 8,     // crates alive at once (each lives CRATE.life s; the host refuses a ninth)
  ksStrikes: 8,    // air strikes in flight at once (each lasts under 5 s; the host refuses a ninth)
  ksUsed: 16,      // ids in one crate's "taken by" list: at most every combatant of a full room
  ksRate: 25, ksBurst: 10, // snapshots accepted per s / burst: the host sends at most one per 50 ms (streaks_play.js
                   // SEND_MIN, 20/s); the burst covers a stalled link delivering several at once
  kuRate: 6, kuBurst: 12, // a member's reward requests per s / burst: an honest player sends a take every 0.5 s
                   // while standing on a crate plus one use, and the host also spaces uses STREAK_NET.reqGap apart
};

// The next free state flag bit (see NET_LIMITS.fx and src/net_special.js): 1..512 are in use today.
export const FX_NEXT_FREE = 1024;

