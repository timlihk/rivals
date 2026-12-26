import { PRACTICE as P, YARD } from './config_practice.js';
import { recordPractice, progressCount, tryRespawn, startScoring } from './shared_practice.js';
import { t, tx, getLang } from './menu_text.js';
import { practiceHudHints } from './keybind_hints.js';
import { DRILL_IDS, drillProgress, nextDrill, drillsLeft } from './practice_yard.js';
import { yardChangeWeapon } from './practice_yard_play.js';
import { closeAllSheets } from './menu_sheet.js';
import { shortKey } from './keybind_text.js';
import { injectCss } from './hud_dom.js';

// Outside the HUD stacking context, above the transparent touch surface.
export function openPractice(g) {
  const div = document.createElement('div');
  div.id = 'practiceBar';
  const copy = document.createElement('div'), title = document.createElement('strong'), hint = document.createElement('span');
  copy.append(title,hint); div.appendChild(copy);
  const action = (id, label, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.id = id; b.textContent = label; // key hints from src/keybind_hints.js, rewritten in render()
    b.addEventListener('click', () => fn(g));
    div.appendChild(b);
    return b;
  };
  const h0 = practiceHudHints(g.keybinds || g.input?.bindings, 0, P, g.touchMode);
  const spawnBtn = action('practiceSpawn', h0.respawnLabel, tryRespawn);
  const start = g.isHost && action('practiceScore', h0.startLabel, startScoring);
  document.body.appendChild(div);
  const p = g.tdm.practice;
  p.bar = div;
  p.render = () => {
    const hidden = g.paused || !!g.tdm.dead || g.state !== 'live' || g.input.scoreHeld;
    if (div.hidden !== hidden) div.hidden = hidden;
    if (hidden) return;
    const count = progressCount(g);
    if (count !== p.count) { tx(title, 'pr.title', { n: count }); p.count = count; }
    const binds = g.keybinds || g.input?.bindings;
    if (p.shown !== p.done || p.bindsRef !== binds || p.lang !== getLang()) {
      const h = practiceHudHints(binds, p.done, P, g.touchMode);
      hint.textContent = h.task;
      spawnBtn.textContent = h.respawnLabel;
      if (start) start.textContent = h.startLabel;
      p.lang = getLang();
      p.shown = p.done;
      p.bindsRef = binds;
    }
    if (start && start.disabled !== (g.time < p.startAt)) start.disabled = g.time < p.startAt;
  };
  p.render();
}

export function practiceFrame(g) {
  const p = g.tdm.practice;
  recordPractice(g);
  p.render();
  if (!g.tdm.dead && !g.input.scoreHeld) {
    if (g.input.hit('KeyJ')) tryRespawn(g);
    else if (g.input.hit('KeyK')) startScoring(g);
  }
}

// ---- the solo practice yard ----
const PICK_KEY = 'KeyB'; // the weapon card's own key (src/respawn_keys.js)
const pickKey = (g) => (g.keybinds || g.input?.bindings || {}).respawnWeapon || PICK_KEY;

// the Mode sheet's entry: starts the yard at once on the chosen map
export function yardButton(g) {
  const row = document.createElement('div'), b = document.createElement('button'), title = document.createElement('b'), desc = document.createElement('small');
  row.className = 'row'; row.id = 'yardRow';
  b.type = 'button'; b.className = 'opt'; b.id = 'yardBtn';
  tx(title, 'yard.enter'); tx(desc, 'yard.enterDesc');
  b.append(title, desc);
  b.addEventListener('click', () => { g.audio.ui(); closeAllSheets(); g.startYard(); });
  row.append(b);
  return row;
}

// the drills kept so far: the career profile's, or this visit's when the career is switched off
const kept = (g, Y) => g.hud?.career?.career?.drills || Y.local;

// The bar takes shared practice's place and styles (#practiceBar): the drill to try, its count, Change weapon.
export function openYard(g) {
  const Y = g.tdm.yard, div = document.createElement('div');
  injectCss('yardCss', '#practiceBar.yard.done strong { color: #7dff9a; }');
  div.id = 'practiceBar'; div.className = 'yard';
  const copy = document.createElement('div'), title = document.createElement('strong'), hint = document.createElement('span');
  copy.append(title, hint);
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'yardWeapon';
  btn.addEventListener('click', () => yardChangeWeapon(g));
  div.append(copy, btn);
  document.body.appendChild(div);
  Object.assign(Y, { bar: div, local: {}, queue: [], doneId: '', doneLeft: 0, shown: '' });
  const offer = () => ({ drone: !!g.specials?.allowed?.() });
  Y.render = () => {
    const hidden = g.paused || !!g.tdm.dead || g.state !== 'live' || g.input.scoreHeld;
    if (div.hidden !== hidden) div.hidden = hidden;
    if (hidden) return;
    const done = kept(g, Y), o = offer(), all = DRILL_IDS.length - (o.drone ? 0 : 1), cur = Y.doneLeft > 0 ? Y.doneId : nextDrill(done, o);
    const p = cur ? drillProgress(cur, Y.run) : null;
    const sig = [cur, p && p.have, Y.doneLeft > 0, all - drillsLeft(done, o), getLang(), g.touchMode, pickKey(g)].join('|');
    if (sig === Y.shown) return;
    Y.shown = sig;
    div.classList.toggle('done', Y.doneLeft > 0);
    title.textContent = Y.doneLeft > 0 ? t('yard.done') : t('yard.title', { have: all - drillsLeft(done, o), all });
    hint.textContent = !cur ? t('yard.all') : Y.doneLeft > 0 ? t('yard.d.' + cur, { need: p.need }) + ' · ' + t('yard.saved')
      : t('yard.d.' + cur, { need: p.need }) + (p.need > 1 ? ' · ' + t('yard.count', p) : '');
    btn.textContent = g.touchMode ? t('yard.weapon') : t('yard.weaponKey', { key: shortKey(pickKey(g)) });
  };
  Y.render();
}

// A drill reached in this visit is kept at once (no stars), so leaving right after it loses nothing. The bar says so
// for YARD.doneS, one drill at a time when several were reached together, then names the next.
function settleDrills(g, Y) {
  const done = kept(g, Y), drone = !!g.specials?.allowed?.(), tracker = g.hud?.career;
  for (const id of DRILL_IDS) {
    if (done[id] || Y.local[id] || (id === 'drone' && !drone) || !drillProgress(id, Y.run).done) continue;
    if (tracker?.drill) tracker.drill(id);
    Y.local = { ...Y.local, [id]: 1 };
    Y.queue = [...Y.queue, id];
  }
  if (Y.doneLeft > 0 || !Y.queue.length) return;
  Y.doneId = Y.queue[0]; Y.queue = Y.queue.slice(1); Y.doneLeft = YARD.doneS;
  g.audio?._toUi?.(() => [784, 988, 1319].forEach((f0, i) => g.audio.tone({ f0, dur: 0.22, gain: 0.15, type: 'triangle', delay: i * 0.1 })));
}

export function yardHudFrame(g, dt) {
  const Y = g.tdm.yard;
  if (!Y || !Y.render) return;
  if (Y.doneLeft > 0) Y.doneLeft = Math.max(0, Y.doneLeft - dt);
  settleDrills(g, Y);
  Y.render();
  if (!g.tdm.dead && !g.paused && !g.input.scoreHeld && g.input.hit(pickKey(g))) yardChangeWeapon(g);
}
