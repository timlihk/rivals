// Every plain text table of the game, registered with the one lookup (src/i18n.js). A table is pure data
// ({ en: {...}, zh: {...} }) with no imports; a new screen adds its table here.
// Names that live in game data (weapons, maps, weather ...) are in src/text_data.js, which registers itself.
import { registerText } from './i18n.js';
import { UI_TEXT } from './text_ui.js';
import { TOUCH_TEXT } from './text_touch.js';
import { LOBBY_TEXT } from './text_lobby.js';
import { MATCH_TEXT } from './text_match.js';
import { AREA_TEXT } from './text_area.js';
import { helpText } from './text_help.js';
import { CREDITS_TEXT } from './text_credits.js';
import { DRONE_BOMB_TEXT } from './dronebomb_text.js';
import { DRONE_SORTIE_TEXT } from './text_drone_sortie.js';
import { ACCESS_TEXT } from './access_text.js';
import { CTF_TEXT } from './text_ctf.js';
import { MATCHEND_I18N } from './text_matchend.js';
import { STREAK_TEXT } from './streaks_text.js';
import { VOICE_TEXT } from './text_voice.js';
import { KILLCAM_TEXT } from './text_killcam.js';
import { CONTEXT_TEXT } from './text_context.js';
import { COOP_TEXT } from './text_coop.js';
import { CAREER_TEXT } from './text_career.js';
import { PING_TEXT } from './text_ping.js';

export const TEXT_TABLES = Object.freeze({ UI_TEXT, TOUCH_TEXT, LOBBY_TEXT, MATCH_TEXT, AREA_TEXT, CREDITS_TEXT, DRONE_BOMB_TEXT, DRONE_SORTIE_TEXT, ACCESS_TEXT, CTF_TEXT, MATCHEND_I18N, STREAK_TEXT, VOICE_TEXT, KILLCAM_TEXT, CONTEXT_TEXT, COOP_TEXT, CAREER_TEXT, PING_TEXT });

export function registerAllText() {
  for (const table of Object.values(TEXT_TABLES)) registerText(table);
  registerText(helpText); // lazy: it reads the help and coach data (src/text_help.js)
}
