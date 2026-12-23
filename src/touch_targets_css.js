// Touch devices only: every menu and HUD target at least 48 CSS px (9.2 mm on an iPad, 132 CSS px per inch)
// instead of the 44 px the desktop layout uses. Each rule is scoped to body.touch and names the 44 px rule it
// raises, so the desktop layout does not change. Injected with the context slot styles (src/context_slot_ui.js).
// The in-match round buttons take their size from TOUCH.minTarget (src/config_touch.js).

export const TOUCH_TARGETS_CSS = `
body.touch .settings :is(input[type=range], select),
body.touch .touchPanel label, body.touch .touchFirst label,
body.touch .touchPanel label :is(select, input[type=range]),
body.touch .touchPanel button:not(.tb), body.touch .touchSettingsButton,
body.touch :is(#menu button.ghost, #end button, #pause button),
body.touch #menu .pair-play, body.touch .wp-cred, body.touch .util,
body.touch #practiceBar button, body.touch #coachSkip,
body.touch :is(.rs-change, .rs-close, .rs-watch),
body.touch #creditsBtn, body.touch .cr-close, body.touch .lang-row .lang-opt,
body.touch :is(.lp .lp-credits summary, .lp .lp-credits a, .cr-card a),
body.touch #perfReport button,
body.touch .pair-dialog label, body.touch .pair-dialog input.tm-input,
body.touch #lobby .tm-join, body.touch #lobby .lb-me .tm-input { min-height: 48px; }
body.touch :is(.rs-change, .rs-close, .cr-close, .lp .lp-credits summary, .lp .lp-credits a, .cr-card a) { min-width: 48px; }
body.touch .tm-input { height: 48px; }
/* src/lobby_pair.js sizes its buttons inline (44 px), which only !important overrides */
body.touch :is(.pair-dialog button.ghost, button.pair-play) { min-height: 48px !important; min-width: 48px !important; }
`;
