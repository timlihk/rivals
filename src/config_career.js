// Career tuning: the stars a match gives, the ranks they add up to, the goal of a match and the
// sticker book. Everything is kept on this device only (browser storage): no account, no money, nothing on the wire.
// The rules are src/career_rules.js and src/career_goals.js; the screen is src/career_view.js and src/hud_goal.js.
export const CAREER = Object.freeze({
  on: true,                    // false: no goal, no stars, no sticker book; nothing is read or written
  storageKey: 'rivals.career.v1',
  nextOnHome: true,            // the start screen names the next match's goal under its summary line (false: it does not)
  version: 1,
  // ---- stars for one match (whole numbers; `cap` is the most that line can give) ----
  stars: Object.freeze({
    play: 10,                  // for finishing a match, whatever the result
    win: 10,                   // for winning it (Survive together: for the whole mission, see also `wave`)
    kill: 2, killCap: 40,      // per enemy beaten
    head: 1, headCap: 10,      // per head shot
    assist: 1, assistCap: 10,  // per assist
    medal: 3, medalCap: 30,    // per different medal earned in the match
    wave: 6, waveCap: 90,      // co-op: per wave cleared
    revive: 5, reviveCap: 20,  // co-op: per friend lifted up
    boss: 15, bossCap: 45,     // co-op: per leader beaten
    goal: 25,                  // the match goal reached
    matchCap: 250,             // the most one match can give (a broken table cannot plant a rank)
  }),
  starsMax: 1e7, countMax: 1e6,
  // ---- ranks: stars needed, in order. The names are text keys career.rank.<id> ----
  ranks: Object.freeze([
    Object.freeze({ id: 'recruit', at: 0 }),
    Object.freeze({ id: 'scout', at: 60 }),
    Object.freeze({ id: 'ranger', at: 160 }),
    Object.freeze({ id: 'guardian', at: 320 }),
    Object.freeze({ id: 'captain', at: 550 }),
    Object.freeze({ id: 'ace', at: 850 }),
    Object.freeze({ id: 'hero', at: 1250 }),
    Object.freeze({ id: 'champion', at: 1800 }),
    Object.freeze({ id: 'master', at: 2600 }),
    Object.freeze({ id: 'legend', at: 3800 }),
  ]),
  // ---- the goal of a match (src/career_goals.js): how many, by mode ----
  goal: Object.freeze({
    kills: Object.freeze({ duel: 3, tdm: 6, hold: 5, ctf: 5, coop: 10 }),
    hits: Object.freeze({ duel: 10, tdm: 15, hold: 15, ctf: 15, coop: 25 }), // shots that hit: the easy one, it moves with every hit
    heads: Object.freeze({ duel: 2, tdm: 3, hold: 3, ctf: 3, coop: 4 }),
    streak: 3,                 // enemies in a row without falling
    accuracy: 30, accuracyShots: 10, // % of shots that hit, counted from this many shots
    waveMin: 3, waveMax: 10,   // co-op "reach wave N": N = the best wave so far + 1, inside these (the mission has 10: COOP.last)
    bossFrom: 4,               // co-op "beat the leader" is offered once wave 4 has been reached
    // with a friend (two or more people in a co-op mission): "lift each other up" and "reach wave N together"
    friendLifts: 2,            // lifts by anyone on the team, in either direction
    friendWaveMin: 4, friendWave: 6, // N = the best wave so far + 1, inside these
    showS: 9,                  // s the goal stays on screen at the start of a match
    noteS: 3,                  // s it comes back when its count moves
    doneS: 5,                  // s it stays when it is reached
  }),
  // ---- sticker thresholds ----
  sticker: Object.freeze({ waves: Object.freeze([3, 5, 8]) /* the fourth, 'wave12', became 'mission' when a run got an end */, heads: 5, assists: 3, matches: 25, medalKinds: 8, starsBig: 1000,
    classKills: 10,            // enemies beaten with one weapon class, over all matches, for that class's sticker
    friendLifts: 2, friendWave: 6 }), // in one co-op mission with a friend
});

// the weapon classes a sticker counts: the tabs of the weapon picker (WEAPONS[id].cat)
export const CAREER_CLASSES = Object.freeze(['rifle', 'service', 'heavy', 'special', 'specials']);
// every map and mode a sticker counts (ids as the game uses them)
export const CAREER_MODES = Object.freeze(['duel', 'tdm', 'hold', 'ctf', 'coop']);
// the maps of src/maps.js MAP_ORDER (kept here so the rules stay free of the map builders; test/career.test.mjs compares)
export const CAREER_MAPS = Object.freeze(['pier', 'bridge', 'port', 'town', 'hkcentral', 'namwai', 'oceanpark', 'school', 'peak']);
