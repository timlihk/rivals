// The settings block, in four groups (Controls, Picture, Sound, Accessibility) with one group shown at a time.
// One block, moved between the Settings sheet (#settingsHome) and the pause card (#settingsPause). Every control
// carries data-k = the setting key (src/hud.js syncSettings and the input handler read it).
import { t, dt } from './menu_text.js';
import { langPicker } from './lang_ui.js';
import { resolveCameraMotion } from './camera_comfort.js';
import { buildAccessSettingsHtml } from './access_settings.js';
import { FOV_BOUNDS } from './config_access.js';

// every label carries data-t, so a language switch re-labels the block in place (src/i18n.js)
const lbl = (k, cls = '') => `<span${cls} ${dt(k)}>${t(k)}</span>`;
const aria = (k) => `data-t-aria="${k}" aria-label="${t(k)}"`;
const opt = ([v, k]) => `<option value="${v}" ${dt(k)}>${t(k)}</option>`;
const range = (k, min, max, step, cls = '') =>
  `${lbl(k, cls)}<input${cls} type="range" data-k="${k}" ${aria(k)} min="${min}" max="${max}" step="${step}"><output${cls}></output>`;
const check = (k, cls = '') => `<label class="chk${cls}"><input type="checkbox" data-k="${k}"> <span ${dt(k)}>${t(k)}</span></label>`;
const select = (k, opts, cls = '') => `${lbl(k, cls)}<select${cls} data-k="${k}" ${aria(k)}>${opts.map(opt).join('')}</select><output${cls}></output>`;
const TOUCH = ' class="touch-only"';
const DESKTOP = ' class="desktop-only"';
const AIM_MODE = [['hold', 'aimHold'], ['toggle', 'aimToggle']];
const CAMERA_MOTION = [['reduced', 'camReduced'], ['natural', 'camNatural'], ['full', 'camFull']];
const FULLSCREEN = [['auto', 'fsAuto'], ['off', 'fsOff']]; // src/fullscreen.js FULLSCREEN_MODES
const FS = ' class="fs-only"'; // hidden where the browser cannot go full screen (src/fullscreen_ui.js)
const DYNRES_OPTS = [['off', 'drOff'], ['on', 'drOn']]; // desktop dynamic resolution (src/config_dynres.js), off by default
const QUALITY = [['auto', 'qAuto'], ['low', 'qLow'], ['tablet', 'qTablet'], ['medium', 'qMedium'], ['high', 'qHigh'], ['ultra', 'qUltra']];

export const GROUPS = [
  ['controls', 'gControls', () => range('sens', 0.2, 3, 0.05) + range('adsSens', 0, 1, 0.05)
    + range('touchSens', 0.3, 3, 0.05, TOUCH)
    + select('aimMode', AIM_MODE, DESKTOP) + select('crouchMode', AIM_MODE, DESKTOP)
    + select('touchAim', AIM_MODE, TOUCH) + select('touchCrouch', AIM_MODE, TOUCH)
    + check('invertY')],
  ['picture', 'gPicture', () => select('quality', QUALITY)
    + range('fov', FOV_BOUNDS.min, FOV_BOUNDS.sliderMax, 1)
    + select('fullscreen', FULLSCREEN, FS)
    + select('dynRes', DYNRES_OPTS, DESKTOP)
    + check('keepQuality', ' desktop-only')
    + check('lensFx') + check('dof') + check('batterySaver') + check('showFps') // no TAA row: ?taa=off (src/settings_load.js)
    + `<p class="tip" id="homescreen" ${dt('homescreen')}>${t('homescreen')}</p>`],
  ['sound', 'gSound', () => range('vol', 0, 1, 0.05) + check('voice') + range('voiceVol', 0, 1, 0.05) + check('callouts') + check('captions')],
  ['access', 'gAccess', () => select('cameraMotion', CAMERA_MOTION)
    + '<p class="tip" id="camForced" hidden></p>' // why the list is locked (src/hud.js syncSettings)
    + buildAccessSettingsHtml()
    + check('autoLean') + check('autoVault') + check('leanButtons', ' touch-only') + check('minimap') + check('killcam')],
];

// returns { el, controls } (controls: the Controls group, where the touch-controls button goes)
export function buildSettingsBlock() {
  const el = document.createElement('div');
  el.className = 'st';
  const tabs = GROUPS.map(([id, label]) => `<button type="button" class="tab" role="tab" data-group="${id}" id="stTab-${id}" ${dt(label)}>${t(label)}</button>`).join('');
  const panels = GROUPS.map(([id, , body]) => `<div class="settings" role="tabpanel" data-group="${id}" aria-labelledby="stTab-${id}">${body()}</div>`).join('');
  el.innerHTML = `<div class="tabs" role="tablist">${tabs}</div>${panels}`;
  el.prepend(langPicker());
  const camSel = el.querySelector('select[data-k="cameraMotion"]');
  const syncCamSelect = () => {
    if (!camSel) return;
    if (camSel.selectedIndex < 0 || !CAMERA_MOTION.some(([v]) => v === camSel.value)) {
      const g = globalThis.__game;
      camSel.value = resolveCameraMotion(g && g.settings);
    }
  };
  const show = (group) => {
    for (const tab of el.querySelectorAll('.tab')) { const on = tab.dataset.group === group; tab.classList.toggle('on', on); tab.setAttribute('aria-selected', on ? 'true' : 'false'); }
    for (const p of el.querySelectorAll('.settings')) p.hidden = p.dataset.group !== group;
    if (group === 'access') syncCamSelect();
  };
  el.querySelector('.tabs').addEventListener('click', (e) => { const tab = e.target.closest('.tab'); if (tab) show(tab.dataset.group); });
  show(GROUPS[0][0]);
  syncCamSelect();
  if (typeof queueMicrotask === 'function') queueMicrotask(syncCamSelect);
  return { el, controls: el.querySelector('.settings[data-group=controls]'), show };
}
