// Keyboard path of the team-mode respawn screen on desktop. The mouse is free while the
// card is up (the life code owns the pointer: src/mode_tdm_life.js _tdmFreeMouse), so every key here has a button or a tile beside it:
//   B             open the picker and hold auto-respawn at once (src/respawn_hold.js); pressed again it closes
//   arrows        move the selection (the selected tile is the next weapon); 1-9 / 0 pick the nth tile
//   Enter         Deploy (once the respawn is held)
//   Escape        close the picker; with it shut, open the pause menu
// Closing the picker means "done": a held respawn deploys (at once, or when the countdown ends), so nobody is
// left waiting for the 20 s cap behind a closed picker.
// B is free: src/input.js and src/help_data.js bind W A S D, arrows, Shift, Space, C, Q, E, F (aim), R, G, X,
// 1-3, + - [ ], Tab (scores), Enter and Esc. Touch never comes here (it taps the buttons).
// Pure: respawnKeyAction decides, handleRespawnKey applies through the view's callbacks (src/hud_respawn.js).
export const RESPAWN_PICK_KEY = 'KeyB';

const ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const DIGIT = /^(?:Digit|Numpad)([0-9])$/;
const DIGITS = 10; // 1-9 then 0 = the tenth tile

// s: { visible, touch, open, held, locked, quiet, plain } (quiet: the game freed the mouse, see Input.unlock;
// plain: a card with no respawn to hold, a duel's next round or a fallen co-op player: Enter shuts the picker)
// bindings: the player's keys (src/keybind_table.js) for the pick and deploy actions; with the picker open the
// arrows and digits always navigate, even when one of those actions was bound to such a key
export function respawnKeyAction(code, s, bindings) {
  if (!s || !s.visible || s.touch) return null;
  const nav = s.open ? navAction(code) : null;
  if (nav) return nav;
  if (code === (bindings?.respawnWeapon || RESPAWN_PICK_KEY)) return { type: s.open ? 'close' : 'open' };
  if (code === 'Escape') {
    if (s.open) return { type: 'close' };
    return s.quiet && !s.locked ? { type: 'pause' } : null;
  }
  if (code === (bindings?.deploy || 'Enter')) return s.held ? { type: 'deploy' } : s.open && s.plain ? { type: 'close' } : null;
  return null;
}

function navAction(code) {
  if (ARROWS[code]) return { type: 'move', dir: ARROWS[code] };
  const m = DIGIT.exec(code);
  return m ? { type: 'pick', index: (Number(m[1]) + DIGITS - 1) % DIGITS } : null;
}

// ctx: { interact, open, close, deploy, move(dir), pick(index), pause }; true when handled
export function handleRespawnKey(code, s, ctx, bindings) {
  const a = respawnKeyAction(code, s, bindings);
  if (!a) return false;
  if (a.type === 'open') { ctx.interact(); ctx.open(); }
  else if (a.type === 'close') { ctx.close(); if (s.held) ctx.deploy(); }
  else if (a.type === 'deploy') ctx.deploy();
  else if (a.type === 'move') ctx.move(a.dir);
  else if (a.type === 'pick') ctx.pick(a.index);
  else if (a.type === 'pause') ctx.pause();
  return true;
}

// rects: [{ x, y, w, h }] of the tiles in list order; the index the arrow leads to (stays put at an edge)
export function stepTile(rects, i, dir) {
  const n = rects.length;
  if (!n) return -1;
  if (i < 0 || i >= n) return 0;
  if (dir === 'left') return Math.max(0, i - 1);
  if (dir === 'right') return Math.min(n - 1, i + 1);
  const cur = rects[i], cy = cur.y + cur.h / 2, cx = cur.x + cur.w / 2;
  const down = dir === 'down';
  let best = i, bestRow = Infinity, bestDx = Infinity;
  rects.forEach((r, j) => {
    const ry = r.y + r.h / 2, dy = down ? ry - cy : cy - ry;
    if (dy <= cur.h / 2) return; // same row (or the wrong way)
    const dx = Math.abs(r.x + r.w / 2 - cx);
    if (dy < bestRow - 1 || (Math.abs(dy - bestRow) <= 1 && dx < bestDx)) { best = j; bestRow = dy; bestDx = dx; }
  });
  return best;
}
