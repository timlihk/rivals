// Accessibility & comfort settings defaults, storage validation, UI markup and live appliers.
// Centralises all new settings logic so shared files (settings_load, menu_settings, main, hud) stay small.
import {
  HUD_SCALE, CROSSHAIR, FOV_BOUNDS, PROFILE_IDS,
} from './config_access.js';
import { cleanColorPreset, applyColorPalette } from './access_colors.js';
import { cleanHudScale, hudScalePercent, applyHudScale } from './access_scale.js';
import { applyReducedMotionClass } from './access_motion.js';
import {
  cleanCrosshairShape, cleanCrosshairSize, cleanCrosshairColor, crosshairSizePercent, applyCrosshairStyle,
} from './access_crosshair.js';
import { setEasySee } from './soldier_aa.js';
import { cleanCameraMotion } from './camera_comfort.js';
import { t, dt } from './menu_text.js';

export const ACCESS_DEFAULTS = Object.freeze({
  colorPreset: 'standard',
  easySee: false,          // the soldiers' visibility aids (src/soldier_team_shader.js)
  hudScale: HUD_SCALE.def,
  largeText: false,
  reducedMotion: false,
  crosshairShape: 'cross',
  crosshairSize: CROSSHAIR.sizeDef,
  crosshairColor: 'white',
  crosshairOutline: false,
  crouchMode: 'hold',      // desktop C key (aimMode is the base desktop right-click setting)
  touchAim: 'toggle',      // touch AIM button: the base build always toggled
  touchCrouch: 'toggle',   // touch CROUCH button: the base build always toggled
  playProfile: 'standard',
  gentleAimAssist: false,
  hostNoAssist: false,
});

const HOLD_TOGGLE = new Set(['hold', 'toggle']);

export function cleanHoldToggle(value, fallback = 'hold') {
  return HOLD_TOGGLE.has(value) ? value : (HOLD_TOGGLE.has(fallback) ? fallback : 'hold');
}

export function cleanProfile(value, fallback = 'standard') {
  return PROFILE_IDS.includes(value) ? value : (PROFILE_IDS.includes(fallback) ? fallback : 'standard');
}

export function cleanFov(value, fallback = FOV_BOUNDS.def) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(FOV_BOUNDS.min, Math.min(FOV_BOUNDS.max, n)));
}

// Validate and clamp every accessibility setting + fov + hold/toggle modes (mutates copy from readSettings).
export function cleanAccessSettings(settings, defaults = {}) {
  settings.colorPreset = cleanColorPreset(settings.colorPreset, defaults.colorPreset ?? ACCESS_DEFAULTS.colorPreset);
  settings.hudScale = cleanHudScale(settings.hudScale, defaults.hudScale ?? ACCESS_DEFAULTS.hudScale);
  settings.easySee = settings.easySee === true;
  settings.largeText = settings.largeText === true;
  settings.reducedMotion = settings.reducedMotion === true;
  settings.crosshairShape = cleanCrosshairShape(settings.crosshairShape, defaults.crosshairShape ?? ACCESS_DEFAULTS.crosshairShape);
  settings.crosshairSize = cleanCrosshairSize(settings.crosshairSize, defaults.crosshairSize ?? ACCESS_DEFAULTS.crosshairSize);
  settings.crosshairColor = cleanCrosshairColor(settings.crosshairColor, defaults.crosshairColor ?? ACCESS_DEFAULTS.crosshairColor);
  settings.crosshairOutline = settings.crosshairOutline === true;
  settings.crouchMode = cleanHoldToggle(settings.crouchMode, defaults.crouchMode ?? ACCESS_DEFAULTS.crouchMode);
  settings.touchAim = cleanHoldToggle(settings.touchAim, ACCESS_DEFAULTS.touchAim);
  settings.touchCrouch = cleanHoldToggle(settings.touchCrouch, ACCESS_DEFAULTS.touchCrouch);
  settings.playProfile = cleanProfile(settings.playProfile, defaults.playProfile ?? ACCESS_DEFAULTS.playProfile);
  settings.gentleAimAssist = settings.gentleAimAssist === true;
  settings.hostNoAssist = settings.hostNoAssist === true;
  if (settings.fov !== undefined) settings.fov = cleanFov(settings.fov, defaults.fov ?? FOV_BOUNDS.def);
  if (settings.cameraMotion !== undefined) settings.cameraMotion = cleanCameraMotion(settings.cameraMotion);
  return settings;
}

const COLOR_OPTS = [['standard', 'cbStandard'], ['deutan', 'cbDeutan'], ['tritan', 'cbTritan'], ['contrast', 'cbContrast']];
const SHAPE_OPTS = [['cross', 'chCross'], ['dot', 'chDot'], ['circle', 'chCircle'], ['crossCircle', 'chCrossCircle']];
const CH_COLOR_OPTS = [
  ['white', 'chWhite'], ['green', 'chGreen'], ['cyan', 'chCyan'],
  ['yellow', 'chYellow'], ['magenta', 'chMagenta'], ['red', 'chRed'],
];
const PROFILE_OPTS = [['standard', 'profStandard'], ['beginner', 'profBeginner']];

// every label carries data-t, so a language switch re-labels the rows in place (src/i18n.js, as src/menu_settings.js)
const selectHtml = (k, opts) =>
  `<span ${dt(k)}>${t(k)}</span><select data-k="${k}" data-t-aria="${k}" aria-label="${t(k)}">` +
  opts.map(([v, lk]) => `<option value="${v}" ${dt(lk)}>${t(lk)}</option>`).join('') +
  '</select><output></output>';
const rangeHtml = (k, min, max, step) =>
  `<span ${dt(k)}>${t(k)}</span><input type="range" data-k="${k}" data-t-aria="${k}" aria-label="${t(k)}" min="${min}" max="${max}" step="${step}"><output></output>`;
const checkHtml = (k) => `<label class="chk"><input type="checkbox" data-k="${k}"> <span ${dt(k)}>${t(k)}</span></label>`;

// Extra rows appended to the Accessibility tab in src/menu_settings.js.
export function buildAccessSettingsHtml() {
  return (
    selectHtml('colorPreset', COLOR_OPTS) +
    checkHtml('easySee') +
    rangeHtml('hudScale', HUD_SCALE.min, HUD_SCALE.max, HUD_SCALE.step) +
    checkHtml('largeText') +
    checkHtml('reducedMotion') +
    selectHtml('crosshairShape', SHAPE_OPTS) +
    rangeHtml('crosshairSize', CROSSHAIR.sizeMin, CROSSHAIR.sizeMax, CROSSHAIR.sizeStep) +
    selectHtml('crosshairColor', CH_COLOR_OPTS) +
    checkHtml('crosshairOutline') +
    selectHtml('playProfile', PROFILE_OPTS) +
    checkHtml('gentleAimAssist') +
    checkHtml('hostNoAssist')
  );
}

// Format <output> label for range controls owned by accessibility; null if not handled here.
export function formatAccessOutput(key, value) {
  if (key === 'hudScale') return hudScalePercent(value);
  if (key === 'crosshairSize') return crosshairSizePercent(value);
  return null;
}

// Desktop keys and touch buttons have their own hold / toggle settings, so a saved desktop choice never changes
// how a tablet's buttons behave.
export function applyInputModes(input, settings) {
  if (!input || !settings) return;
  input.setAimToggle?.(cleanHoldToggle(settings.aimMode) === 'toggle');
  input.setCrouchToggle?.(cleanHoldToggle(settings.crouchMode) === 'toggle');
  input.setTouchAimHold?.(cleanHoldToggle(settings.touchAim, 'toggle') === 'hold');
  input.setTouchCrouchHold?.(cleanHoldToggle(settings.touchCrouch, 'toggle') === 'hold');
}

// Apply every accessibility setting live (boot, settings change, pause toggle).
export function applyAccessSettings(game, doc = typeof document !== 'undefined' ? document : null) {
  if (!game || !game.settings) return;
  const s = game.settings;
  applyColorPalette(s.colorPreset, game, doc);
  setEasySee(s.easySee);
  applyHudScale(s, doc);
  applyReducedMotionClass(s, doc);
  if (doc && typeof doc.getElementById === 'function') {
    const ch = doc.getElementById('crosshair');
    if (ch) applyCrosshairStyle(ch, s, game.hud?._gap ?? 4);
  }
  applyInputModes(game.input, s);
}

// Normalize and apply a single setting update from Game.setSetting(k, v).
export function normalizeAccessSetting(game, k, v) {
  const s = game.settings;
  if (k === 'colorPreset') return cleanColorPreset(v);
  if (k === 'hudScale') return cleanHudScale(v);
  if (k === 'easySee' || k === 'largeText' || k === 'reducedMotion' || k === 'crosshairOutline' || k === 'gentleAimAssist' || k === 'hostNoAssist') {
    const on = !!v;
    if (k === 'gentleAimAssist' && on && !game.touchMode && s.playProfile !== 'beginner') {
      s.playProfile = 'beginner';
    }
    return on;
  }
  if (k === 'crosshairShape') return cleanCrosshairShape(v);
  if (k === 'crosshairSize') return cleanCrosshairSize(v);
  if (k === 'crosshairColor') return cleanCrosshairColor(v);
  if (k === 'aimMode' || k === 'crouchMode') return cleanHoldToggle(v);
  if (k === 'touchAim' || k === 'touchCrouch') return cleanHoldToggle(v, 'toggle');
  if (k === 'fov') return cleanFov(v);
  if (k === 'playProfile') {
    const prof = cleanProfile(v);
    if (prof === 'beginner') s.gentleAimAssist = true;
    else if (!game.touchMode) s.gentleAimAssist = false;
    return prof;
  }
  return v;
}

export function onAccessSettingApplied(game, k) {
  const s = game.settings;
  if (k === 'colorPreset') applyColorPalette(s.colorPreset, game);
  else if (k === 'easySee') setEasySee(s.easySee);
  else if (k === 'hudScale' || k === 'largeText') applyHudScale(s);
  else if (k === 'reducedMotion') { applyReducedMotionClass(s); game.hud?.syncSettings?.(); } // locks or frees Camera movement
  else if (k === 'crosshairShape' || k === 'crosshairSize' || k === 'crosshairColor' || k === 'crosshairOutline') {
    const ch = typeof document !== 'undefined' ? document.getElementById('crosshair') : null;
    if (ch) applyCrosshairStyle(ch, s, game.hud?._gap ?? 4);
  } else if (k === 'aimMode' || k === 'crouchMode' || k === 'touchAim' || k === 'touchCrouch') {
    applyInputModes(game.input, s);
  } else if (k === 'playProfile' || k === 'gentleAimAssist') {
    game.hud?.syncSettings?.(); // normalizeAccessSetting may have changed the other one of the pair
  }
}
