// Keyboard and mouse listeners of src/input.js, routed through the player's key bindings. Each physical key
// or button is first turned into the default tokens it stands for (src/keybind_route.js); press() and
// release() below are the pre-rebinding handlers of src/input.js, applied to those tokens. With the shipped
// bindings every route is the identity, so the game sees exactly the events it saw before
// (test/keybind_defaults.test.mjs). The only new behaviour: the back / forward side buttons no longer
// navigate the page away while the mouse is captured, since they can now be bound.
import { AIM_KEY } from './aim_toggle.js';
import { routeToken } from './keybind_route.js';
import { mouseButtonOf } from './keybind_table.js';

const TEXT_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];
// keys whose browser default (scrolling, find, ...) is stopped while the mouse is captured
const QUIET_KEYS = ['Space', 'KeyQ', 'KeyE', 'KeyX', 'KeyG', 'KeyR', 'KeyC', AIM_KEY];
const quiet = (code) => QUIET_KEYS.includes(code) || code.startsWith('Arrow');

function pressKey(inp, code, e) {
  inp.keys.add(code);
  inp.pressed.add(code);
  if (code === AIM_KEY) inp._syncAim();
  // crouch toggle (src/access_settings.js): each press of the crouch key flips crouch; off by default
  if (code === 'KeyC' && inp.crouchToggle && !inp.touch && !inp.flyMode && inp.locked) inp.crouchOn = !inp.crouchOn;
  if (code === 'Tab' && inp._inMatch()) e.preventDefault();
  if (inp.locked && quiet(code)) e.preventDefault();
}

function releaseKey(inp, code) {
  inp.keys.delete(code);
  if (code === AIM_KEY) inp._syncAim();
}

function pressButton(inp, button, e, onCanvas) {
  if (button === 0 && (inp.locked || onCanvas)) inp.spectateNext = true;
  if (!inp.locked) return;
  if (button === 2) {
    if (inp.aimToggle && !inp.touch && !inp._isMomentaryAds()) inp._toggleAds();
    else { inp._mouseBtn2 = true; inp._syncAim(); inp.btnPressed[2] = true; }
  } else if (button < 3) {
    inp.btn[button] = true; inp.btnPressed[button] = true;
  }
  e.preventDefault();
}

function releaseButton(inp, button) {
  if (button === 2) { inp._mouseBtn2 = false; inp._syncAim(); }
  else if (button < 3) inp.btn[button] = false;
}

// a key pressed by a mouse button acts only while the mouse is captured, like every other mouse action
function press(inp, token, e, fromMouse, onCanvas) {
  const b = mouseButtonOf(token);
  if (b >= 0) pressButton(inp, b, e, onCanvas);
  else if (!fromMouse || inp.locked) pressKey(inp, token, e);
}

// release what this physical key pressed, unless another key still held presses the same token
function release(inp, phys) {
  const out = inp._held.get(phys) || routeToken(inp._routes, phys, inp.flyMode);
  inp._held.delete(phys);
  for (const token of out) {
    if ([...inp._held.values()].some((list) => list.includes(token))) continue;
    const b = mouseButtonOf(token);
    if (b >= 0) releaseButton(inp, b);
    else releaseKey(inp, token);
  }
}

function onKeyDown(inp, e) {
  const out = routeToken(inp._routes, e.code, inp.flyMode);
  const tag = e.target && e.target.tagName;
  if (TEXT_TAGS.includes(tag) && (e.code === AIM_KEY || out.includes(AIM_KEY))) return;
  if (e.repeat) {
    if (inp.locked || ((e.code === 'Tab' || out.includes('Tab')) && inp._inMatch())) e.preventDefault();
    return;
  }
  inp._held.set(e.code, out);
  for (const token of out) press(inp, token, e, false, false);
  if (e.code === 'Tab' && inp._inMatch()) e.preventDefault(); // Tab never moves the focus in a match, bound or not
  if (inp.locked && quiet(e.code)) e.preventDefault();
}

function onMouseDown(inp, canvas, e) {
  const phys = 'Mouse' + e.button;
  const out = routeToken(inp._routes, phys, inp.flyMode);
  if (inp.locked && (e.button === 0 || e.button === 2)) inp._noteMouseButton(e.button, true);
  if (inp.locked) inp._held.set(phys, out);
  for (const token of out) press(inp, token, e, true, e.target === canvas);
  if (inp.locked) e.preventDefault();
}

function onMouseUp(inp, e) {
  if (e.button === 0 || e.button === 2) inp._noteMouseButton(e.button, false);
  release(inp, 'Mouse' + e.button);
  if (inp.locked && e.button >= 3) e.preventDefault();
}

export function installKeyListeners(inp, canvas) {
  window.addEventListener('keydown', (e) => onKeyDown(inp, e));
  window.addEventListener('keyup', (e) => release(inp, e.code));
  document.addEventListener('mousedown', (e) => onMouseDown(inp, canvas, e));
  document.addEventListener('mouseup', (e) => onMouseUp(inp, e));
  document.addEventListener('auxclick', (e) => { if (inp.locked && e.button >= 3) e.preventDefault(); });
}
