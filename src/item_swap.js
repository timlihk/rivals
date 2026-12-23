import { SWAP } from './config_handling.js';

// Advance the existing reversible viewmodel phase. Carry the unused time across the handoff.
export function advanceSwap(a, dt) {
  let equipped = false;
  if (a.switchDir > 0) {
    const down = SWAP[a.current][0], left = (1 - a.switchT) * down;
    if (dt < left) { a.switchT += dt / down; return false; }
    dt -= left;
    a.switchT = 1;
    if (a.pending) {
      a.last = a.current;
      a.current = a.pending;
      a.pending = null;
      equipped = true;
    }
    a.switchDir = -1;
  }
  if (a.switchDir < 0) {
    a.switchT = Math.max(0, a.switchT - dt / SWAP[a.current][1]);
    if (!a.switchT) a.switchDir = 0;
  }
  return equipped;
}
