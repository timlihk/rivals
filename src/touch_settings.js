import { MOBILE as M } from './config_touch.js';
import { readProfile, saveProfile } from './touch_profile.js';
import { touchRoom } from './touch_room.js';
import { t, tx } from './menu_text.js';

// text keys (src/text_touch.js); English is the fallback for anything missing
const presets = { standard: 'ts.standard', assisted: 'ts.assisted', pro: 'ts.pro' };
const descriptions = { standard: 'ts.standardDesc', assisted: 'ts.assistedDesc', pro: 'ts.proDesc' };
const words = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, t(v)]));
function element(tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
}
function dialog(title) {
  const d = element('dialog');
  d.className = 'touchPanel';
  d.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true });
  d.setAttribute('aria-label', title);
  d.append(element('h2', title));
  document.body.append(d);
  d.addEventListener('close', () => d.remove(), { once: true });
  d.showModal();
  return d;
}
function button(parent, text, fn) {
  const b = element('button', text);
  b.type = 'button';
  b.onclick = fn;
  parent.append(b);
  return b;
}
function editor(g, p) {
  const input = g.input,
    stage = dialog(t('ts.customise'));
  stage.classList.add('touchEditor');
  const bar = element('div');
  bar.className = 'touchTools';
  stage.append(bar);
  const label = element('label', t('ts.size') + ' '),
    size = element('input');
  size.type = 'range';
  size.min = M.scaleMin;
  size.max = M.scaleMax;
  size.step = 0.02;
  label.append(size);
  bar.append(label);
  let selected = 'fire',
    active = null;
  function select(id) {
    selected = id;
    size.value = p.layout[id]?.scale ?? 1;
    for (const b of stage.querySelectorAll('[data-control]')) b.classList.toggle('on', b.dataset.control === id);
    size.setAttribute('aria-label', t('ts.sizeOf', { name: input.tb[id]?.textContent || id }));
  }
  function change(x, y, scale) {
    const lay = input.layout,
      bounds = lay.bounds,
      base = lay.base[selected];
    const w = Math.max(44, base.w * scale),
      h = Math.max(44, base.h * scale);
    const nx = Math.max(0, Math.min(1, (x - w / 2 - bounds.x) / Math.max(1, bounds.w - w)));
    p.layout[selected] = {
      x: p.mirror ? 1 - nx : nx,
      y: Math.max(0, Math.min(1, (y - h / 2 - bounds.y) / Math.max(1, bounds.h - h))),
      scale,
    };
    input.layoutTouch();
    draw();
    saveProfile(p);
  }
  size.oninput = () => {
    const r = input.layout.rects[selected];
    change(r.x + r.w / 2, r.y + r.h / 2, +size.value);
  };
  button(bar, t('ts.reset'), () => {
    p.layout = {};
    saveProfile(p);
    input.layoutTouch();
    draw();
  });
  button(bar, t('ts.done'), () => stage.close());
  function draw() {
    for (const [id, r] of Object.entries(input.layout.rects)) {
      let b = stage.querySelector('[data-control="' + id + '"]');
      if (!b) {
        b = element('button', input.tb[id].textContent);
        b.dataset.control = id;
        b.className = 'tb ' + id;
        stage.append(b);
        b.onpointerdown = (e) => {
          if (active) return;
          select(id);
          const box = b.getBoundingClientRect();
          active = {
            id: e.pointerId,
            x: box.left + box.width / 2 - e.clientX,
            y: box.top + box.height / 2 - e.clientY,
          };
          b.setPointerCapture(e.pointerId);
        };
        b.onpointermove = (e) => {
          if (active?.id === e.pointerId) change(e.clientX + active.x, e.clientY + active.y, +size.value);
        };
        b.onlostpointercapture = () => {
          active = null;
        };
      }
      Object.assign(b.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    }
    select(selected);
  }
  draw();
  window.addEventListener('resize', draw);
  stage.addEventListener('close', () => window.removeEventListener('resize', draw));
}
export function mountTouchSettings(g, host) {
  let storage;
  try {
    storage = localStorage;
  } catch {
    /* unavailable */
  }
  const p = readProfile(storage),
    room = touchRoom(g, p);
  g.touchControls = { p, room };
  const save = (layout = true) => {
    saveProfile(p);
    if (layout) g.input?.layoutTouch();
    room.announce();
  };
  if (g.touchMode && !p.chosen && !g.params.has('room')) {
    const pick = element('section'), group = element('fieldset');
    pick.className = 'touchFirst';
    const heading = tx(element('h2'), 'ts.choose');
    heading.id = 'firstHeading';
    group.setAttribute('aria-labelledby', heading.id);
    pick.append(heading, group);
    for (const [id, name] of Object.entries(presets)) {
      const label = element('label'), radio = element('input'), copy = element('span');
      radio.type = 'radio';
      radio.name = 'touchPreset';
      radio.value = id;
      radio.checked = id === p.preset;
      radio.onchange = () => { p.preset = id; };
      copy.append(tx(element('b'), name), tx(element('small'), descriptions[id]));
      label.append(radio, copy);
      group.append(label);
    }
    const actions = element('div');
    actions.className = 'btns';
    const finish = (layout = true) => {
      p.chosen = true;
      save(layout);
      pick.remove();
      g.touchControls.onFirstMatch = null;
    };
    const play = button(actions, '', () => {
      finish();
      g.setSetting('mode', 'solo');
      g.startMatch();
    });
    tx(play, 'playBot');
    play.id = 'firstPlay';
    play.className = 'cta';
    const fs = tx(button(actions, '', () => {}), 'fsButton'); // wired and shown by src/fullscreen_ui.js
    fs.id = 'fsFirstBtn';
    fs.className = 'ghost fs-btn';
    fs.hidden = true;
    tx(button(actions, '', () => finish()), 'mainMenu').className = 'ghost';
    pick.append(actions);
    document.getElementById('menu').append(pick);
    // setTouchVisible lays out the controls immediately after this hook.
    g.touchControls.onFirstMatch = () => finish(false);
  }
  const titleKey = g.touchMode ? 'ts.touchControls' : 'ts.roomAssist';
  const launch = tx(button(host, '', () => {
    const d = dialog(t(titleKey));
    function row(nameKey, key, values) {
      const label = element('label', t(nameKey)),
        el = element(values ? 'select' : 'input');
      if (values)
        for (const [value, text] of Object.entries(values)) {
          const o = element('option', text);
          o.value = value;
          el.append(o);
        }
      else if (typeof p[key] === 'boolean') el.type = 'checkbox';
      else {
        el.type = 'range';
        el.min = 0.25;
        el.max = 3;
        el.step = 0.05;
      }
      el.value = p[key];
      el.checked = !!p[key];
      label.append(el);
      d.append(label);
      el.onchange = async () => {
        let v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
        if (key === 'gyro') status.textContent = '';
        if (key === 'gyro' && !(await g.input?.gyro?.enable(v))) {
          v = 'off';
          el.value = v;
          status.textContent = t('ts.motionOff');
        }
        p[key] = v;
        if (key === 'preset') p.chosen = true;
        save();
      };
    }
    if (g.touchMode) {
      row('ts.preset', 'preset', words(presets));
      row('ts.strength', 'strength', words({ off: 'ts.off', low: 'ts.low', medium: 'ts.medium' }));
      row('ts.auto', 'auto');
      row('ts.drag', 'drag');
      row('ts.extra', 'extra', words({ phone: 'ts.phones', on: 'ts.always', off: 'ts.off' }));
      row('ts.tap', 'tap');
      row('ts.mirror', 'mirror');
      row('ts.adsGain', 'adsGain');
      row('ts.fireGain', 'fireGain');
      row('ts.acceleration', 'acceleration');
      if (g.settings && typeof g.setSetting === 'function') {
        const settingRow = (nameKey, key) => {
          const label = element('label', t(nameKey)),
            el = element('input');
          el.type = 'checkbox';
          el.checked = !!g.settings[key];
          label.append(el);
          d.append(label);
          el.onchange = () => g.setSetting(key, el.checked);
        };
        settingRow('ts.autoLean', 'autoLean');
        settingRow('ts.autoVault', 'autoVault');
      }
      row('ts.gyro', 'gyro', words({ off: 'ts.off', ads: 'ts.whileAiming', always: 'ts.always' }));
      row('ts.gyroGain', 'gyroGain');
      button(d, t('ts.recentre'), () => g.input.gyro.center());
      button(d, t('ts.customise'), () => editor(g, p));
    }
    if (!g.net.room || g.net.host)
      row('ts.cap', 'cap', words({ pro: 'ts.capPro', standard: 'ts.capStandard', assisted: 'ts.capAll' }));
    const status = element('output');
    status.setAttribute('role', 'status');
    d.append(status);
    button(d, t('ts.done'), () => d.close());
  }), titleKey);
  launch.className = 'touchSettingsButton';
}
