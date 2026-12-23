// Team voice callouts: what may be said, how often, and how it sounds. One place for every
// tuning number of src/voice_*.js and src/callouts.js.

// Line kinds. The first WIRE_KINDS are perception lines: only the host, where the bots' senses run, can raise
// them, and it forwards them to the clients as 'vo' { s, k, p } (k = index here). The rest are derived on every
// machine from state the network already carries (reload flag, hp, drone state, grenades, kills, CTF flag events).
export const VOICE_KINDS = [
  'spot', 'enemyDown', 'clear', 'nadeWarn', 'air', 'covering',
  'reload', 'nadeOut', 'droneUp', 'hurt', 'lowHp', 'manDown', 'roundStart', 'won', 'lost', 'flagGot', 'flagBack',
];
export const WIRE_KINDS = 6;

// Per kind:
//   prio     higher wins when several lines wait; >= VOICE.urgent may cut in on a lower line and skips the gap
//   cd       s before the same kind may be said again (by anyone)
//   maxAge   s a line may wait before it is stale and dropped (a late callout is wrong information)
//   relM     m: the line is only said if its subject (target, speaker) is this close to the listener (0: any)
//   contact  true: only while the team is in contact (VOICE.contactWindow), so a reload at spawn stays quiet
//   bot      true: only bots say it (lines about what a soldier saw); humans' automatic lines are their actions
export const VOICE_LINES = {
  spot:       { prio: 70, cd: 8,  maxAge: 1.5, relM: 90, bot: true },
  enemyDown:  { prio: 35, cd: 20, maxAge: 2,   relM: 0,  bot: true },
  clear:      { prio: 40, cd: 20, maxAge: 2,   relM: 0,  bot: true },
  nadeWarn:   { prio: 95, cd: 10, maxAge: 0.8, relM: 15, bot: true },
  air:        { prio: 75, cd: 20, maxAge: 2,   relM: 70, bot: true },
  covering:   { prio: 25, cd: 20, maxAge: 1.5, relM: 25, bot: true },
  reload:     { prio: 30, cd: 12, maxAge: 1.2, relM: 40, contact: true },
  nadeOut:    { prio: 55, cd: 8,  maxAge: 1,   relM: 50 },
  droneUp:    { prio: 45, cd: 25, maxAge: 2,   relM: 0 },
  hurt:       { prio: 50, cd: 20, maxAge: 1,   relM: 60, bot: true },
  lowHp:      { prio: 60, cd: 25, maxAge: 1.5, relM: 60, bot: true },
  manDown:    { prio: 80, cd: 6,  maxAge: 2,   relM: 0,  bot: true },
  roundStart: { prio: 60, cd: 0,  maxAge: 3,   relM: 0,  bot: true },
  won:        { prio: 90, cd: 0,  maxAge: 3,   relM: 0,  bot: true },
  lost:       { prio: 90, cd: 0,  maxAge: 3,   relM: 0,  bot: true },
  // Capture the Flag: the team-mate who took the enemy flag, or returned ours (the host's 'ctf' snapshot event,
  // src/ctf_view.js; the announcer still calls every flag event for everyone)
  flagGot:    { prio: 85, cd: 6,  maxAge: 2,   relM: 0 },
  flagBack:   { prio: 65, cd: 6,  maxAge: 2,   relM: 0 },
};

export const VOICE = {
  gap: 3.5,            // s between the starts of two lines (silence most of the time)
  speakerCd: 5,        // s before the same speaker talks again ...
  speakerSkip: 60,     // ... unless the line is this important (a sighting must not wait for a variety rule)
  window: 30,          // s: the chatter budget's window ...
  budget: 4,           // ... and the most lines in it (urgent lines may pass a spent budget, but count in it)
  urgent: 90,          // prio at or above this skips the gap and the budget
  contactWindow: 15,   // s after a spot / hit / loss that the team counts as in contact
  pending: 8,          // lines waiting at most (the oldest lowest goes first)
  estSecsPerChar: 0.065, // s of speech per character, to hold the floor when the speech engine gives no end
  minHold: 0.9,        // s the floor is held at least per line
  maxHold: 4,          // s at most (a lost 'end' event cannot silence the squad)
  nearM: 15,           // m: a speaker this close is heard in the room, not on the radio
  lowHp: 35,           // hp at or under which a bot calls that it is badly hurt
  hurtMin: 8,          // hp lost in one step that counts as taking fire
  pollHz: 6,           // team-mate state checks per second
  nadeLookM: 12,       // m: a bot this close to an enemy grenade, with a line of sight, warns
  airLookM: 35,        // m: a bot with a line of sight to an enemy drone this close calls it
  airHearM: 12,        // m: closer than this the drone is heard, sight or not
  coverMateM: 15,      // m: a human team-mate this close turns "reloading" into "reloading, cover me"
  wireMinGap: 0.4,     // s: a client drops a second 'vo' from the same bot sooner than this
  wireKindGap: 2,      // s: the host sends one line of a kind per team per this gap (a client's director holds a
                       // kind for VOICE_LINES.cd >= 6 s anyway); keeps the start-of-match burst of spots in budget
  wireRound: 10,       // positions on the wire are rounded to 1 / wireRound m
};

// Location words (src/voice_place.js). Only said when they are true for this listener; otherwise left out.
export const VOICE_PLACE = {
  aheadDeg: 35,        // |bearing| <= this: ahead
  sideLo: 55,          // bearing between sideLo and sideHi: left / right
  sideHi: 125,
  behindDeg: 145,      // |bearing| >= this: behind (the bands between are left out: neither word is clearly true)
  highM: 2.6,          // m above the listener's feet: upstairs (under a roof) or high (open sky)
  lowM: -2.6,          // m below: below
  closeM: 12,          // m: close
  minDirM: 2,          // m: nearer than this a direction word is noise
};

// Novelty and character voices a device may offer as ordinary local voices (macOS lists Bubbles, Zarvox, ...):
// never used for a soldier. Matched against the start of SpeechSynthesisVoice.name.
export const VOICE_SKIP = [
  'Albert', 'Bad News', 'Bahh', 'Bells', 'Boing', 'Bubbles', 'Cellos', 'Good News', 'Jester', 'Organ',
  'Superstar', 'Trinoids', 'Whisper', 'Wobble', 'Zarvox', 'Grandma', 'Grandpa', 'Junior',
];

// The voice of each speaker: picked by the speaker's slot, so the squad is not one person
export const VOICE_PROFILES = [
  { pitch: 0.85, rate: 1.08 },
  { pitch: 1.15, rate: 1.04 },
  { pitch: 0.7,  rate: 1.0 },
  { pitch: 1.0,  rate: 1.14 },
  { pitch: 1.3,  rate: 1.1 },
];

// Radio treatment (src/voice_radio.js): rendered once at warm-up into buffers, played on the UI bus
export const VOICE_RADIO = {
  rate: 24000,         // Hz of the rendered buffers
  clickSecs: 0.07,     // the key-up click and squelch burst
  tailSecs: 0.16,      // the release squelch tail
  bandLo: 400,         // Hz band-pass of the squelch noise
  bandHi: 2800,
  drive: 2.2,          // soft-clip drive (light distortion)
  inGain: 0.32,        // gain of the click in, before the voice volume
  outGain: 0.26,       // gain of the release tail
  bedGain: 0.035,      // the faint static under a radio line
  bedSecs: 1.5,        // length of the looped static buffer
};

export const VOICE_CAPTION = {
  holdSecs: 3.5,       // s a caption stays
  maxLines: 2,         // captions on screen at once
};

// defaults of the three settings (src/main.js DEFAULTS)
export const VOICE_DEFAULTS = { voiceVol: 0.8, callouts: true, captions: true };
