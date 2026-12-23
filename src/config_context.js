// Tuning of the context action slot (src/context_slot.js, src/context_slot_ui.js): one on-screen button above
// JUMP on touch, one key and a HUD hint on a keyboard, showing one labelled action at a time. Features claim it
//; every number a player can feel is here.

// The DEFAULT keyboard token of the slot: the registered rebindable action 'contextAction' (src/config_keybind.js).
// The game always reads this token; the input layer maps the player's bound key onto it.
export const CONTEXT_KEY = 'KeyL';

export const CONTEXT = {
  // The keyboard key of the slot. One key for every context action, the way touch has one button, so a new player
  // learns "L does the thing on screen" (V, the first idea, is the free key every rebinding test uses). A claim may name another key instead (claim.key) only when it is the
  // default token of a registered action of its feature; the hint then shows that action's bound key.
  key: CONTEXT_KEY,
  // ms after the shown action appears or changes during which a press is ignored: a thumb already on its way to
  // that spot (or a key already going down) must not fire an action the player has not seen yet
  armMs: 250,
  // hold-to-confirm: claim.hold = true uses holdMs; a number is clamped to [holdMin, holdMax]
  holdMs: 700, holdMin: 200, holdMax: 3000,
  firedMs: 220,           // ms the button / hint flashes after the action fired
  maxLabel: 40,           // characters of a label key or literal
  priorityMin: 0, priorityMax: 100,
  // Priorities of the features that are known to claim the slot. Higher wins; equal priority: the newest claim.
  // Kill replay first (you are dead, nothing else applies), then the vehicle (movement), the flag (hold to drop),
  // the drone grenade (only while flying) and the streak reward (can wait a second).
  priority: { replaySkip: 90, vehicle: 70, flagDrop: 60, droneGrenade: 50, streakReward: 40, test: 10 },
  // Touch buttons shown dimmed and inert while the drone flies, instead of vanishing (the parked body cannot
  // swap). FRAG is not here: in flight it is the drone grenade drop (BOMB, src/dronebomb_play.js).
  flyDisabled: ['swap'],
  // Half the side (px) of the box round the crosshair the slot keeps clear on a phone (test/touch_controls.test.mjs).
  centreClear: 28,
  // Touch only: the drone launches looking where the pilot looked (same yaw) but level, so a new player does not start
  // staring at the sky or the floor; the pitch is held inside +/- this (rad). The keyboard and mouse launch keeps
  // the pilot's pitch.
  touchLaunchPitch: 0.12,
};
