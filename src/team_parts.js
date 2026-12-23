// Team play mixed into Game (main.js): the Team Deathmatch mode (mode_tdm*.js, its end-screen stats included) and the team lobby
// (lobby_team.js, lobby_host.js, lobby_net.js). Mixed after the duel parts, so names they share override.
import { mixin } from './mixin.js';
import { TdmPart } from './mode_tdm.js';
import { TdmSpawnPart } from './mode_tdm_spawn.js';
import { TdmLifePart } from './mode_tdm_life.js';
import { TdmScorePart } from './mode_tdm_score.js';
import { TdmHudPart } from './mode_tdm_hud.js';
import { TdmEndPart } from './mode_tdm_end.js';
import { TdmDebugPart } from './mode_tdm_debug.js';
import { TdmStatsPart } from './mode_tdm_stats.js';
import { HoldPart } from './mode_hold.js';
import { CtfPart } from './mode_ctf.js';
import { CoopPart } from './mode_coop.js';
import { TeamLobbyPart } from './lobby_team.js';
import { TeamHostPart } from './lobby_host.js';
import { TeamNetPart } from './lobby_net.js';
import { MatchendPart } from './matchend_part.js';

const PARTS = [TdmPart, TdmSpawnPart, TdmLifePart, TdmScorePart, TdmHudPart, TdmEndPart, TdmDebugPart, TdmStatsPart, HoldPart, CtfPart, CoopPart, TeamLobbyPart, TeamHostPart, TeamNetPart, MatchendPart];

export function mixTeam(Game) { for (const P of PARTS) mixin(Game, P); }
