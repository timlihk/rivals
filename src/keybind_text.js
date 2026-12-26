// Strings and key names for key rebinding, in English and Chinese: the Settings > Controls panel and the
// templates that put the bound keys into the help screen, the coach and the HUD hints (src/keybind_hints.js).
// The language is the page's (src/i18n.js getLang). Letter keys are named by the player's keyboard layout
// where the browser can tell (Chrome's navigator.keyboard.getLayoutMap: Q on a QWERTY key is A on AZERTY).
import { getLang } from './i18n.js';

const UI_EN = {
  keybindingsTitle: 'Key bindings',
  resetAll: 'Reset all',
  resetOne: 'Reset',
  resetOneAria: 'Reset {action} to default',
  cancel: 'Cancel',
  pressKey: 'Press key…',
  listeningHint: 'Press any key or mouse button for {action} (Esc to cancel)',
  boundOk: '{action} set to {key}',
  swappedOk: '{action} set to {key} — swapped with {other} (now {otherKey})',
  conflictRefused: 'Cannot bind {action} to {key} — conflicts with {others}',
  reservedRefused: '{key} is kept for the browser or the system and cannot be bound',
  invalidRefused: 'That key cannot be used for a game action',
  resetOneOk: '{action} reset to {key}',
  resetAllOk: 'All key bindings reset to defaults',
  cancelled: 'Rebinding cancelled',

  grpMove: 'Movement',
  grpCombat: 'Combat & weapons',
  grpDrone: 'Spy drone',
  grpMatch: 'Match & interface',

  act_moveForward: 'Move forward',
  act_moveBack: 'Move backward',
  act_moveLeft: 'Move left',
  act_moveRight: 'Move right',
  act_sprint: 'Sprint / hold breath (scoped)',
  act_jump: 'Jump / vault / release grapple',
  act_crouch: 'Crouch / slide',
  act_leanLeft: 'Lean left',
  act_leanRight: 'Lean right',
  act_fire: 'Fire / use gadget',
  act_aim: 'Aim / detonate',
  act_aimKey: 'Aim (keyboard hold)',
  act_reload: 'Reload',
  act_grenade: 'Grenade',
  act_slot1: 'Primary / special weapon',
  act_slot2: 'Secondary weapon',
  act_slot3: 'Melee weapon',
  act_lastWeapon: 'Last weapon',
  act_zoomIn: 'Scope zoom in',
  act_zoomOut: 'Scope zoom out',
  act_droneClimb: 'Drone climb',
  act_droneDescend: 'Drone descend',
  act_droneDive: 'Drone dive & detonate',
  act_droneRecall: 'Drone recall',
  act_droneBomb: 'Drone grenade drop',
  act_droneBoost: 'Drone boost',
  act_streakUse: 'Kill-streak reward',
  act_scoreboard: 'Scoreboard',
  act_respawnWeapon: 'Change weapon (while dead)',
  act_deploy: 'Deploy (while dead)',
  act_practiceRespawn: 'Practice respawn',
  act_practiceStart: 'Start scoring (host)',
  act_contextAction: 'Action on screen (skip, get in ...)',
  act_ping: 'Mark a spot for your team',
};

const UI_ZH = {
  keybindingsTitle: '按键绑定',
  resetAll: '全部重置',
  resetOne: '重置',
  resetOneAria: '将「{action}」重置为默认',
  cancel: '取消',
  pressKey: '请按键…',
  listeningHint: '请为「{action}」按下按键或鼠标键（Esc 取消）',
  boundOk: '「{action}」已设为 {key}',
  swappedOk: '「{action}」已设为 {key} — 已与「{other}」交换（现为 {otherKey}）',
  conflictRefused: '无法将「{action}」绑定为 {key} — 与「{others}」冲突',
  reservedRefused: '{key} 由浏览器或系统保留，无法绑定',
  invalidRefused: '该按键不能用于游戏操作',
  resetOneOk: '「{action}」已重置为 {key}',
  resetAllOk: '所有按键已恢复默认',
  cancelled: '已取消修改按键',

  grpMove: '移动',
  grpCombat: '战斗与武器',
  grpDrone: '侦察无人机',
  grpMatch: '对局与界面',

  act_moveForward: '前进',
  act_moveBack: '后退',
  act_moveLeft: '左移',
  act_moveRight: '右移',
  act_sprint: '冲刺 / 屏息稳枪（开镜）',
  act_jump: '跳跃 / 翻越 / 松开钩索',
  act_crouch: '蹲伏 / 滑铲',
  act_leanLeft: '向左探身',
  act_leanRight: '向右探身',
  act_fire: '开火 / 使用装置',
  act_aim: '瞄准 / 引爆',
  act_aimKey: '按键瞄准（按住）',
  act_reload: '换弹',
  act_grenade: '手雷',
  act_slot1: '主武器 / 特殊武器',
  act_slot2: '副武器',
  act_slot3: '近战武器',
  act_lastWeapon: '上一把武器',
  act_zoomIn: '瞄准镜放大',
  act_zoomOut: '瞄准镜缩小',
  act_droneClimb: '无人机上升',
  act_droneDescend: '无人机下降',
  act_droneDive: '无人机俯冲引爆',
  act_droneRecall: '召回无人机',
  act_droneBomb: '无人机投弹',
  act_droneBoost: '无人机加速',
  act_streakUse: '连杀奖励',
  act_scoreboard: '计分板',
  act_respawnWeapon: '阵亡时切换武器',
  act_deploy: '阵亡后部署',
  act_practiceRespawn: '练习重生',
  act_practiceStart: '开始计分（房主）',
  act_contextAction: '屏幕上的动作（跳过、上车……）',
  act_ping: '给队友标记位置',
};

// help screen rows, coach prompts and HUD hints; {k}-style values are key names
const HUD_EN = {
  helpMove: '{f} {l} {b} {r}',
  helpMoveArrows: '  or  arrow keys',
  helpSprint: '{k} held (uses stamina)',
  helpHeld: '{k} held',
  helpSlide: '{k} while sprinting on the ground (uses stamina)',
  helpLean: '{l} / {r} held',
  helpVault: 'Run at it and press {k}; a running approach reaches higher',
  helpAim: '{aim} (Hold or Toggle in Settings), or {aimKey} held',
  helpCrouch: '{k} (Hold or Toggle in Settings)',
  helpZoom: 'Wheel while aiming, or {in} / {out}',
  helpZoomBrackets: ', or ] / [',
  helpBreath: '{k} while aiming a magnified sight',
  helpGrenade: 'Hold {k}, release to throw',
  helpSlots: '{s1} / {s2} / {s3}, or the wheel to cycle',
  helpDetonate: '{k} after placing a charge',
  helpGrappleThrow: '{k} at a wall, a ledge or a person',
  helpGrappleRelease: '{fire} again, or {jump}',
  helpDroneLaunch: '{k} to launch, {held} held to fire the drone gun (few rounds, no reload)',
  helpDroneBoost: '{k} while flying',
  helpDroneDive: '{k} while flying',
  helpDroneClimb: '{up} / {down} held while flying',
  helpStreak: '{k} opens it; {fire} uses it; {aim} puts it away',
  helpPing: '{k}, at most once a second', helpPingMouse: 'Middle mouse or ',
  helpStreakCrate: '{k} again while the air-strike rings are out',
  helpContext: '{k} (the key shown in the hint); some need a hold',
  helpDroneBomb: '{k} while flying (one grenade each flight)',
  helpPractice: '{r} to try a respawn. {s} starts scoring for the host',
  helpRespawnWeapon: '{pick}: stops the respawn countdown and frees the mouse. Then click a weapon, or arrow keys / 1-9; {pick} or Esc closes',
  rsKeysLine: 'Arrows / 1-9 · {deploy} deploy · Esc close',
  rsPickTip: 'Click a weapon below, or press {pick}, to change it. The countdown stops while you choose.',
  prWalk: 'Walk with {keys}',
  prAim: 'Move the mouse or hold {key} to aim',
  prBtnRespawn: '{key} · Respawn',
  prBtnStart: '{key} · Start scoring',
  leftMouse: 'left mouse', leftClick: 'Left click', rightClick: 'Right-click', orRightShift: '{k} or Right Shift',
  coachLook: 'Move mouse to look around',
  coachMove: 'Use {keys} to move',
  coachFireMouse: 'Left click to fire',
  coachFireKey: 'Press {k} to fire',
  coachAim: '{aim} or {key} to aim',
  coachRightClick: 'Right click',
  coachReload: 'Press {k} to reload',
  coachSprint: '{k} to sprint, {c} slides',
  coachCrouch: 'Hold {k} to crouch',
  coachSwapDefault: 'Press 1-3 to swap weapon',
  coachSwap: 'Press {a}/{b}/{c} to swap',
  coachFrag: 'Hold {k}, release to throw',
  coachReady: 'You are ready',
};

const HUD_ZH = {
  helpMove: '{f} {l} {b} {r}',
  helpMoveArrows: ' 或方向键',
  helpSprint: '按住 {k}（消耗体力）',
  helpHeld: '按住 {k}',
  helpCrouch: '{k}（在设置中选择按住或切换）',
  helpSlide: '在地面冲刺时按 {k}（消耗体力）',
  helpLean: '按住 {l} / {r}',
  helpVault: '跑向它并按 {k}；助跑能翻得更高',
  helpAim: '{aim}（设置里选按住或切换），或按住 {aimKey}',
  helpZoom: '瞄准时滚轮，或 {in} / {out}',
  helpZoomBrackets: '，或 ] / [',
  helpBreath: '用放大瞄具瞄准时按 {k}',
  helpGrenade: '按住 {k}，松开投出',
  helpSlots: '{s1} / {s2} / {s3}，或滚轮轮换',
  helpDetonate: '放置炸药后按 {k}',
  helpGrappleThrow: '对着墙、边缘或人按 {k}',
  helpGrappleRelease: '再按 {fire}，或按 {jump}',
  helpDroneLaunch: '{k} 放飞，按住 {held} 用无人机机枪射击（子弹很少，不用换弹）',
  helpDroneBoost: '飞行时按 {k}',
  helpDroneDive: '飞行时按 {k}',
  helpDroneClimb: '飞行时按住 {up} / {down}',
  helpDroneBomb: '飞行时按 {k}（每次飞行一枚）',
  helpStreak: '{k} 打开；{fire} 使用；{aim} 收起',
  helpPing: '{k}，每秒最多一次', helpPingMouse: '鼠标中键或 ',
  helpStreakCrate: '空袭圆圈出现时再按 {k}',
  helpContext: '{k}（提示上显示的键）；有些要长按',
  helpPractice: '按 {r} 试一次重生，按 {s} 由房主开始计分',
  helpRespawnWeapon: '{pick}：停下重生倒计时并放开鼠标。然后点一把武器，或用方向键 / 1-9；{pick} 或 Esc 关闭',
  rsKeysLine: '方向键 / 1-9 · {deploy} 出发 · Esc 关闭',
  rsPickTip: '点击下面的武器或按 {pick} 换一把。选择时倒计时暂停。',
  prWalk: '用 {keys} 走动',
  prAim: '移动鼠标，或按住 {key} 瞄准',
  prBtnRespawn: '{key} · 重生',
  prBtnStart: '{key} · 开始计分',
  leftMouse: '鼠标左键', leftClick: '左键', rightClick: '右键', orRightShift: '{k} 或右 Shift',
  coachLook: '移动鼠标环顾四周',
  coachMove: '用 {keys} 移动',
  coachFireMouse: '左键开火',
  coachFireKey: '按 {k} 开火',
  coachAim: '{aim}或 {key} 瞄准',
  coachRightClick: '右键',
  coachReload: '按 {k} 换弹',
  coachSprint: '{k} 冲刺，{c} 滑铲',
  coachCrouch: '按住 {k} 蹲下',
  coachSwapDefault: '按 1-3 换武器',
  coachSwap: '按 {a}/{b}/{c} 换武器',
  coachFrag: '按住 {k}，松开投出',
  coachReady: '准备好了',
};

export const KEYBIND_TEXT = Object.freeze({ en: Object.freeze({ ...UI_EN, ...HUD_EN }), zh: Object.freeze({ ...UI_ZH, ...HUD_ZH }) });
export const UI_TEXT_KEYS = Object.freeze(Object.keys(UI_EN));

const KEY_NAMES_EN = {
  Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
  Space: 'Space', Enter: 'Enter', Tab: 'Tab', Escape: 'Esc', Backspace: 'Backspace', Backquote: '`',
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl',
  AltLeft: 'Alt', AltRight: 'Right Alt', CapsLock: 'Caps Lock',
  Equal: '+', Minus: '−', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
};

const KEY_NAMES_ZH = {
  ...KEY_NAMES_EN,
  Mouse0: '鼠标左键', Mouse1: '鼠标中键', Mouse2: '鼠标右键', Mouse3: '鼠标侧键 4', Mouse4: '鼠标侧键 5',
  Space: '空格', Enter: '回车', Backspace: '退格', ShiftRight: '右 Shift', ControlRight: '右 Ctrl', AltRight: '右 Alt',
};

const SHORT_NAMES = {
  Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', Mouse3: 'M4', Mouse4: 'M5',
  Space: 'SPACE', Enter: 'ENTER', Tab: 'TAB', Escape: 'ESC', Backspace: 'BKSP', Backquote: '`',
  ShiftLeft: 'SHIFT', ShiftRight: 'RSHIFT', ControlLeft: 'CTRL', ControlRight: 'RCTRL',
  AltLeft: 'ALT', AltRight: 'RALT', CapsLock: 'CAPS',
  Equal: '+', Minus: '-', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\',
  ArrowUp: 'UP', ArrowDown: 'DN', ArrowLeft: 'LT', ArrowRight: 'RT',
  Insert: 'INS', Delete: 'DEL', Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDN',
  NumpadAdd: 'N+', NumpadSubtract: 'N-', NumpadMultiply: 'N*', NumpadDivide: 'N/',
  NumpadDecimal: 'N.', NumpadEnter: 'NENT',
};

let forcedLang = null; // tests pin a language; the game follows the page (src/i18n.js)
export function setKeybindLang(l) { forcedLang = l && KEYBIND_TEXT[l] ? l : null; }
export function getKeybindLang() { return forcedLang || (KEYBIND_TEXT[getLang()] ? getLang() : 'en'); }

export function kt(key, vars, lang) {
  const l = lang && KEYBIND_TEXT[lang] ? lang : getKeybindLang();
  let s = KEYBIND_TEXT[l][key] ?? KEYBIND_TEXT.en[key] ?? key;
  if (vars) for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
  return s;
}

let layout = null; // KeyboardEvent.code -> the character it types, for the player's layout (null: assume QWERTY)

/** Use this layout map (navigator.keyboard.getLayoutMap(), or a test Map) to name letter keys. */
export function setKeyLayout(map) { layout = map && typeof map.get === 'function' ? map : null; }

/** Ask the browser for the keyboard layout; resolves true once letter keys are named by it. */
export function loadKeyLayout(nav = globalThis.navigator) {
  try {
    const kb = nav && nav.keyboard;
    if (!kb || typeof kb.getLayoutMap !== 'function') return Promise.resolve(false);
    return kb.getLayoutMap().then((m) => { setKeyLayout(m); return true; }, () => false);
  } catch {
    return Promise.resolve(false); // refused (a frame without the keyboard-map permission)
  }
}

function layoutLetter(token) {
  if (!layout || !/^Key[A-Z]$/.test(token)) return null;
  const c = layout.get(token);
  return typeof c === 'string' && c.length === 1 && c.trim() ? c.toUpperCase() : null;
}

export function formatKey(token, lang) {
  if (!token) return '—';
  const l = lang && KEYBIND_TEXT[lang] ? lang : getKeybindLang();
  const map = l === 'zh' ? KEY_NAMES_ZH : KEY_NAMES_EN;
  if (map[token]) return map[token];
  const letter = layoutLetter(token);
  if (letter) return letter;
  if (token.startsWith('Key')) return token.slice(3);
  if (token.startsWith('Digit')) return token.slice(5);
  if (token.startsWith('Numpad')) return 'Num ' + token.slice(6);
  return token;
}

export function shortKey(token) {
  if (!token) return '?';
  if (SHORT_NAMES[token]) return SHORT_NAMES[token];
  const letter = layoutLetter(token);
  if (letter) return letter;
  if (token.startsWith('Key')) return token.slice(3).toUpperCase();
  if (token.startsWith('Digit')) return token.slice(5);
  if (token.startsWith('Numpad')) return 'N' + token.slice(6);
  return String(token).toUpperCase();
}
