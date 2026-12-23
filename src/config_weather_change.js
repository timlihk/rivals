// Weather that changes during a match (src/weather_change*.js, src/weather_mix.js). Every tuning number of the
// feature is here. The looks themselves are the existing presets (src/weather_presets.js): a change blends
// from one preset to the next, it never adds a second look.
export const WX_CHANGE = {
  // menu choices of "Weather changes" (Map sheet); 'auto' takes the map's default below
  choices: ['auto', 'off', 'mild', 'stormy'],
  // the wire form the host sends with a match start: 0 fixed (as before), 1 mild, 2 stormy
  wire: { off: 0, mild: 1, stormy: 2 },
  // 'auto' per map. School is mostly corridors and classrooms (rain is barely seen or heard there); the
  // open maps get mild changes; nobody gets storms unless the host asks for them
  mapDefault: { pier: 'mild', bridge: 'mild', port: 'mild', town: 'mild', hkcentral: 'mild', namwai: 'mild', oceanpark: 'mild', school: 'off', peak: 'mild' },
  // 'auto' leaves a match that starts in one of these alone: a menu that says Clear stays clear (Mild or Stormy,
  // chosen by hand, still change it)
  autoFixed: ['clear'],
  // starting weathers that can change. The others (snow, dusk, night and the map looks such as NEON RAIN) are
  // a time of day or a look of their own: they stay fixed. Night + fog in particular would be unplayable.
  bases: ['clear', 'rain', 'storm', 'fog'],
  // which state may follow which (rain builds into a storm and eases back through rain; fog rolls in on a
  // clear or rainy day and lifts to clear)
  next: { clear: ['rain', 'fog'], rain: ['clear', 'storm', 'fog'], storm: ['rain'], fog: ['clear', 'rain'] },
  // per wire mode: relative weight of each state when it may follow, s held before the next change, s a
  // change takes (tens of seconds: rain starts, fog rolls in, never a pop)
  plan: {
    1: { weight: { clear: 4, rain: 2, fog: 1.2 }, hold: [100, 200], trans: [30, 45], first: [60, 120] },
    2: { weight: { clear: 1.5, rain: 2, storm: 3, fog: 1 }, hold: [60, 130], trans: [22, 35], first: [40, 80] },
  },
  horizon: 3600,        // s of schedule a match carries (longer than any match length)
  // ground wetness follows the rain slowly: wet in ~1/3 of a minute, dry again in ~2 minutes (time constants, s)
  wetRise: 20, wetDry: 110,
  // sky-light (IBL) re-bakes over one change, per graphics preset: one every few seconds, each a small step;
  // the cheaper presets take bigger steps (each bake is one short GPU burst, see the report)
  envSteps: { low: 4, tablet: 4, medium: 6, high: 10, ultra: 10 },
  lightningMin: 0.55,   // storm share above which lightning flashes and thunder is heard
  roofHz: 2,            // roof-material probes per second (rain on a metal roof sounds different)
  roofMetal: { hz: 5200, q: 4, gain: 0.5 }, // the extra ringing patter band under a metal roof
  loudReach: 0.9,      // audio reach at or above which a sound counts as loud (a gunshot: WEATHER.rules shot), below: quiet (hear)
  // a start time the page uses must lie within this window of its shared clock, else it counts locally (a team
  // t0 is up to TEAM.startCountdown 5 s ahead; the longest team match is 12 min, a duel has no clock limit)
  wtAheadMs: 60000,
  wtBehindMs: 4 * 3600000,
};
