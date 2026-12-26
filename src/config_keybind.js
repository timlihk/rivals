// Key rebinding: the action registry, contexts, defaults and limits. Every player-rebindable keyboard or
// mouse action lives here as data; src/keybind_table.js (validation, conflicts, storage),
// src/keybind_route.js (input routing), src/keybind_hints.js and src/keybind_ui.js all derive from it.
// How a feature adds an action: the design notes.

export const KEYBIND_CONFIG = Object.freeze({
  storageKey: 'rivals.keybinds.v1', // versioned localStorage key for persisted bindings
  schemaVersion: 1,                  // stored payload version; another version resets to defaults
  mouseButtons: 5,                   // supported MouseEvent.button indices (0..4: left, middle, right, back, forward)
  statusFlashMs: 2600,               // ms a freshly rebound / swapped / refused row stays highlighted in Settings
  releaseHoldMs: 1500,               // ms the release of a captured mouse press is held back (it cannot click or navigate)
});

// Tokens that can never be bound: Escape always frees the mouse and pauses (and cancels a capture), the
// system keys belong to the OS, F5 / F11 / F12 to the browser (reload, full screen, developer tools), and
// Caps Lock reports a press on one tap and the release on the next on a Mac, so it would stick. Ctrl (either
// side) is never bindable by design: Ctrl+W closes the browser tab and no page can stop it.
export const RESERVED_TOKENS = Object.freeze([
  'Escape', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'ContextMenu', 'F5', 'F11', 'F12', 'CapsLock',
  'ControlLeft', 'ControlRight',
]);

export const KEYBIND_GROUPS = Object.freeze([
  Object.freeze({ id: 'move', titleKey: 'grpMove' }),
  Object.freeze({ id: 'combat', titleKey: 'grpCombat' }),
  Object.freeze({ id: 'drone', titleKey: 'grpDrone' }),
  Object.freeze({ id: 'match', titleKey: 'grpMatch' }),
]);

const act = (id, group, def, contexts) => Object.freeze({ id, group, def, contexts: Object.freeze(contexts) });

// Action table:
//   id        stable key stored in localStorage, and the text key 'act_<id>' in src/keybind_text.js
//   group     Settings group id
//   def       the default token (KeyboardEvent.code or 'Mouse0'..'Mouse4'): also the token the game code reads,
//             because src/keybind_route.js turns the bound token back into this one
//   contexts  where the action is live: 'foot' (on foot), 'drone' (piloting the spy drone), 'dead' (respawn
//             screen). Two actions conflict only when they share a context.
export const KEYBIND_ACTIONS = Object.freeze([
  act('moveForward', 'move', 'KeyW', ['foot', 'drone']),
  act('moveBack', 'move', 'KeyS', ['foot', 'drone']),
  act('moveLeft', 'move', 'KeyA', ['foot', 'drone']),
  act('moveRight', 'move', 'KeyD', ['foot', 'drone']),
  act('sprint', 'move', 'ShiftLeft', ['foot']),         // also holds the breath while scoped (src/player.js)
  act('jump', 'move', 'Space', ['foot']),
  act('crouch', 'move', 'KeyC', ['foot']),
  act('leanLeft', 'move', 'KeyQ', ['foot']),
  act('leanRight', 'move', 'KeyE', ['foot']),

  act('fire', 'combat', 'Mouse0', ['foot', 'drone']),
  act('aim', 'combat', 'Mouse2', ['foot']),
  act('aimKey', 'combat', 'KeyF', ['foot']),
  act('reload', 'combat', 'KeyR', ['foot']),
  act('grenade', 'combat', 'KeyG', ['foot']),
  act('slot1', 'combat', 'Digit1', ['foot']),
  act('slot2', 'combat', 'Digit2', ['foot']),
  act('slot3', 'combat', 'Digit3', ['foot']),
  act('lastWeapon', 'combat', 'KeyX', ['foot']),
  act('zoomIn', 'combat', 'Equal', ['foot']),
  act('zoomOut', 'combat', 'Minus', ['foot']),
  act('streakUse', 'combat', 'KeyT', ['foot']),       // kill-streak reward: opens / switches it (src/streaks_local.js)

  act('droneClimb', 'drone', 'Space', ['drone']),
  act('droneDescend', 'drone', 'KeyC', ['drone']),
  act('droneDive', 'drone', 'KeyE', ['drone']),         // DRONE_DIVE_KEY in src/config_specials.js
  act('droneRecall', 'drone', 'Mouse2', ['drone']),
  act('droneBoost', 'drone', 'ShiftLeft', ['drone']),   // the sortie's speed dash: DRONE_BOOST_KEY in src/config_drone_sortie.js
  act('droneBomb', 'drone', 'KeyG', ['drone']),         // drops the drone's grenade: DRONE_BOMB_KEY in src/config_dronebomb.js

  act('scoreboard', 'match', 'Tab', ['foot', 'drone', 'dead']),
  act('respawnWeapon', 'match', 'KeyB', ['dead']),
  act('deploy', 'match', 'Enter', ['dead']),
  act('practiceRespawn', 'match', 'KeyJ', ['foot']),
  act('practiceStart', 'match', 'KeyK', ['foot']),
  act('contextAction', 'match', 'KeyL', ['foot', 'drone', 'dead']), // the on-screen action slot: CONTEXT_KEY in src/config_context.js
  act('ping', 'match', 'KeyV', ['foot']),              // the team ping: marks the aimed point for the team (PING.key in src/ping.js);
                                                       // the middle mouse button does the same until an action claims it (src/ping_play.js)
]);

export const ACTION_BY_ID = Object.freeze(Object.fromEntries(KEYBIND_ACTIONS.map((a) => [a.id, a])));

export const DEFAULT_BINDINGS = Object.freeze(Object.fromEntries(KEYBIND_ACTIONS.map((a) => [a.id, a.def])));

// Tokens the drone code reads while piloting: the drone actions' defaults plus Q, which also recalls it
// (src/specials_play_drone.js). An on-foot action whose default is one of these is not routed while flying.
export const DRONE_READS = Object.freeze([
  ...new Set([...KEYBIND_ACTIONS.filter((a) => a.contexts.includes('drone')).map((a) => a.def), 'KeyQ']),
]);
