// The player-facing controls help in one place: src/hud_help.js draws it and test/help_data.test.mjs checks
// it against the keys the code actually reads. Nothing else may hard-code a control list.
//
// Every row has a label, the keyboard + mouse binding, the iPad touch binding, and two test hooks:
//   codes        the KeyboardEvent.code values, the virtual action names of src/input.js ('swap', 'zoomIn',
//                'zoomOut') and the pointer tokens (Mouse1 …) that the row documents
//   touchActions the optional touch buttons of TOUCH.actions (src/config_touch.js) that the row documents
// The keyboard strings are what the code does, not what a document claims: src/player.js, src/weapons.js,
// src/aim_controls.js, src/specials_play.js and src/input.js were read row by row.

/** Tokens that are not KeyboardEvent.code values, so the "is it read anywhere?" half of the test skips them. */
export const NOT_KEY_CODES = Object.freeze({
  Mouse0: 'left mouse button (input.btn[0])',
  Mouse1: 'left mouse button (input.btn[0])',
  Mouse2: 'right mouse button (input.btn[2])',
  MouseWheel: 'the wheel (input.wheel)',
  MouseMiddle: 'middle mouse button (input.btnPressed[1])',
  ping: 'the touch PING button: src/ping_play.js reads it as a key edge',
  swap: 'the touch SWAP button: src/input.js adds the virtual action "swap"',
  zoomIn: 'the touch + button: src/aim_controls.js reads it as a key edge',
  zoomOut: 'the touch - button: src/aim_controls.js reads it as a key edge',
  Escape: 'the browser releases pointer lock on Esc, which pauses (src/main.js _onLock)',
});

export const HELP_SECTIONS = [
  {
    title: 'Movement',
    rows: [
      { label: 'Move', keys: 'W A S D  or  arrow keys', codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'], touch: 'Drag on the movement side of the screen to use the stick.', touchActions: [] },
      { label: 'Sprint', keys: 'Shift held (uses stamina)', codes: ['ShiftLeft'], touch: 'Push the stick all the way forward', touchActions: [] },
      { label: 'Jump', keys: 'Space', codes: ['Space'], touch: 'Tap JUMP', touchActions: [] },
      { label: 'Crouch', keys: 'C (Hold or Toggle in Settings)', codes: ['KeyC'], touch: 'Tap or hold CROUCH (Settings)', touchActions: [] },
      { label: 'Slide', keys: 'C while sprinting on the ground (uses stamina)', codes: ['KeyC'], touch: 'Tap CROUCH while the stick is pushed fully forward', touchActions: [] },
      { label: 'Lean out of cover (left / right)', keys: 'Q / E held', codes: ['KeyQ', 'KeyE'], touch: 'AIM at a corner to lean automatically. Switch on LEAN L / R in Settings for manual control.', touchActions: ['leanL', 'leanR'] },
      { label: 'Vault a wall, mantle a ledge', keys: 'Run at it and press Space; a running approach reaches higher', codes: ['Space'], touch: 'Tap JUMP at a wall or ledge. Sprinting into a low obstacle also vaults by default.', touchActions: [] },
    ],
  },
  {
    title: 'Shooting',
    rows: [
      { label: 'Fire', keys: 'Left mouse', codes: ['Mouse1'], touch: 'Hold FIRE and drag to aim. Slide a look drag onto FIRE to start shooting. The second FIRE frees your look thumb.', touchActions: [] },
      { label: 'Aim / look through the scope', keys: 'Right mouse (Hold or Toggle in Settings), or F held', codes: ['Mouse2', 'KeyF'], touch: 'Tap or hold AIM (Settings)', touchActions: [] },
      { label: 'Scope zoom, one step per press', keys: 'Wheel while aiming, or + / −, or ] / [', codes: ['MouseWheel', 'Equal', 'Minus', 'BracketRight', 'BracketLeft', 'zoomIn', 'zoomOut'], touch: '+ / − while aiming a sight with more than one step. There is no sight MODE button on touch (switched off).', touchActions: ['zoomIn', 'zoomOut', 'optic'] },
      { label: 'Hold breath to steady the scope', keys: 'Shift while aiming a magnified sight', codes: ['ShiftLeft', 'ShiftRight'], touch: 'HOLD while aiming a magnified sight. Touch already reduces scope sway by 40%.', touchActions: ['breath'] },
      { label: 'Reload', keys: 'R', codes: ['KeyR'], touch: 'Tap RELOAD', touchActions: [] },
      { label: 'Grenade', keys: 'Hold G, release to throw', codes: ['KeyG'], touch: 'Hold FRAG, slide up for range, lift to throw', touchActions: [] },
      { label: 'Pick a weapon', keys: '1 / 2 / 3, or the wheel to cycle', codes: ['Digit1', 'Digit2', 'Digit3', 'MouseWheel', 'swap'], touch: 'Tap SWAP to cycle the three slots', touchActions: [] },
      { label: 'Back to the last weapon', keys: 'X', codes: ['KeyX'], touch: 'No button on touch: SWAP cycles forward', touchActions: [] },
      { label: 'Detonate the remote charges', keys: 'Right-click after placing a charge', codes: ['Mouse2'], touch: 'AIM, which reads DETONATE while the charges are out', touchActions: [] },
    ],
  },
  {
    title: 'Specials (grapple, drone, shrink ray)',
    rows: [
      { label: 'Grapple gun: throw the hook', keys: 'Left mouse at a wall, a ledge or a person', codes: ['Mouse1'], touch: 'FIRE', touchActions: [] },
      { label: 'Grapple gun: let go', keys: 'Left mouse again, or Space', codes: ['Mouse1', 'Space'], touch: 'FIRE again, or JUMP', touchActions: [] },
      { label: 'Spy drone: launch, then shoot its gun', keys: 'Left mouse to launch, left mouse held to fire the drone gun (few rounds, no reload)', codes: ['Mouse1'], touch: 'FIRE to launch, then FIRE shoots the drone gun', touchActions: [] },
      { label: 'Spy drone: speed boost', keys: 'Shift while flying', codes: ['ShiftLeft'], touch: 'SWAP reads BOOST while it is out', touchActions: [] },
      { label: 'Spy drone: dive and blow up', keys: 'E while flying', codes: ['KeyE'], touch: 'RELOAD reads DIVE while it is out', touchActions: [] },
      { label: 'Spy drone: drop its grenade', keys: 'G while flying (one grenade each flight)', codes: ['KeyG'], touch: 'FRAG reads BOMB while it is out', touchActions: [] },
      { label: 'Spy drone: recall', keys: 'Right mouse', codes: ['Mouse2'], touch: 'AIM, which reads RECALL while it is out', touchActions: [] },
      { label: 'Spy drone: climb, descend', keys: 'Space / C held while flying', codes: ['Space', 'KeyC'], touch: 'JUMP reads UP, CROUCH reads DOWN', touchActions: [] },
      { label: 'Shrink ray: hold the beam on a target', keys: 'Left mouse held', codes: ['Mouse1'], touch: 'FIRE held', touchActions: [] },
    ],
  },
  {
    title: 'Kill-streak rewards (team matches)',
    rows: [
      { label: 'Use a reward (3 kills in a row: air strike or supply crate; 5: sentry)', keys: 'T opens it; Left mouse uses it; Right mouse puts it away', codes: ['KeyT', 'streak', 'Mouse1', 'Mouse2'], touch: 'REWARD (switched on only while a reward is ready), then FIRE; AIM puts it away', touchActions: ['streak'] },
      { label: 'Supply crate instead of the air strike', keys: 'T again while the air-strike rings are out', codes: ['KeyT', 'streak'], touch: 'REWARD again (switched on only while a reward is ready)', touchActions: ['streak'] },
      { label: 'Take supplies (ammo, grenades, health)', keys: 'Walk onto your team\'s crate', codes: ['KeyW'], touch: 'Walk onto it', touchActions: [] },
    ],
  },
  {
    title: 'Match',
    rows: [
      { label: 'Shared practice', keys: 'J to try a respawn. K starts scoring for the host', codes: ['KeyJ', 'KeyK'], touch: 'Tap Respawn. The host can tap Start scoring', touchActions: [] },
      { label: 'Mark a spot for your team (team battle and co-op; it shows for 6 seconds, never to the other team)', keys: 'Middle mouse or V, at most once a second', codes: ['MouseMiddle', 'KeyV', 'ping'], touch: 'Tap PING (switched on in team play and co-op)', touchActions: ['ping'] },
      { label: 'Scoreboard (team battle only)', keys: 'Tab held', codes: ['Tab'], touch: 'Tap SCORE to show, tap again to hide', touchActions: [] },
      { label: 'Skip the replay of how you were killed', keys: 'Space or left click', codes: ['Space', 'Mouse1'], touch: 'Tap anywhere on the replay', touchActions: [] },
      { label: 'Watch the next team mate (while dead)', keys: 'Left click', codes: ['Mouse1'], touch: 'Tap the view', touchActions: [] },
      { label: 'Change weapon (while dead)', keys: 'B: stops the respawn countdown and frees the mouse. Then click a weapon, or arrow keys / 1-9; B or Esc closes', codes: ['KeyB', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Mouse1', 'Escape'], touch: 'Tap CHANGE WEAPON, then a weapon', touchActions: [] },
      { label: 'Deploy after picking a weapon (while dead)', keys: 'Enter', codes: ['Enter'], touch: 'Tap DEPLOY', touchActions: [] },
      { label: 'Action on screen (skip, get in, drop ...) when one is offered', keys: 'L (the key shown in the hint); some need a hold', codes: ['KeyL'], touch: 'Tap the button that appears above JUMP; a ring fills on the ones you hold', touchActions: [] },
      { label: 'Pause, settings, quit', keys: 'Esc', codes: ['Escape'], touch: 'Tap the pause (II) button.', touchActions: [] },
    ],
  },
];

/** Read as information, not as controls; drawn under the table. */
export const HELP_NOTES = [
  ['Full screen', 'Press FULL SCREEN on the start screen or in the pause card. With Settings > Picture > Full screen on Auto the game also goes full screen when a match starts or resumes. Esc (or the tablet system gesture) leaves it and pauses; Resume goes back in. On Android, Add to Home screen opens the game full screen.'],
  ['Bullet drop', 'Shots fall over distance. Use the marks on a magnified sight to judge the drop.'],
  ['Penetration', 'Thin cover can reduce damage. Brick, concrete and steel plate stop rounds.'],
  ['Loadout groups', 'The loadout picker has one section per category: Rifles, Service weapons (M4A1, AK-12, QBZ-191, MP7, Barrett M82, Benelli M4, QBU-203), Heavy, Special and Specials (drone, grapple, shrink ray). The host can switch the Specials off for a match.'],
  ['Drone sorties', 'A drone flight lasts up to 5 minutes, with 200 rounds in bursts of three, one grenade, and four drones a match. Hide first, launch, mark enemies, strike once, and recall it before the battery ends. A dive with the grenade still aboard hits hardest. The buzz gives the drone away, and your body stands still while you fly. The host can choose the Classic drone instead.'],
  ['Team callouts', 'In team play your team-mates and bots call out what they see and do (Enemy ahead, Reloading, Grenade), in the page language. Settings > Sound sets the voice volume and turns callouts and captions on or off; with no local voice for the language the captions still show.'],
  ['Weapon in hand', 'The service weapons and the specials share the same touch buttons: FIRE, AIM, RELOAD, FRAG and SWAP never move, only some labels change (DETONATE, RECALL, UP, DOWN, and RELOAD reads DIVE, FRAG reads BOMB and SWAP reads BOOST while the drone is out).'],
];

/** Every token the rows document, in one set. */
export function helpCodes() {
  const out = new Set();
  for (const s of HELP_SECTIONS) for (const r of s.rows) for (const c of r.codes) out.add(c);
  return out;
}

/** Every optional touch action the rows document. */
export function helpTouchActions() {
  const out = new Set();
  for (const s of HELP_SECTIONS) for (const r of s.rows) for (const a of r.touchActions || []) out.add(a);
  return out;
}
