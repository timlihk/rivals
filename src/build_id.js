// The match-simulation revision appended to the build minute stamp (build.mjs define __BUILD__). It lets two
// local previews built within the same minute differ, and is the suffix of BUILD (src/lobby.js). Shared with
// build.mjs (node) so the served page and its /info endpoint can report the exact same build string the client
// compares its own BUILD against.
export const BUILD_REV = 'combat1-m5-r2';
