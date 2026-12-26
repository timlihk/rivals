// Pure formatters that put the player's current bindings into the Help rows, the coach and the on-screen HUD
// hints, in the page's language (templates in src/keybind_text.js, fixed texts in the src/text_*.js tables).
// In English with the shipped bindings every string is exactly the one the game showed before rebinding
// (test/keybind_hints.test.mjs).
// Built-in extra keys (arrows, ] / [, Right Shift) still work until an action claims them
// (src/keybind_route.js), and the hints mention them only while they do.
import { DEFAULT_BINDINGS } from './config_keybind.js';
import { kt, formatKey, shortKey, getKeybindLang } from './keybind_text.js';
import { t as menuText } from './menu_text.js';

const bOf = (bindings) => (bindings && typeof bindings === 'object' ? bindings : DEFAULT_BINDINGS);
const fk = (b, id) => formatKey(b[id] ?? DEFAULT_BINDINGS[id]);
const sk = (b, id) => shortKey(b[id] ?? DEFAULT_BINDINGS[id]);
const claimed = (b, tokens) => Object.values(b).some((tok) => tokens.includes(tok));
const t = (key, vars) => kt(key, vars);

const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

function moveCluster(b) {
  const keys = ['moveForward', 'moveLeft', 'moveBack', 'moveRight'].map((id) => sk(b, id));
  return keys.every((k) => k.length === 1) ? keys.join('') : keys.join('/');
}

function breathKeys(b) {
  if (b.sprint === 'ShiftLeft') return 'Shift';
  return claimed(b, ['ShiftRight']) ? fk(b, 'sprint') : t('orRightShift', { k: fk(b, 'sprint') });
}

const fireHeld = (b) => (b.fire === 'Mouse0' ? t('leftMouse') : fk(b, 'fire'));

// one formatter per help row, by the start of the row's stable English label (src/help_data.js)
const HELP_ROWS = [
  ['Move', (b) => t('helpMove', { f: fk(b, 'moveForward'), l: fk(b, 'moveLeft'), b: fk(b, 'moveBack'), r: fk(b, 'moveRight') })
    + (claimed(b, ARROWS) ? '' : t('helpMoveArrows'))],
  ['Sprint', (b) => t('helpSprint', { k: fk(b, 'sprint') })],
  ['Jump', (b) => fk(b, 'jump')],
  ['Crouch', (b) => t('helpCrouch', { k: fk(b, 'crouch') })],
  ['Slide', (b) => t('helpSlide', { k: fk(b, 'crouch') })],
  ['Lean out', (b) => t('helpLean', { l: fk(b, 'leanLeft'), r: fk(b, 'leanRight') })],
  ['Vault a wall', (b) => t('helpVault', { k: fk(b, 'jump') })],
  ['Fire', (b) => fk(b, 'fire')],
  ['Aim /', (b) => t('helpAim', { aim: fk(b, 'aim'), aimKey: fk(b, 'aimKey') })],
  ['Scope zoom', (b) => t('helpZoom', { in: fk(b, 'zoomIn'), out: fk(b, 'zoomOut') })
    + (claimed(b, ['BracketRight', 'BracketLeft']) ? '' : t('helpZoomBrackets'))],
  ['Hold breath', (b) => t('helpBreath', { k: breathKeys(b) })],
  ['Reload', (b) => fk(b, 'reload')],
  ['Grenade', (b) => t('helpGrenade', { k: fk(b, 'grenade') })],
  ['Pick a weapon', (b) => t('helpSlots', { s1: fk(b, 'slot1'), s2: fk(b, 'slot2'), s3: fk(b, 'slot3') })],
  ['Back to the last', (b) => fk(b, 'lastWeapon')],
  ['Detonate', (b) => t('helpDetonate', { k: b.aim === 'Mouse2' ? t('rightClick') : fk(b, 'aim') })],
  ['Grapple gun: throw', (b) => t('helpGrappleThrow', { k: fk(b, 'fire') })],
  ['Grapple gun: let go', (b) => t('helpGrappleRelease', { fire: fk(b, 'fire'), jump: fk(b, 'jump') })],
  ['Spy drone: launch', (b) => t('helpDroneLaunch', { k: fk(b, 'fire'), held: fireHeld(b) })],
  ['Spy drone: dive', (b) => t('helpDroneDive', { k: fk(b, 'droneDive') })],
  ['Spy drone: recall', (b) => fk(b, 'droneRecall')],
  ['Spy drone: climb', (b) => t('helpDroneClimb', { up: fk(b, 'droneClimb'), down: fk(b, 'droneDescend') })],
  ['Spy drone: speed boost', (b) => t('helpDroneBoost', { k: fk(b, 'droneBoost') })],
  ['Spy drone: drop', (b) => t('helpDroneBomb', { k: fk(b, 'droneBomb') })],
  ['Shrink ray', (b) => t('helpHeld', { k: fk(b, 'fire') })],
  ['Use a reward', (b) => t('helpStreak', { k: fk(b, 'streakUse'), fire: fk(b, 'fire'), aim: fk(b, 'aim') })],
  ['Supply crate instead', (b) => t('helpStreakCrate', { k: fk(b, 'streakUse') })],
  ['Action on screen', (b) => t('helpContext', { k: fk(b, 'contextAction') })],
  ['Mark a spot', (b) => (claimed(b, ['Mouse1']) ? '' : t('helpPingMouse')) + t('helpPing', { k: fk(b, 'ping') })],
  ['Shared practice', (b) => t('helpPractice', { r: fk(b, 'practiceRespawn'), s: fk(b, 'practiceStart') })],
  ['Scoreboard', (b) => t('helpHeld', { k: fk(b, 'scoreboard') })],
  ['Watch the next', (b) => (b.fire === 'Mouse0' ? t('leftClick') : fk(b, 'fire'))],
  ['Change weapon', (b) => t('helpRespawnWeapon', { pick: fk(b, 'respawnWeapon') })],
  ['Deploy after', (b) => fk(b, 'deploy')],
  // the kill replay's skip reads the jump key (src/killcam_play.js) and the click that watches the next player
  ['Skip the replay', (b) => fk(b, 'jump') + (b.fire === 'Mouse0' ? ' or left click' : ' or ' + fk(b, 'fire'))],
];

/** The keyboard + mouse cell of a help row for these bindings; a row without a rebindable key shows its own
 *  text in the page's language (src/text_help.js). */
export function formatHelpRowKeys(row, bindings) {
  if (!row) return '';
  const hit = HELP_ROWS.find(([label]) => row.label.startsWith(label));
  return hit ? hit[1](bOf(bindings)) : menuText('help.' + row.label + '.keys');
}

/** Desktop key names for the drone camera line (src/specials_hud.js); touch shows TAP for the dive.
 *  recallKey also stands behind the red "RECALL" warnings (src/drone_alerts.js): the right mouse button reads as
 *  words, since a new player does not know "RMB". Touch has its own RECALL button, so no key is named there.
 *  Called every frame: the result is kept until the bindings or the language change. */
let droneMemo = { b: null, touch: null, lang: null, out: null };
export function droneHudHints(bindings, touch) {
  const b = bOf(bindings), lang = getKeybindLang();
  if (droneMemo.b === b && droneMemo.touch === !!touch && droneMemo.lang === lang) return droneMemo.out;
  const out = touch ? { fireKey: '', diveKey: 'TAP', climbKey: '', descendKey: '', bombKey: '', boostKey: '', recallKey: '' } : {
    recallKey: b.droneRecall === 'Mouse2' ? t('rightClick').toUpperCase() : sk(b, 'droneRecall'),
    fireKey: b.fire === 'Mouse0' ? '' : sk(b, 'fire'),
    diveKey: sk(b, 'droneDive'),
    climbKey: sk(b, 'droneClimb'),
    descendKey: sk(b, 'droneDescend'),
    bombKey: sk(b, 'droneBomb'),
    boostKey: sk(b, 'droneBoost'),
  };
  droneMemo = { b, touch: !!touch, lang, out };
  return out;
}

export function grappleHudHint(nearLedge, kind, bindings, touch) {
  if (!nearLedge) return menuText(kind === 'enemy' ? 'grapple.yank' : 'grapple.rope');
  const b = bOf(bindings);
  return touch || b.jump === 'Space' ? menuText('grapple.climb') : menuText('grapple.climbKey', { key: sk(b, 'jump') });
}

export const nadeHudKey = (bindings) => '[' + sk(bOf(bindings), 'grenade') + ']';

export const reloadHudKey = (bindings) => '[' + sk(bOf(bindings), 'reload') + ']';

export const slotHudKeys = (bindings) => ['slot1', 'slot2', 'slot3'].map((id) => sk(bOf(bindings), id));

// the first-match controls coach (src/hud_coach_steps.js), at most COACH_CONFIG.maxWords words
const COACH = {
  look: () => t('coachLook'),
  move: (b) => t('coachMove', { keys: moveCluster(b) }),
  fire: (b) => (b.fire === 'Mouse0' ? t('coachFireMouse') : t('coachFireKey', { k: sk(b, 'fire') })),
  aim: (b) => t('coachAim', { aim: b.aim === 'Mouse2' ? t('coachRightClick') : sk(b, 'aim'), key: sk(b, 'aimKey') }),
  reload: (b) => t('coachReload', { k: sk(b, 'reload') }),
  sprint: (b) => t('coachSprint', { k: fk(b, 'sprint'), c: sk(b, 'crouch') }),
  crouch: (b) => t('coachCrouch', { k: sk(b, 'crouch') }),
  swap: (b) => (b.slot1 === 'Digit1' && b.slot2 === 'Digit2' && b.slot3 === 'Digit3'
    ? t('coachSwapDefault') : t('coachSwap', { a: sk(b, 'slot1'), b: sk(b, 'slot2'), c: sk(b, 'slot3') })),
  frag: (b) => t('coachFrag', { k: sk(b, 'grenade') }),
  ready: () => t('coachReady'),
};

export function coachDesktopHint(stepId, bindings) {
  const f = COACH[stepId];
  return f ? f(bOf(bindings)) : '';
}

export function respawnHudHints(bindings) {
  const b = bOf(bindings);
  const pickKey = fk(b, 'respawnWeapon'), deployKey = fk(b, 'deploy');
  return {
    pickKey,
    deployKey,
    pickTip: t('rsPickTip', { pick: pickKey }),
    keysLine: t('rsKeysLine', { deploy: deployKey }),
  };
}

export function practiceHudHints(bindings, done, flags, touch) {
  const b = bOf(bindings);
  let task;
  if (!(done & flags.move)) task = touch ? menuText('pr.moveTouch') : t('prWalk', { keys: moveCluster(b) });
  else if (!(done & flags.aim)) task = touch ? menuText('pr.aimTouch') : t('prAim', { key: fk(b, 'aimKey') });
  else if (!(done & flags.spawn)) task = menuText('pr.spawn');
  else task = menuText('pr.ready');
  return {
    task,
    respawnLabel: touch ? menuText('pr.respawn') : t('prBtnRespawn', { key: sk(b, 'practiceRespawn') }),
    startLabel: touch ? menuText('pr.score') : t('prBtnStart', { key: sk(b, 'practiceStart') }),
  };
}
