// The last steps of every match start (solo and online duel, team host / offline / guest), behind the loading
// overlay. main.js draws nothing while game.deploying, so before this the first frames of the arena came after the
// overlay had gone: on a cold page they took a few hundred ms each (static batches, shadow maps, full-size render
// targets, programs prepareMatch's 1x1 warm-up never met) and froze the start right after "Fight".
//   presentBehindVeil(game)  draws the match's view (render) and lets the browser present it, under the opaque
//                            overlay, until a frame fits the frame budget (PREP_CAPS.presentFrames / presentMs)
//   finishLoading(game)      the bar to 100 % and painted; the caller hides the overlay (hud.loadingDone) next
// Nothing of the match is announced here: team play counts down from its first frame after the overlay
// (team_countdown.js), the duel plays its round intro then (mode_duel.js _releaseRoundIntro).
import { PREP_CAPS, runWithCap } from './loading_gate.js';
import { RENDER } from './config_render.js';
import { presentShare } from './load_progress.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const hidden = () => typeof document !== 'undefined' && !!document.hidden;

// one requestAnimationFrame turn, capped: a hidden tab delivers none
function paint(game) {
  return runWithCap(game._paintFrame(), PREP_CAPS.paintMs);
}

// frames drawn (0 when nothing could be drawn: tools' manual pages, a hidden tab, a lost context)
export async function presentBehindVeil(game, label = 'Starting match') {
  if (!game || game.manual || game.contextLost || typeof game.render !== 'function' || typeof game._paintFrame !== 'function' || hidden()) return 0;
  const stopAt = now() + PREP_CAPS.presentMs, n = PREP_CAPS.presentFrames;
  const from = game.hud?._loadFloor || 0;
  let drawn = 0;
  while (drawn < n) {
    const t = now();
    game.render(0);
    const ms = now() - t;
    drawn++;
    game.hud?.loading?.(presentShare(drawn, n, from), label);
    await paint(game);
    if (ms <= RENDER.scale.budgetMs || now() >= stopAt || hidden()) break;
  }
  return drawn;
}

// the bar at 100 %, on screen for one frame before the caller hides the overlay
export async function finishLoading(game, label = 'Starting match') {
  game.hud?.loading?.(1, label);
  if (typeof game._paintFrame === 'function' && !hidden()) await paint(game);
}
