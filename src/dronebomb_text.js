// The drone grenade's HUD strings, in both languages, registered with the lookup by src/text_all.js (t()).
// Its help row is in src/help_data.js with the Chinese in src/text_help.js.
export const DRONE_BOMB_TEXT = {
  en: {
    droneBombAid: '▼ BOMB',             // the drop-aid marker on the drone feed
    droneBombKey: '{key} BOMB ×{n}',    // the drone feed's key hint, with the grenades left
    droneBombGone: 'NO BOMB',            // ... once it has been dropped
    droneBombButton: 'BOMB',             // the touch FRAG button while flying
  },
  zh: {
    droneBombAid: '▼ 炸弹',
    droneBombKey: '{key} 投弹 ×{n}',
    droneBombGone: '无炸弹',
    droneBombButton: '投弹',
  },
};
