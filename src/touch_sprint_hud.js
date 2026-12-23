// Touch stick sprint boundary arc and slide-readiness HUD indicators (Tier P, presentation only).
// Pure indicator state evaluation + transition-only DOM class updates (zero per-frame allocations).
import { injectCss } from './hud_dom.js';
import { TOUCH } from './config_touch.js';
import { SLIDE } from './config_move.js';
import { t } from './menu_text.js';
import { canStart } from './slide_math.js';

const CSS = `
.stick-sprint { position: absolute; inset: -2px; border-radius: 50%; pointer-events: none;
  background: conic-gradient(from -21.6deg, rgba(255,255,255,0.72) 0deg 43.2deg, transparent 43.2deg);
  -webkit-mask-image: radial-gradient(circle, transparent 0 85%, #000 88% 100%);
  mask-image: radial-gradient(circle, transparent 0 85%, #000 88% 100%);
  transition: opacity 0.1s ease, filter 0.1s ease; }
.stick-sprint::after { content: ''; position: absolute; left: 50%; top: 5px; width: 42px; height: 2px;
  transform: translateX(-50%); border-radius: 2px; background: rgba(255,255,255,0.62); }
.stick.sprint-zone .stick-sprint {
  background: conic-gradient(from -21.6deg, rgba(255,204,102,0.92) 0deg 43.2deg, transparent 43.2deg); }
.stick.sprint-zone .stick-sprint::after { background: rgba(255,204,102,0.92); }
.stick.sprinting .stick-sprint {
  background: conic-gradient(from -21.6deg, rgba(98,214,255,1) 0deg 43.2deg, transparent 43.2deg);
  filter: drop-shadow(0 0 6px rgba(98,214,255,0.8)); }
.stick.sprinting .stick-sprint::after { background: var(--you, #62d6ff); }
.stick.sprinting .knob { box-shadow: 0 0 0 2px var(--you, #62d6ff), 0 0 10px rgba(98,214,255,0.6); }
.tb.crouch.slide-ready { border-color: var(--you, #62d6ff); box-shadow: 0 0 12px rgba(98,214,255,0.65); }
.tb.crouch.slide-ready::after { content: attr(data-slide); position: absolute; left: 0; right: 0; bottom: 5px;
  text-align: center; font-size: 8px; line-height: 1; letter-spacing: 0.08em; font-weight: 700;
  color: var(--you, #62d6ff); pointer-events: none; }
@media (prefers-reduced-motion: reduce) {
  .stick-sprint, .stick .knob, .tb.crouch { transition: none !important; filter: none !important; }
}
`;

export function createTouchMoveHudState() {
  return { sprintZone: false, sprinting: false, slideReady: false };
}

const _slideCtx = { sprinting: false, onGround: false, speed: 0, stamina: 0, exhausted: true };

export function mountStickSprintArc(stickEl, doc) {
  if (!stickEl || !doc?.createElement) return null;
  if (doc.head) injectCss('touch-sprint-hud-css', CSS, doc);
  const arc = doc.createElement('div');
  arc.className = 'stick-sprint';
  arc.setAttribute('aria-hidden', 'true');
  stickEl.appendChild(arc);
  return arc;
}

// Reads final input + player/slide state without mutating gameplay or allocating.
export function computeTouchMoveIndicators(input, player, out) {
  if (!input || !input.touch || !input.touchOn || input.flyMode || !player || !player.alive || player.frozen) {
    out.sprintZone = false;
    out.sprinting = false;
    out.slideReady = false;
    return out;
  }
  const b = player.body;
  const st = player.stamina;
  const s = player.slider?.s;
  const speed = b ? Math.hypot(b.vx, b.vz) : 0;
  const sprintZone = input.moveY > TOUCH.stick.sprint;
  const sprinting = !!player.sprinting && !!b?.onGround && speed > TOUCH.stick.sprintMinSpeed && !player.vaulter?.active;
  let slideReady = false;
  if (s && !player.sliding && !player.vaulter?.active) {
    _slideCtx.sprinting = !!player.sprinting;
    _slideCtx.onGround = !!b?.onGround;
    _slideCtx.speed = speed;
    _slideCtx.stamina = st ? st.value : 0;
    _slideCtx.exhausted = st ? !!st.exhausted : true;
    slideReady = canStart(SLIDE, s, _slideCtx);
  }
  out.sprintZone = sprintZone;
  out.sprinting = sprinting;
  out.slideReady = slideReady;
  return out;
}

export function applyTouchMoveHud(stickEl, crouchEl, prev, next) {
  if (stickEl) {
    if (prev.sprintZone !== next.sprintZone) stickEl.classList.toggle('sprint-zone', next.sprintZone);
    if (prev.sprinting !== next.sprinting) stickEl.classList.toggle('sprinting', next.sprinting);
  }
  if (crouchEl && prev.slideReady !== next.slideReady) {
    if (next.slideReady) crouchEl.dataset.slide = t('tb.slide'); // the word under CROUCH, in the current language
    crouchEl.classList.toggle('slide-ready', next.slideReady);
  }
  prev.sprintZone = next.sprintZone;
  prev.sprinting = next.sprinting;
  prev.slideReady = next.slideReady;
}

export function clearTouchMoveHud(stickEl, crouchEl, prev) {
  if (stickEl) {
    if (prev.sprintZone) stickEl.classList.toggle('sprint-zone', false);
    if (prev.sprinting) stickEl.classList.toggle('sprinting', false);
  }
  if (crouchEl && prev.slideReady) crouchEl.classList.toggle('slide-ready', false);
  prev.sprintZone = false;
  prev.sprinting = false;
  prev.slideReady = false;
}
