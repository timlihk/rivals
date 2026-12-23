// Hostile bots' shouts (src/foe_voice.js). Only bots shout: a human opponent is never
// given away. Lines are pack files voice_<a|b>_<line> (English recordings).
export const FOE_LINES = {
  //          prio: higher wins the moment; cd: s before the same line again; chance: share of events that speak
  grenade:  { prio: 90, cd: 5,  chance: 1 },
  contact:  { prio: 60, cd: 9,  chance: 0.8 },
  lookout:  { prio: 80, cd: 8,  chance: 1 },
  reload:   { prio: 50, cd: 8,  chance: 0.7, alt: 'cover', altShare: 0.35 },
  down:     { prio: 55, cd: 10, chance: 0.7 },
  suppress: { prio: 40, cd: 14, chance: 0.6 },
  push:     { prio: 35, cd: 18, chance: 0.6 },
  back:     { prio: 35, cd: 20, chance: 0.4 },
};
// how the squad's perception kinds (src/config_voice.js) are shouted by the other side
export const FOE_FROM_KIND = { spot: 'contact', nadeWarn: 'lookout', enemyDown: 'down', clear: 'push', covering: 'suppress', air: 'lookout' };
export const FOE_VOICE = {
  voices: ['a', 'b'], pollHz: 6,
  gap: 2.2,          // s between any two shouts
  speakerCd: 5,      // s before the same bot shouts again
  maxM: 45,          // m: farther ones are not worth a voice
  mouth: 1.6,        // m above the feet
  gain: 0.62,        // level at 2 m, times the voice volume (a little under that enemy's rifle, over his steps)
  reach: 1.5,        // distance multiplier (src/audio_space.js place)
  rate: [0.93, 1.07], // playback rate by bot, so a squad is not one person
  delay: [0.12, 0.35], // s of reaction before the line
};
