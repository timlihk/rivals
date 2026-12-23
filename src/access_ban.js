// The host's aim-assist ban (lobby rule noAssist, duel start noAssist): true when the match forbids every aim
// assist, the gentle look slowdown (src/access_assist.js) and the touch assist (src/touch_assist.js) alike.
// Its own module so touch_assist.js and access_assist.js do not import each other.
export function hostForbidsAssist(game) {
  if (!game) return false;
  if (game.tdm?.rules?.noAssist === true) return true;
  if (game.mp?.noAssist === true) return true;
  return game.lobby?.rules?.noAssist === true && game.mode !== 'duel';
}
