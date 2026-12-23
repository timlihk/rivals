// Pure desktop aim-toggle / keyboard-aim constants and Magic Mouse click-pattern detector.
// Zero per-frame allocations; safe when localStorage is unavailable or throws.

export const AIM_KEY = 'KeyF';
export const MAGIC_MOUSE_WINDOW_MS = 250;
export const MAGIC_MOUSE_COUNT = 3;
export const MAGIC_MOUSE_HINT = 'Using a Magic Mouse? Switch Aim to Toggle in Settings';
export const MAGIC_MOUSE_HINT_MS = 5000;
export const MAGIC_MOUSE_STORAGE_KEY = 'rivals.magicMouseHint';

export function isMomentaryAdsMode(mode) {
  return mode === 'detonate' || mode === 'recall' || mode === 'none';
}

export function createMagicMouseState() {
  return { leftDown: false, rightDown: false, bothSeen: false, rightUpAt: -1, count: 0, shown: false };
}

export function resetMagicMouseMatch(state) {
  if (!state) return;
  state.leftDown = false;
  state.rightDown = false;
  state.bothSeen = false;
  state.rightUpAt = -1;
  state.count = 0;
}

export function releaseMagicMouseButtons(state) {
  if (!state) return;
  state.leftDown = false;
  state.rightDown = false;
  state.rightUpAt = -1;
}

export function hasSeenMagicMouseHint(storage) {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try { return storage.getItem(MAGIC_MOUSE_STORAGE_KEY) === '1'; } catch (e) { return false; }
}

export function markMagicMouseHintSeen(storage) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try { storage.setItem(MAGIC_MOUSE_STORAGE_KEY, '1'); return true; } catch (e) { return false; }
}

// Detects 3 rapid (right-release -> left-press <= 250 ms) pairs in one match with no simultaneous
// left+right hold. Returns true at most once per browser when the hint should be shown.
export function recordMagicMouseButton(state, button, down, nowMs, momentary, storage) {
  if (!state) return false;
  if (button === 2) {
    if (down) {
      state.rightDown = true;
      state.rightUpAt = -1;
      if (state.leftDown) { state.bothSeen = true; state.count = 0; }
      return false;
    }
    const wasDown = state.rightDown;
    state.rightDown = false;
    if (wasDown && !state.bothSeen && !state.leftDown && !momentary) state.rightUpAt = nowMs;
    return false;
  }
  if (button === 0) {
    if (down) {
      state.leftDown = true;
      if (state.rightDown) {
        state.bothSeen = true;
        state.count = 0;
        state.rightUpAt = -1;
        return false;
      }
      if (!state.bothSeen && state.rightUpAt >= 0) {
        const gap = nowMs - state.rightUpAt;
        state.rightUpAt = -1;
        if (gap >= 0 && gap <= MAGIC_MOUSE_WINDOW_MS) {
          state.count++;
          if (state.count >= MAGIC_MOUSE_COUNT && !state.shown && !hasSeenMagicMouseHint(storage)) {
            state.shown = true;
            markMagicMouseHintSeen(storage);
            return true;
          }
        }
      }
      return false;
    }
    state.leftDown = false;
    return false;
  }
  return false;
}
