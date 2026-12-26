// Every string of the start screen and its sheets (src/menu_*.js), in one table per language; the other
// screens' tables are listed in src/text_all.js. Adding a string: the design notes.
// t(key, vars) fills {name} placeholders. The language: src/lang_pick.js (a ?lang= link, the saved choice, the browser).
import { RULE_IDS, RULE_LABELS } from './config_rules.js';
import { WXC_EN, WXC_ZH } from './weather_change_text.js';
import { registerText } from './i18n.js';
import { MENU_ZH } from './menu_text_zh.js';
import { registerAllText } from './text_all.js';
import { WCARD_EN, WCARD_ZH } from './menu_weapon_text.js';

const EN = {
  playBot: 'Play vs bot', playTeam: 'Play with bots', playStart: 'Start match',
  playNoRoom: 'Create or join a room', playWaitFriend: 'Waiting for your friend', playWaitHost: 'The host starts the match',
  tileMode: 'Mode', tileMap: 'Map', tileWeapon: 'Weapon', change: 'Change',
  hostChoice: "Host's choice", firstLobbyMap: 'First map in the lobby',
  settings: 'Settings', help: 'Help', credits: 'Credits',
  back: 'Back',
  modeTitle: 'Mode', modeAsk: 'How do you want to play?',
  modeSolo: 'Vs bot', modeSoloDesc: 'You against a computer soldier',
  modeLan: 'With a friend', modeLanDesc: 'One against one, on two devices',
  modeTeam: 'Team battle', modeTeamDesc: 'Blue against Red, up to 8 players',
  skill: 'Bot skill', easy: 'Rookie', easyDesc: 'Slow to react, misses a lot', normal: 'Veteran', normalDesc: 'A fair fight',
  hard: 'Elite', hardDesc: 'Fast and accurate',
  rules: 'Rules', standard: 'Standard', standardDesc: 'Arcade pace, hit markers, aim circle',
  realistic: 'Realistic', realisticDesc: 'Two hits can win, no screen helpers, real bullet drop',
  friendlyFire: 'Friendly fire hurts the shooter', rulesHost: 'The host chooses the rules and the match length.',
  length: 'Match length', lengthStd: 'Standard', lengthQuick: 'Quick',
  lengthStdDuel: 'First to {wins} rounds', lengthQuickDuel: 'First to {wins} rounds',
  lengthStdTeam: '{kills} kills or {mins} minutes', lengthQuickTeam: '{kills} kills or {mins} minutes',
  mapTitle: 'Map', randomWx: 'Random', randomWxDesc: 'A surprise each match', mapPick: 'Choose a map', weather: 'Weather', moreWeather: 'More weather', fewerWeather: 'Fewer',
  small: 'Small', large: 'Large',
  md_pier: 'Wooden pier over water', md_bridge: 'Steel road bridge', md_port: 'Stacks, crane and shed', md_town: 'Streets and old houses', md_hkcentral: 'Trams and tall towers',
  md_namwai: 'Village lanes and roofs', md_oceanpark: 'Seaside park terraces', md_school: 'School on a hillside', md_peak: 'Tram, plaza and lookout',
  weaponTitle: 'Weapon', equipped: 'Equipped', range: 'Range', rate: 'Fire rate', handling: 'Handling', magazine: 'Magazine',
  close: 'Close', mid: 'Medium', long: 'Long', slow: 'Slow', steady: 'Steady', fast: 'Fast',
  heavy: 'Heavy', normalH: 'Normal', light: 'Light', rounds: '{n} rounds', noMag: 'No reloading',
  alsoCarried: 'Always carried: revolver, knife and 2 grenades', modelCredits: 'Model credits',
  catRifle: 'Rifles', catService: 'Real guns', catHeavy: 'Heavy', catSpecial: 'Special', catSpecials: 'Gadgets',
  settingsTitle: 'Settings', gControls: 'Controls', gPicture: 'Picture', gSound: 'Sound', gAccess: 'Accessibility',
  sens: 'Look speed', adsSens: 'Look speed when zoomed', touchSens: 'Touch look speed', fov: 'Field of view (side to side)', botArcade: 'Bots use arcade guns (freeze ray, minigun, rockets)',
  aimMode: 'Aim with right click', aimHold: 'Hold', aimToggle: 'Toggle',
  cameraMotion: 'Camera movement', camReduced: 'Reduced', camNatural: 'Natural', camFull: 'Full',
  camForcedSetting: 'Camera movement stays on Reduced while Reduced motion is on.', camForcedDevice: 'Camera movement stays on Reduced: this device is set to reduce motion.',
  vol: 'Volume', quality: 'Graphics', invertY: 'Invert up and down look', autoLean: 'Lean at corners while aiming',
  autoVault: 'Climb low walls while running', leanButtons: 'Show lean buttons', voice: 'Announcer voice',
  lensFx: 'Rain drops and frost on screen', dof: 'Blur the gun when aiming (Ultra)', batterySaver: 'Battery saver (30 fps)',
  showFps: 'Show frame rate', keepQuality: 'Keep my graphics preset (never lower it for frame rate)', minimap: 'Show map in the corner',
  fullscreen: 'Full screen', fsAuto: 'Auto', fsOff: 'Off',
  dynRes: 'Resolution', drOn: 'Dynamic (holds the frame rate)', drOff: 'Always full',
  qAuto: 'Auto', qLow: 'Low', qTablet: 'Tablet', qMedium: 'Medium', qHigh: 'High', qUltra: 'Ultra',
  homescreen: 'For full screen on iPad or iPhone, tap Share and choose Add to Home Screen.',
  onlineCreate: 'Create a room', onlineCreateDesc: 'Get a code for your friend',
  onlineJoin: 'Join a room', onlineJoinDesc: "Type your friend's code",
  codeField: 'Four-letter room code', join: 'Join', yourRoom: 'Your room code',
  joined: 'Room', name: 'Your name', namePlaceholder: 'Type your name', players: 'Players',
  summarySolo: '{map} · against a bot · first to {wins} rounds', summaryLan: '{map} · with a friend · first to {wins} rounds',
  summaryTeam: 'Team battle · Blue against Red · up to 8 players',
  vsBotDetail: '{skill} bot · {rules} rules', lanDetail: 'Two devices · {rules} rules', teamDetail: 'Blue vs Red · {rules} rules',
  weaponDetail: '{range} range · {rate} fire',
  // the death card (src/death_text.js): where the fatal hit came from, relative to where you were facing
  death_front: 'From in front', death_frontRight: 'From in front, right', death_right: 'From your right',
  death_behindRight: 'From behind, right', death_behind: 'From behind', death_behindLeft: 'From behind, left',
  death_left: 'From your left', death_frontLeft: 'From in front, left',
  deathDist: '{n} m away', deathHead: 'Headshot', deathArea: 'Shooter near {area}', deathThrower: 'Thrown from near {area}',
  deathBlast: 'Blast {n} m away', deathMelee: 'Up close', deathFall: 'You fell too far', deathSelf: 'Your own blast',
  deathSelfFrag: 'Your own grenade', deathWhy: 'How you died',
  ...WXC_EN,
  ...WCARD_EN,
};

// Chinese: src/menu_text_zh.js (the rule names come from src/config_rules.js). A key it leaves out falls back to
// English. The lookup itself is src/i18n.js; t / setLang / tIn are re-exported here so every caller keeps working.
export const MENU_TEXT = { en: EN, zh: { ...Object.fromEntries(RULE_IDS.map((id) => [id, RULE_LABELS[id].zh])), ...MENU_ZH, ...WXC_ZH, ...WCARD_ZH } };
registerText(MENU_TEXT);
registerAllText();

export { t, tIn, setLang, getLang, onLang, tx, tAttr, dt, relabel, registerText, hasText } from './i18n.js';
