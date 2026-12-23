// Pure keybind table logic: token validation, context-aware conflict detection,
// swap/refuse rebinding, single/full reset, and versioned localStorage load/save.
import {
  KEYBIND_CONFIG,
  RESERVED_TOKENS,
  KEYBIND_ACTIONS,
  ACTION_BY_ID,
  DEFAULT_BINDINGS,
} from './config_keybind.js';

const RESERVED_SET = new Set(RESERVED_TOKENS);
const SIMPLE_CODES = new Set([
  'Space', 'Enter', 'Tab', 'Escape', 'Backspace', 'Backquote',
  'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash',
  'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'IntlBackslash',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
  'CapsLock', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown',
  'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal', 'NumpadEnter',
]);
const CODE_RE = /^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9]|F(?:[1-9]|1[0-2]))$/;
const MOUSE_RE = /^Mouse([0-4])$/;
const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

export function isReservedToken(token) {
  return typeof token === 'string' && RESERVED_SET.has(token);
}

export function isValidToken(token) {
  if (typeof token !== 'string' || !token || RESERVED_SET.has(token)) return false;
  if (SIMPLE_CODES.has(token)) return true;
  if (CODE_RE.test(token)) return true;
  const m = MOUSE_RE.exec(token);
  return !!m && Number(m[1]) < KEYBIND_CONFIG.mouseButtons;
}

export function isMouseToken(token) {
  return typeof token === 'string' && MOUSE_RE.test(token);
}

export function mouseButtonOf(token) {
  const m = typeof token === 'string' ? MOUSE_RE.exec(token) : null;
  return m ? Number(m[1]) : -1;
}

export function actionsConflict(idA, idB) {
  if (idA === idB) return false;
  const a = ACTION_BY_ID[idA], b = ACTION_BY_ID[idB];
  if (!a || !b) return false;
  for (const ctx of a.contexts) if (b.contexts.includes(ctx)) return true;
  return false;
}

export function findConflicts(bindings, actionId, token, ignoreId = null) {
  const out = [];
  if (!own(ACTION_BY_ID, actionId) || !token) return out;
  for (const a of KEYBIND_ACTIONS) {
    if (a.id === actionId || a.id === ignoreId) continue;
    if (bindings[a.id] === token && actionsConflict(actionId, a.id)) out.push(a.id);
  }
  return out;
}

export function rebindAction(bindings, actionId, token) {
  if (!own(ACTION_BY_ID, actionId)) {
    return { ok: false, bindings, swapped: null, conflicts: [], reason: 'unknown-action' };
  }
  if (isReservedToken(token)) {
    return { ok: false, bindings, swapped: null, conflicts: [], reason: 'reserved' };
  }
  if (!isValidToken(token)) {
    return { ok: false, bindings, swapped: null, conflicts: [], reason: 'invalid' };
  }
  const prev = bindings[actionId];
  if (prev === token) {
    return { ok: true, bindings, swapped: null, conflicts: [], reason: 'unchanged' };
  }
  const conflicts = findConflicts(bindings, actionId, token);
  if (conflicts.length === 0) {
    const next = Object.freeze({ ...bindings, [actionId]: token });
    return { ok: true, bindings: next, swapped: null, conflicts: [], reason: 'bound' };
  }
  if (conflicts.length === 1) {
    const otherId = conflicts[0];
    // Verify moving otherId onto prev does not introduce a secondary conflict.
    const secondary = findConflicts(bindings, otherId, prev, actionId);
    if (secondary.length === 0) {
      const next = Object.freeze({ ...bindings, [actionId]: token, [otherId]: prev });
      return {
        ok: true,
        bindings: next,
        swapped: { id: otherId, from: token, to: prev },
        conflicts,
        reason: 'swapped',
      };
    }
  }
  return { ok: false, bindings, swapped: null, conflicts, reason: 'conflict' };
}

export function resetAction(bindings, actionId) {
  if (!own(ACTION_BY_ID, actionId)) {
    return { ok: false, bindings, swapped: null, conflicts: [], reason: 'unknown-action' };
  }
  const def = DEFAULT_BINDINGS[actionId];
  const res = rebindAction(bindings, actionId, def);
  if (res.ok) return res;
  // If multiple custom bindings currently block restoring this action's default,
  // reset those blocking actions to their defaults as well so single-action reset always succeeds cleanly.
  const next = { ...bindings, [actionId]: def };
  for (const cid of res.conflicts) next[cid] = DEFAULT_BINDINGS[cid];
  const safe = validateBindingsObject(next);
  return { ok: true, bindings: safe, swapped: null, conflicts: res.conflicts, reason: 'reset' };
}

export function resetAllBindings() {
  return Object.freeze({ ...DEFAULT_BINDINGS });
}

export function isModified(bindings, actionId) {
  if (actionId !== undefined) return own(DEFAULT_BINDINGS, actionId) && bindings?.[actionId] !== DEFAULT_BINDINGS[actionId];
  for (const a of KEYBIND_ACTIONS) if (bindings?.[a.id] !== a.def) return true;
  return false;
}

function validateBindingsObject(candidate) {
  const out = { ...DEFAULT_BINDINGS };
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return Object.freeze(out);
  const custom = [];
  for (const a of KEYBIND_ACTIONS) {
    if (!own(candidate, a.id)) continue;
    const tok = candidate[a.id];
    if (isValidToken(tok)) custom.push([a.id, tok]);
  }
  // Apply custom entries onto a clean conflict-free map; reject/fallback any conflicting entry.
  const applied = { ...DEFAULT_BINDINGS };
  for (const [id, tok] of custom) applied[id] = tok;
  let dirty = true;
  for (let pass = 0; pass < 4 && dirty; pass++) {
    dirty = false;
    for (const a of KEYBIND_ACTIONS) {
      const conflicts = findConflicts(applied, a.id, applied[a.id]);
      if (conflicts.length === 0) continue;
      dirty = true;
      // Reset any later conflicting action back to its default; if that still collides, fall back fully.
      for (const cid of conflicts) {
        if (applied[cid] !== DEFAULT_BINDINGS[cid]) applied[cid] = DEFAULT_BINDINGS[cid];
        else applied[a.id] = DEFAULT_BINDINGS[a.id];
      }
    }
  }
  // Final safety check: if any conflict survives, fall back to shipped defaults.
  for (const a of KEYBIND_ACTIONS) {
    if (findConflicts(applied, a.id, applied[a.id]).length > 0) return Object.freeze({ ...DEFAULT_BINDINGS });
  }
  return Object.freeze(applied);
}

export function validateBindings(raw) {
  if (!raw || typeof raw !== 'string') return Object.freeze({ ...DEFAULT_BINDINGS });
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return Object.freeze({ ...DEFAULT_BINDINGS }); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return Object.freeze({ ...DEFAULT_BINDINGS });
  if (parsed.v !== KEYBIND_CONFIG.schemaVersion) return Object.freeze({ ...DEFAULT_BINDINGS });
  if (!parsed.binds || typeof parsed.binds !== 'object' || Array.isArray(parsed.binds)) {
    return Object.freeze({ ...DEFAULT_BINDINGS });
  }
  return validateBindingsObject(parsed.binds);
}

export function loadKeybinds(storage) {
  if (!storage || typeof storage.getItem !== 'function') return Object.freeze({ ...DEFAULT_BINDINGS });
  try {
    return validateBindings(storage.getItem(KEYBIND_CONFIG.storageKey));
  } catch {
    return Object.freeze({ ...DEFAULT_BINDINGS });
  }
}

export function saveKeybinds(storage, bindings) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    const clean = validateBindingsObject(bindings);
    const payload = JSON.stringify({ v: KEYBIND_CONFIG.schemaVersion, binds: clean });
    storage.setItem(KEYBIND_CONFIG.storageKey, payload);
    return true;
  } catch {
    return false;
  }
}
