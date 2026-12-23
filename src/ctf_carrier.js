// The flag carrier's limits on this page's own player. Bots get the same limits through
// ent.ctfCarrier in Specials.allowed(ent) (src/specials_play.js) and the speed through ent.ctfSlow
// (src/bot_special.js botMoveMul; the player's in src/weapons_special.js), both set by src/ctf_host.js.
//   carrierFrame(game)     a carrier holding (or switching to) a special is put back on a gun, once a frame, with
//                          one toast per try; a drone grounded by the flag (src/specials_play_drone.js) gets its own toast.
//                          A pilot cannot pick a flag up in the first place (ctf_host.js)
//   droneBarred(roster, d) a drone hit ('drone' rounds or dive, the drone grenade) from a flag carrier: refused by
//                          the victim's owner (src/net_game.js), since a carrier has no drone
import { t } from './ctf_text.js';
import { DRONE_BOMB_ID } from './config_dronebomb.js';

const TOAST_MS = 2500;

export function carrierFrame(game) {
  const p = game.player, a = game.arsenal, sp = game.specials;
  if (!p || !sp) return false;
  toldRecall(game, p, sp);
  if (!p.ctfCarrier || !a) { game._ctfToldSpecial = false; return false; }
  const special = (id) => !!id && sp.claims(id);
  if (!special(a.current) && !special(a.pending)) { game._ctfToldSpecial = false; return false; } // told again next try
  const gun = a.slots && !special(a.slots[0]) ? a.slots[0] : 'revolver';
  if (a.pending !== gun) a.select(gun);
  if (!game._ctfToldSpecial && game.hud) { game.hud.toast(t('ctfNoSpecial'), TOAST_MS); game._ctfToldSpecial = true; }
  return true;
}

function toldRecall(game, p, sp) {
  const s = sp.slots && typeof sp._id === 'function' ? sp.slots.get(sp._id(p)) : null;
  if (!s || !s.flagRecall) return;
  s.flagRecall = false;
  if (game.hud) game.hud.toast(t('ctfDroneHome'), TOAST_MS);
}

export function droneBarred(roster, d) {
  if (!d || (d.w !== 'drone' && d.w !== DRONE_BOMB_ID)) return false;
  const c = roster && roster.get(d.s);
  return !!(c && c.ent && c.ent.ctfCarrier);
}
