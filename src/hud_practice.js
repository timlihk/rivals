import { PRACTICE as P } from './config_practice.js';
import { recordPractice, progressCount, tryRespawn, startScoring } from './shared_practice.js';
import { tx, getLang } from './menu_text.js';
import { practiceHudHints } from './keybind_hints.js';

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
