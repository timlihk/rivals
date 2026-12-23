// Audio tunables (src/audio*.js). Gains are linear multipliers, times in seconds, distances in metres,
// frequencies in Hz. See src/audio.js for the signal graph.
import { STEP_ACTIONS } from './config_steps.js';

// Mix: buses into one master; a compressor then a fast limiter keep 8 players' fire from clipping.
// `steps` is the enemy-footstep bus: it joins after the gunfire compressor (see src/audio_mix.js).
export const MIX = {
  // out: the compressed path (guns, blasts, UI, ambience) after its limiter: holds a ten-gun fight at the loudness it
  // had before the heavier weapon bodies. Enemy steps do not pass it.
  out: 0.86,
  sfx: 0.9, blast: 0.9, ui: 0.55, amb: 0.8, weather: 1, steps: 0.9, highpass: 28,
  comp: { threshold: -18, knee: 8, ratio: 4, attack: 0.004, release: 0.25 },
  limit: { threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.08 },
  // Enemy footsteps: a bus of their own with a gentle limiter, so an 8-shot burst (which pulls the
  // gunfire compressor ~30 dB) cannot push a 10 m sprint to ~-46 dB. One sprint at 10 m stays under
  // the knee; eight at once settle near -9.6 dB.
  stepLimit: { threshold: -12, knee: 6, ratio: 6, attack: 0.005, release: 0.12 },
  // Output: the sum of the compressed path and the step path, just before the volume gain follows it.
  outLimit: { threshold: -1, knee: 0, ratio: 20, attack: 0.001, release: 0.08 },
  reverb: { indoor: 2.2, outdoor: 0.9, hp: 110 },   // return levels of the two reverbs
  // ambience EQ: a wide dip where enemy footsteps carry their energy (about 120 Hz - 2.4 kHz, measured by
  // tools/audiorich-check.mjs), so beds can be heard in the lows and highs without masking a step
  ambCarve: [{ hz: 180, q: 0.9, db: -12 }, { hz: 520, q: 0.9, db: -12 }, { hz: 1500, q: 0.9, db: -12 }],
  duck: { radius: 14, cutoff: 650, gain: 0.45, hold: 0.25, release: 1.6, ringRadius: 6, ring: 0.035, ringHz: 3600 },
};

// Looping special-weapon voices (src/audio_weapons.js, LoopVoice): one slot in the voice pool each, so
// the touch cap applies; prio is the plain pool priority (a gunshot 10-25 wins over a loop), hold is how
// long the slot survives without a set() call (a loop whose owner stopped calling is reaped), fade is the
// release ramp before the nodes are freed, silent the level treated as stopped, build the level a new chain
// needs (above silent, so a level hovering at the threshold cannot churn), gain the per-kind level.
export const LOOPS = { prio: 6, hold: 0.5, fade: 0.22, silent: 0.001, build: 0.02, levelStep: 0.005, pitchStep: 0.03, spinHz: 35, gain: { spin: 0.16, flame: 0.42, arc: 0.3 } };

// Voices (one sound with its own gain / filter / panner) alive at once; quieter, less important ones are
// dropped or stolen above the cap. `touch` applies on iPad / phones whatever the quality setting.
// A burst may sit `over` dying voices above the cap; those are disconnected immediately so a
// firefight cannot grow the graph. 10 is the conservative simultaneous-voice budget for an iPad A16.
export const VOICES = { low: 14, medium: 22, high: 32, ultra: 40, touch: 10, over: 2, steal: 0.025, ageTau: 0.35 };
// priority weights by sound class (times the voice's estimated loudness). `own` is under a bullet
// crack (60) and a close explosion (30) so those can take the last voice, and above an enemy shot (10).
export const PRIORITY = { own: 25, crack: 60, shot: 10, explosion: 30, step: 4, stepFoe: 7, impact: 2, casing: 1, ui: 100, body: 5, shout: 8, misc: 3, amb: 0.5 };

// Distance model: gain = ref / (ref + roll * (d - ref)), the speed of sound delays the start, air
// absorption closes a low-pass, the mechanical layer fades, the reverb share rises.
export const SPACE = {
  ref: 2, roll: 0.5, c: 343, maxDelay: 1.5,     // maxDelay: the sound of a shot 500 m away still arrives late
  // Air absorption (ISO 9613-1, 20 C, 50 % RH: about 0.105 dB/m at 8 kHz, rising with frequency^1.6): the
  // low-pass sits where the absorbed level reaches 3 dB, cutoff = refHz * (3 / (dbPerM * d))^(1 / exp),
  // clamped to [min, near]. 50 m -> 5.6 kHz, 200 m -> 2.4 kHz, 400 m -> 1.5 kHz (it was 1 kHz from 110 m on).
  air: { near: 19000, refHz: 8000, dbPerM: 0.105, exp: 1.6, min: 1200 },
  mech: [2, 16],                                // mechanical layer full until 2 m, gone by 16 m
  thump: [1, 9],                                // the low body thump of a nearby shot
  far: [18, 70],                                // near recording -> distant recording crossfade
  send: { near: 0.18, far: 0.7, at: 50 },        // reverb send grows with distance up to `at`
  behind: 0.3,                                  // low-pass multiplier for sounds behind (equal-power panning only)
  panWidth: 0.78,                               // equal-power pan at 90 degrees (1 = hard left / right)
  occl: { slots: 24, radius: 1.25, memory: 0.4, closing: 0.12, opening: 0.06,
    cutoff: 650, gain: 0.42, partialCutoff: 1900, partialGain: 0.72, over: 1.1 }, // over: m above the eye for the diffraction ray
  indoorSend: 3,                                // a source in a room drives the room reverb harder
  handling: 0.3,                                // reach of weapon handling noises (reloads, pumps) of others
  mate: 0.7,                                   // team-mates' sounds (steps, handling) are quieter
  hrtf: { low: false, medium: true, high: true, ultra: true, touch: false },
};

// Per map: ground surface where no collider is tagged, and the outdoor reverb character; stepTags: collider
// surface tags heard as another footstep surface on that map; steps: extra footstep surfaces to render
// ahead of time (src/audio_bank.js plan).
export const MAP_AUDIO = {
  pier: { ground: 'wood', outdoor: 'open', steps: ['metal'] },
  bridge: { ground: 'concrete', outdoor: 'open' },
  port: { ground: 'concrete', outdoor: 'yard' },
  town: { ground: 'concrete', outdoor: 'street', steps: ['setts', 'flags'] },
  namwai: { ground: 'concrete', outdoor: 'open', steps: ['grass', 'gravel', 'asphalt', 'flags', 'water'] },
  hkcentral: { ground: 'concrete', outdoor: 'street', steps: ['asphalt', 'flags'] },
  oceanpark: { ground: 'concrete', outdoor: 'open', steps: ['water'] },
  school: { ground: 'concrete', outdoor: 'yard', steps: ['asphalt', 'tile', 'interior', 'grass', 'earth'] },
  peak: { ground: 'concrete', outdoor: 'open', steps: ['asphalt', 'flags', 'setts', 'grass', 'metal'] },
  default: { ground: 'concrete', outdoor: 'open' },
};

// Procedural impulse responses. dur s, rt60 s (tail decay), lp Hz (tail darkening), pre s (pre-delay),
// echoes: [[delay s, gain, lowpass Hz], ...] discrete reflections (buildings, rock walls, ground).
export const IR = {
  indoor: { dur: 1.1, rt60: 0.9, lp: 6500, pre: 0.004, density: 1, echoes: [[0.011, 0.5, 9000], [0.019, 0.42, 8000], [0.027, 0.35, 7000], [0.041, 0.28, 6000]] },
  open: { dur: 2.2, rt60: 1.7, lp: 1800, pre: 0.03, density: 0.35, echoes: [[0.09, 0.22, 3000], [0.26, 0.12, 1800], [0.55, 0.07, 1200]] },
  yard: { dur: 2.0, rt60: 1.4, lp: 2800, pre: 0.015, density: 0.6, echoes: [[0.035, 0.32, 5000], [0.072, 0.26, 4000], [0.13, 0.2, 3000], [0.21, 0.13, 2400], [0.34, 0.08, 1800]] },
  street: { dur: 1.8, rt60: 1.2, lp: 3500, pre: 0.008, density: 0.8, echoes: [[0.018, 0.38, 6000], [0.036, 0.3, 5000], [0.054, 0.24, 4500], [0.09, 0.18, 3500], [0.15, 0.1, 2500]] },
};

// Gunshot recipes. sample: recorded layer (src/audio_samples_data.js) or null (synthesised body);
// rate: playback rate of the recording; shape: [hold s, decay tau s] re-shaping a compressed recording;
// body: gain of the main layer; mech: mechanical click [freqHz, decay s, gain]; thump: low punch
// [f0, f1, tau, gain]; far: rate of the distant recording; vary: random rate spread (+-) per shot;
// level: overall loudness; reach: distance multiplier (louder guns carry further).
export const GUNS_AUDIO = {
  ar: { sample: 'ar', rate: 1, shape: null, body: 1, mech: [3400, 0.018, 0.35], thump: [110, 60, 0.025, 0.2], far: 1.05, vary: 0.035, level: 1, reach: 1 },
  minigun: { sample: 'ar', rate: 1.12, shape: [0.012, 0.045], body: 0.9, mech: [4200, 0.01, 0.2], thump: [130, 60, 0.02, 0.16], far: 1.12, vary: 0.04, level: 0.7, reach: 1 },
  revolver: { sample: 'revolver', rate: 0.94, shape: null, body: 1, mech: [2600, 0.03, 0.4], thump: [90, 40, 0.04, 0.3], far: 0.92, vary: 0.03, level: 1, reach: 1.1 },
  shotgun: { sample: 'shotgun', rate: 0.97, shape: [0.035, 0.11], body: 1, mech: [1900, 0.035, 0.3], thump: [75, 35, 0.06, 0.4], far: 0.82, vary: 0.03, level: 1, reach: 1.2 },
  sniper: { sample: 'sniper', rate: 0.86, shape: [0.03, 0.16], body: 1, mech: [2300, 0.04, 0.35], thump: [65, 30, 0.07, 0.45], far: 0.78, vary: 0.02, level: 1, reach: 1.5 },
};
// Reuse the same recordings. Playback rate and the distant layer distinguish each mix.
// The last number moves the synthesised mechanical click's pitch, so each id's action sounds its own.
for (const [id, base, rate, far, mk] of [
  ['m4a1', 'ar', 1.04, 1.02, 1.12], ['ak12', 'ar', 0.91, 0.96, 0.82], ['qbz191', 'ar', 0.98, 1.08, 1.05],
  ['mp7', 'ar', 1.19, 0.83, 1.25], ['m82', 'sniper', 0.76, 0.9, 0.88], ['benelli', 'shotgun', 1.07, 0.76, 1.1],
  ['qbu203', 'sniper', 0.95, 0.84, 1.06], ['dronegun', 'ar', 1.5, 0.7, 1.6],
]) { const B = GUNS_AUDIO[base]; GUNS_AUDIO[id] = { ...B, rate, far, mech: [B.mech[0] * mk, B.mech[1], B.mech[2]] }; }
GUNS_AUDIO.dronegun = { ...GUNS_AUDIO.dronegun, level: 0.55, reach: 0.7 }; // a small gun: quieter, carries less
export const SHOT_VARIANTS = 4;    // synthesised mech / thump variants per weapon

// Bullet passing the listener: supersonic crack within `crack` m (an N-wave whose length grows with the
// miss distance), a subsonic whizz otherwise. Ricochet whine.
// crack: a supersonic round is heard as a crack out to `crack` m from the listener; its peak falls with the
// miss distance as (ref / miss)^fall (the N-wave law, Whitham), and its N-wave lengthens (bank variant by miss:
// `bins` m). A subsonic round only whizzes within `whizMax` m.
export const PASSBY = { crack: 10, ref: 1, fall: 0.75, bins: [2, 5], crackMs: [0.18, 0.6], gain: 0.8, whizGain: 0.35, whizMax: 2, sonic: 343 };

// Footsteps. Actions scale the surface's step (src/config_steps.js): gain, rate (pitch), lp (Hz cutoff), gear (rattle layer).
// Event hooks (src/audio_hooks.js): share of concrete / metal hits that ricochet; soldier speeds (m/s) that
// count as sprint / crouch steps; slowest landing / body fall that makes a sound; step events for a soldier
// silence bot.js's distance-based steps for `fresh` s.
export const HOOKS = { ricochet: 0.1, ricochetMats: ['metal', 'concrete'], sprint: 5.2, crouch: 1.8, land: 2, fall: 0.5, fresh: 1.2, tinkMin: 0.6, tinkFull: 4 };

export const STEPS = {
  action: STEP_ACTIONS,                         // per action: contact gains, heel-toe gap, rate, gain (src/config_steps.js)
  // own: the player's own feet; ownSend: their reverb send over a nearby sound's (a boot on the ground
  // excites the space around the listener); foe: enemy feet; reach: distance model; wetSplash: rain layer
  own: 0.32, ownSend: 1.25, foe: 1.2, reach: 0.7, wetSplash: 0.3,
};

// ---------------------------------------------------------------------------------------------- recorded pack
// The optional `audio` asset pack (assets/audio_pack/, built by build.mjs --packs, loaded by src/audio_pack.js).
// Every key below is a pack file name without `.mp3`. Without the pack (single-file build, a failed fetch or a
// failed decode) each use falls back to the embedded recordings and the synthesis above.
// decode: at most `perFrame` decodes started per frame and `inFlight` at once; `budgetMB` caps decoded memory
// (beds of other maps are released first); `norm` brings one-shots to a common RMS (dBFS over `normMs`) so
// variants of a class sit at one level, clamped to +-`normClamp` dB.
export const PACK_AUDIO = {
  prefix: 'audio_pack/', ext: '.mp3', perFrame: 1, inFlight: 2, budgetMB: 40, retry: false,
  norm: { gun: -14.5, mech: -23, impact: -20, far: -13, tail: -15, amb: -20, explo: -10, voice: -18, ui: -20, sting: -14 }, normMs: 120, normClamp: 8,
};

// Voice tiers (src/audio_voice.js): a new sound only takes a voice from a lower tier (or from its own tier
// when it is louder). Own shot > enemy footsteps > others' shots > impacts > ambience one-shots. A bullet
// crack and a nearby explosion share the own tier (threat cues). After `hold` s a voice drops to tier 2
// (its loud start is over), so an old tail never blocks a fresh footstep; held loops keep their tier.
export const TIER = { ui: 6, own: 5, crack: 5, explosion: 5, stepFoe: 4, shot: 3, loop: 3, other: 2, amb: 1, hold: 0.25 };

// Firearm classes for the recorded sets. Each gun id gets a class and its own tuning so two rifles differ:
// v: body variants (pack gun_<id>_<n>, each weapon's own mastered set: tools/audio_pack_recipes.py; 0 = the
// embedded recording of that id), rate: body playback rate, gain: body level, tone: rate
// spread +-, tail: tail level multiplier, far: distant set. Bodies, mech and sub layers jitter independently:
// level +-dB, rate +-, start offset 0..ms.
export const GUN_CLASS = {
  ar: 'rifle', m4a1: 'rifle', ak12: 'rifle', qbz191: 'rifle',
  mp7: 'smg', dronegun: 'smg', minigun: 'smg', revolver: 'pistol',
  shotgun: 'shotgun', benelli: 'shotgun', sniper: 'heavy', m82: 'heavy', qbu203: 'heavy',
};
export const GUN_TUNE = {
  ar: { v: [1, 2, 3], rate: 1, gain: 1 },
  m4a1: { v: [1, 2, 3], rate: 1, gain: 0.96 },
  ak12: { v: [1, 2, 3], rate: 1, gain: 1.06 },
  qbz191: { v: [1, 2, 3], rate: 1, gain: 0.98 },
  mp7: { v: [1, 2, 3], rate: 1, gain: 0.9 },
  dronegun: { v: [1, 2, 1], rate: 1, gain: 0.55 }, // the small gun under the drone: higher and quieter
  minigun: { v: [1, 2, 3], rate: 1, gain: 0.75 },
  revolver: { v: [1, 2, 3], rate: 1, gain: 1.45 },
  shotgun: { v: [1, 2, 3], rate: 1, gain: 1 },
  benelli: { v: [1, 2, 3], rate: 1, gain: 1.5 },
  sniper: { v: [1, 2, 3], rate: 1, gain: 1 },
  m82: { v: [1, 2, 3], rate: 1, gain: 1.12 },
  qbu203: { v: [1, 2, 3], rate: 1, gain: 0.97 },
};
// per class: body gain over the synthesised layers, distant set, tail gain and rate, far report level
export const CLASS_AUDIO = {
  rifle: { body: 1.19, far: 'rifle', tail: 1, tailRate: 1, farGain: 1 },
  smg: { body: 0.95, far: 'light', tail: 0.75, tailRate: 1.08, farGain: 1.1 },
  pistol: { body: 0.71, far: 'light', tail: 0.85, tailRate: 1.05, farGain: 1.1 },
  shotgun: { body: 1.7, far: 'shotgun', tail: 1.15, tailRate: 0.95, farGain: 1.3 },
  heavy: { body: 2.2, far: 'heavy', tail: 1.35, tailRate: 0.9, farGain: 1.4 },
};
export const JITTER = { bodyDb: 1, mechDb: 1.5, subDb: 1.5, rate: 0.02, mechRate: 0.04, subRate: 0.03, offsetMs: 3 };
export const GUN_SETS = { variants: 4, far: 2 };

// Tails by the shooter's space (src/audio_space_probe.js). keys: pack tails; gain at the shooter;
// delay: s after the body onset; sendKeep: share of the convolver sends kept while a recorded tail plays (no
// double tail); grow: extra tail level with distance (reverberant field), up to `growMax`.
export const TAILS = {
  open: { keys: ['tail_open_1', 'tail_open_2'], gain: 0.2 },
  urban: { keys: ['tail_urban_1', 'tail_urban_2'], gain: 0.22 },
  indoor: { keys: ['tail_indoor_1', 'tail_indoor_2'], gain: 0.34 },
  room: { keys: ['tail_room_1'], gain: 0.36 },
  delay: 0.012, sendKeep: 0.42, grow: 0.35, growMax: 2.2, own: 0.85, minWeight: 0.06,
};
// Space classifier: rays from the shooter (up for sky, `dirs` around for walls, out to `reach` m), refreshed
// at most every `ttl` s per shooter and at most `perFrame` shooters per frame.
export const SPACE_PROBE = { reach: 24, up: 30, dirs: 8, ttl: 0.4, perFrame: 1, keep: 24, eye: 2,
  room: 4.5, hall: 14, street: 0.35, cover: 0.6, delayMin: 0.006, delayMax: 0.065 }; // eye: m above the feet the rays start (over most cover)

// Moving-listener occlusion/distance refresh for longer positional voices (realistic preset, src/audio_voice.js).
export const VOICE_EVOLVE = { minDur: 0.9, maxPerFrame: 1, topN: 3, every: 0.1, tau: 0.015, gainEps: 0.005, cutEps: 30 };

// First-person breathing / exertion voice (src/audio_breath.js, realistic preset).
// Single looping filtered-noise chain on sys.sfx; calibrated for white noise through a bandpass
// so rendered output sits around -38 dBFS at rest and rises toward -29 dBFS at full exertion.
export const BREATH = {
  restHz: 0.2, maxHz: 0.48, inhaleFrac: 0.4,
  restDb: -38, maxDb: -29, filterCompDb: 15,
  inhaleMul: 0.62,
  inhaleHz: [1150, 1650], exhaleHz: [540, 820],
  inhaleQ: 1.5, exhaleQ: 1.1,
  exhaleBoostDb: 3.5, holdFade: 0.04, stepTau: 0.035, minGainStep: 0.0004, minFreqStep: 15,
};

// Distant reports per class (pack far_<set>_<n>), crossfaded from the close set by SPACE.far.
export const FAR_SETS = { light: ['far_light_1', 'far_light_2'], rifle: ['far_rifle_1', 'far_rifle_2'], shotgun: ['far_shotgun_1', 'far_shotgun_2'], heavy: ['far_heavy_1', 'far_heavy_2'] };

// Recorded layers over the synthesised impacts / explosions, by material. gain: recorded layer; synth: the
// synthesised layer's level while a recording plays.
export const IMPACT_REC = {
  metal: ['imp_metal_1', 'imp_metal_2', 'imp_metal_3'], wood: ['imp_wood_1', 'imp_wood_2', 'imp_wood_3'],
  glass: ['imp_glass_1', 'imp_glass_2', 'imp_glass_3'], flesh: ['imp_body_1', 'imp_body_2', 'imp_body_3'],
  dirt: ['imp_dirt_1', 'imp_dirt_2', 'imp_dirt_3'], water: ['imp_water_1', 'imp_water_2', 'imp_water_3'],
  gain: 0.55, synth: 0.6, ricochet: ['rico_1', 'rico_2', 'rico_3', 'rico_4', 'rico_5'], ricGain: 0.5,
};
export const EXPLO_REC = { close: ['explo_close_1', 'explo_close_2', 'explo_close_3'], far: ['explo_far_1', 'explo_far_2'], debris: ['debris_1', 'debris_2', 'debris_3'],
  gain: 1.15, synth: 0.6, fade: [30, 110], debrisGain: 0.35, debrisNear: 30, debrisDelay: 0.35 };

// Recorded footsteps (src/audio_step_rec.js). A sprite holds `count` steps in `slot` s slots, each about `lead` s in
// (`search`: how far past it to look for the peak; `gate`: share of the peak that marks the contact, `pre` s kept
// before it). gain / synth: the recorded and the synthesised layer, chosen so their sum (uncorrelated, so in power)
// is the old loudness; action: [level, rate]; alias: surfaces that share a sprite.
export const STEP_REC = {
  count: 6, slot: 0.5, lead: 0.06, search: 0.1, gate: 0.06, pre: 0.002, len: 0.42, fade: 0.04, gain: 0.85, synth: 0.5, spread: 0.03,
  alias: { rubber: 'interior', glass: 'concrete' },
  // both layers, dB: brings each surface back to the loudness it had before
  trim: { concrete: 2.6, asphalt: 0.6, setts: 0.8, flags: 0.6, tile: 1, interior: 1, gravel: 0.6, sand: 0.5, grass: 0.6, earth: 0.6, wood: 1.2, metal: 0.8, water: -2.6, rubber: 0, glass: 1.6 },
  action: { walk: [1, 1], sprint: [1.08, 1.04], crouch: [0.62, 0.92], land: [1.5, 0.86], plant: [0.6, 0.96] },
};

// Weapon handling recordings by game event (src/audio.js handling functions). Several keys = variants.
export const HANDLING = {
  magOut: { keys: ['mech_magout_1', '*magOut'], gain: 0.34 }, magIn: { keys: ['mech_magin_1', 'mech_magin_2', '*magIn'], gain: 0.4 },
  bolt: { keys: ['mech_charge_1', '*bolt'], gain: 0.4 }, pump: { keys: ['mech_pump_1'], gain: 0.42 },
  shellIn: { keys: ['mech_shell_1', 'mech_shell_3'], gain: 0.4 }, swap: { keys: ['mech_raise_1', 'mech_cloth_1'], gain: 0.3 },
  selector: { keys: ['mech_selector_1', 'mech_selector_2'], gain: 0.28 }, dry: { keys: ['mech_empty_1'], gain: 0.36 },
  boltOpen: { keys: ['mech_bolt_1'], gain: 0.42 }, boltClose: { keys: ['mech_bolt_2'], gain: 0.42 },
};
// UI clips and round / match stingers (UI bus; never during play except at round end).
export const UI_REC = { hover: ['ui_tick_1', 0.35], click: ['ui_click_1', 0.6], tick: ['ui_switch_1', 0.7], go: ['ui_confirm_1', 0.6],
  roundWin: ['sting_round_win_1', 0.5], roundLose: ['sting_round_lose_1', 0.5], matchWin: ['sting_match_win_2', 0.6], matchLose: ['sting_match_lose_1', 0.5] };

// Mix states (src/audio_mix_states.js). ambDuck: the ambience bus dips under nearby gunfire; lowHealth:
// below `below` hp the world (not enemy footsteps, not UI) is low-passed and dipped, recovering with health;
// nearMiss: a short dip when a round passes within `miss` m.
export const MIX_STATES = {
  ambDuck: { gain: 0.6, attack: 0.03, hold: 0.35, release: 1.4, minShot: 0.12, every: 0.08, merge: 0.04, maxQueue: 8 },
  lowHealth: { below: 25, cutoff: 3200, dipDb: -2.5, tau: 0.35 },
  nearMiss: { miss: 2, dipDb: -3, ms: 120, attack: 0.008 },
};

// Per-map ambience (src/audio_ambience.js). level: bed and positioned loops together, set so the ambience stays
// 10 dB under an enemy step at 10 m in the step's band; bed: [key, gain]
// looped (loop points: AMB_LOOPS); emit: positioned
// loops { key, at: [x, y, z], gain, ref (m) }; shots: one-shots { keys, every: [min, max] s, dist: [min, max] m
// around the listener (or at: fixed points), gain, bio (fewer in rain), wind (more in wind), up (m above) }.
export const AMB_LOOPS = {
  bed_port_1: [0.046042, 12.046042], bed_town_1: [0.046042, 12.046042], bed_village_1: [0.046042, 12.046042],
  bed_quarry_1: [0.046042, 12.046042], bed_city_1: [0.046042, 12.046042], bed_city_2: [0.046042, 12.046042],
  bed_sea_1: [0.046042, 12.046042], bed_hall_1: [0.046042, 12.046042],
  bed_street_1: [0.046042, 12.046042], bed_lane_1: [0.046042, 12.046042], bed_school_1: [0.046042, 12.046042],
  bed_waves_1: [0.046042, 12.046042], bed_lap_1: [0.046042, 12.046042], bed_children_1: [0.046042, 12.046042],
};
const GULLS = { keys: ['amb_gull_1', 'amb_gull_2'], every: [7, 18], dist: [25, 70], gain: 0.22, bio: true, up: 12 };
const BIRDS = { keys: ['amb_bird_tit_1', 'amb_bird_tit_2', 'amb_bird_sparrow_1'], every: [5, 14], dist: [15, 45], gain: 0.16, bio: true, up: 6 };
const CROW = { keys: ['amb_crow_1'], every: [20, 45], dist: [30, 70], gain: 0.18, bio: true, up: 10 };
const DOGS = { keys: ['amb_dog_1', 'amb_dog_2'], every: [25, 60], dist: [60, 120], gain: 0.2, bio: true };
const HORN = { keys: ['amb_horn_1'], every: [45, 100], dist: [180, 300], gain: 0.3 };
const GUST = { keys: ['amb_gust_1'], every: [10, 24], dist: [10, 25], gain: 0.2, wind: true, up: 4 };
const FLAG = { keys: ['amb_flag_1', 'amb_flag_2'], every: [12, 30], dist: [12, 30], gain: 0.22, wind: true, up: 5 };
const CAR = { keys: ['amb_car_1'], every: [14, 32], dist: [60, 110], gain: 0.22 };
const KOEL = { keys: ['amb_koel_1'], every: [18, 45], dist: [35, 80], gain: 0.13, bio: true, up: 8 };
const HKBIRD = { keys: ['amb_hkbird_1'], every: [8, 20], dist: [18, 45], gain: 0.14, bio: true, up: 6 };
export const AMBIENCE = {
  port: { level: 0.32, bed: ['bed_port_1', 0.55], emit: [{ key: 'bed_sea_1', at: [0, -1, 52], gain: 0.4, ref: 18 }, { key: 'bed_sea_1', at: [0, -1, -52], gain: 0.4, ref: 18 }],
    shots: [{ keys: ['amb_crane_1'], every: [10, 22], at: [[-36, 14, 0], [36, 14, 0]], gain: 0.3 }, HORN, GULLS, FLAG] },
  pier: { level: 0.39, bed: ['bed_sea_1', 0.48], emit: [{ key: 'bed_lap_1', at: [0, -1.5, 28], gain: 0.55, ref: 9 }, { key: 'bed_lap_1', at: [0, -1.5, -28], gain: 0.55, ref: 9 }],
    shots: [{ ...GULLS, every: [5, 13] }, { ...HORN, every: [35, 80] }, { keys: ['amb_crane_1'], every: [30, 60], dist: [150, 220], gain: 0.2 }, { keys: ['amb_rope_1'], every: [9, 22], dist: [10, 24], gain: 0.16 }, FLAG] },
  town: { level: 0.21, bed: ['bed_town_1', 0.5], emit: [],
    shots: [BIRDS, DOGS, { keys: ['amb_bell_1'], every: [35, 80], dist: [30, 60], gain: 0.14 }, CAR, CROW] },
  namwai: { level: 0.5, bed: ['bed_village_1', 0.3], emit: [{ key: 'bed_waves_1', at: [0, -1, 80], gain: 0.3, ref: 25 }],
    shots: [{ ...BIRDS, every: [4, 10] }, KOEL, { keys: ['amb_cicada_1'], every: [22, 48], dist: [25, 50], gain: 0.09, bio: true, up: 5 }, { ...DOGS, every: [18, 45], dist: [50, 110] }, CROW] },
  hkcentral: { level: 0.15, bed: ['bed_street_1', 1.2], emit: [{ key: 'bed_lane_1', at: [0, 4, -70], gain: 0.45, ref: 25 }, { key: 'bed_lane_1', at: [0, 4, 70], gain: 0.45, ref: 25 }],
    shots: [{ keys: ['amb_bus_1', 'amb_minibus_1'], every: [10, 24], dist: [35, 80], gain: 0.18 }, { ...CAR, every: [14, 30], dist: [40, 90] }, { keys: ['amb_crossing_1'], every: [14, 34], dist: [20, 50], gain: 0.13 }, { ...HORN, every: [60, 140], dist: [250, 400] }] },
  oceanpark: { level: 0.46, bed: ['bed_waves_1', 0.32], emit: [{ key: 'bed_children_1', at: [30, 2, -45], gain: 0.22, ref: 20 }],
    shots: [GULLS, { ...BIRDS, every: [8, 20] }, KOEL, { ...HORN, every: [60, 140] }, { ...GUST, every: [12, 28] }, FLAG] },
  bridge: { level: 0.5, bed: ['bed_quarry_1', 0.22], emit: [{ key: 'bed_city_1', at: [-70, 0, 0], gain: 0.45, ref: 25 }, { key: 'bed_city_1', at: [70, 0, 0], gain: 0.45, ref: 25 }],
    shots: [{ ...CAR, every: [9, 22], dist: [50, 100] }, { ...GUST, every: [8, 18] }, { ...HORN, every: [60, 120], dist: [150, 260] }, { ...GULLS, every: [20, 45] }] },
  school: { level: 0.42, bed: ['bed_school_1', 0.36], emit: [{ key: 'bed_children_1', at: [-20, 0, 45], gain: 0.2, ref: 18 }, { key: 'bed_city_2', at: [0, -10, -90], gain: 0.2, ref: 30 }],
    shots: [{ ...HKBIRD, every: [6, 14] }, { ...BIRDS, every: [8, 18] }, KOEL, { ...GUST, every: [14, 30], gain: 0.14 }, { keys: ['amb_schoolbell_1'], every: [70, 150], dist: [50, 80], gain: 0.12 }, { keys: ['amb_minibus_1'], every: [28, 60], dist: [100, 180], gain: 0.16 }] },
  peak: { level: 0.45, bed: ['bed_school_1', 0.4], emit: [{ key: 'bed_lane_1', at: [0, 4, -50], gain: 0.3, ref: 28 }],
    shots: [{ ...HKBIRD, every: [7, 16] }, { ...BIRDS, every: [8, 18] }, KOEL, { ...GUST, every: [10, 22], gain: 0.18 }, { keys: ['amb_bus_1'], every: [24, 52], dist: [70, 140], gain: 0.18 }] },
  default: { level: 0.3, bed: ['bed_town_1', 0.4], emit: [], shots: [BIRDS] },
};
// scatter: no repeat within the last `noRepeat` picks per entry; pitch +-semitones (Mraz: 0..2), level +-dB,
// at most `maxLive` one-shots at once, a `rainBio` share of animal calls in rain, gust rate x (1 + wind * `windRate`)
export const AMB_SCATTER = { noRepeat: 2, semis: 1.5, db: 3, maxLive: 2, rainBio: 0.3, windRate: 2, reach: 1.6, start: 3, fade: 2.5, synthFade: 1.5 };

// SOUND2 (src/audio_env.js). The gun tail is chosen from the space around the shooter and, for a shot further
// away, the listener's own space: a street around you slaps back a distant shot, a hall around you rings.
// share: weight of the listener's space once the shooter is `at` m or more away (0 next to you: same space).
export const LISTEN_SPACE = { share: 0.4, at: 30 };
// Elevation without HRTF (touch, low quality: a stereo pan cannot say up or down): a source below the listener
// is darkened (the body and floor shadow it), up to cutoff x (1 - below) when it is `steep` (dy / d) below.
export const ELEVATION = { below: 0.5, steep: 0.6, min: 1.5 };   // min: m of height difference before it counts
// Per-category gain points other systems may drive (weather masking, a menu): plain multipliers 0..2 applied
// when a sound starts. steps: all footsteps; shots: gunfire; impacts: hits, ricochets, cases, breaking, bodies;
// handling: reloads and weapon handling; explo: explosions. Beds have their own bus (AudioSys.setCategory('amb')).
export const CATEGORIES = ['steps', 'shots', 'impacts', 'handling', 'explo'];
// Bed without an audible loop: a second copy of the bed at a slightly lower rate starts elsewhere in the loop,
// and two slow LFOs (incommensurate rates) cross-fade the copies, so the mix never repeats on the loop length.
// Indoors the bed is muffled (outside heard through walls) and a quiet room tone takes over.
// pan: how far apart the two copies sit (-pan / +pan), so the bed is around the listener, not in his forehead.
export const AMB_BED = { pan: 0.75, rate2: 0.917, split: 1, lfo: [0.041, 0.029], depth: 0.3,
  noiseRates: [1, 0.873, 0.791], wander: { hz: [0.071, 0.053, 0.037], depth: 0.05 }, synthLfo: [0.11, 0.047], synthSwell: [0.008, 0.005], indoorCut: 900, indoorGain: 0.55,
  roomTone: 0.3, follow: 0.6 };
// The long tail of a blast (src/audio.js explosion): the pressure wave rolling back off terrain and buildings,
// a low noise that swells over `attack` s and dies over `dur` s, `delay` s after the blast; relatively louder
// further away (up to x (1 + farMore) at `at` m) where the direct blast has lost its punch.
export const EXPLO_TAIL = { gain: 0.32, attack: 0.3, dur: 3.4, delay: 0.1, f0: 420, f1: 70, farMore: 0.8, at: 80, rev: 0.7 };
