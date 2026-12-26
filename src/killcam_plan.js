// The kill replay's decisions (pure: no THREE, no DOM; tests in test/killcam_plan.test.mjs).
//   killcamOn(settings, rules, mode)  does a replay play at all: the player's setting, the host's rule, the mode
//   killcamRule(r) / cleanKillcam(r)  the host's switch on the wire and in the lobby rules: { kc: false } when off,
//                                     nothing when on (old clients and old hosts keep working)
//   withKillcam(rules, on)            the lobby setter's new rules (null: no change)
//   planReplay(o)                     null (no replay) or { lead, tail, slowLast, slowRate, wall } fitted in the wait
//   clipLead(plan, have)              the plan cut to the recorded history (null: too little)
//   duelReplayOn(settings)            the duel: the KILLCAM.duel flag and the player's own setting
//   planDuelReplay(o)                 the duel's plan, with extra: the s the round end grows by (0 .. duelExtraMax)
//   clipDuel(plan, have, roundEnd)    that plan cut to the recorded history, its extra with it
//   cleanDuelExtra(x)                 a round end's growth as given or received: 0 unless inside the bound and the flag on
//   duelGrant(kc, roundEnd)           the host's growth for a guest that asked (kc) to show its replay
//   replayClock(plan, elapsed)        wall seconds since the start -> replay seconds relative to the fatal hit
//   lookAngles(dx, dy, dz, out)       the camera yaw / pitch looking along a direction (src/player.js convention)
//   aimMix(base, target, w, out)      angles blended the short way round
//   lockWeight(tRel, cfg)             0 .. 1: how far the view has turned onto the victim at tRel
//   shotWeight(tRel, shotRel, cfg)    0 .. 1: how much a shot at shotRel steers the view at tRel
//   replayFov(fov, dist, cfg)         the opening field of view: zoomed in for a far kill
//   framedFov(fov, dist, cfg)         the close-up's field of view at the hit: the victim fills frameShare
//   zoomWeight(tRel, cfg) / zoomFov   0 .. 1 from the opening to the close-up, and the fov in between
//   cutWeight(tRel, cfg)              0 or 1: the close-up as a cut at the zoom's midpoint (reduced motion, a moved camera)
//   weaponName(id)                    the caption's weapon name (a frag's kills carry the id 'grenade')
import { KILLCAM } from './config_killcam.js';
import { WEAPONS, GRENADE, RULES } from './config.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const TAU = Math.PI * 2;

export function killcamOn(settings, rules, mode, cfg = KILLCAM) {
  if (!settings || settings.killcam === false) return false;
  if (rules && rules.kc === false) return false;
  return cfg.modes.includes(mode);
}

export const killcamRule = (r) => (r && (r.kc === false || r.kc === 0) ? { kc: false } : {});

// a lobby / wire rules object: kc must be a boolean or 0 / 1 when present; null when malformed
export function cleanKillcam(r) {
  if (!r || typeof r !== 'object' || !Object.prototype.hasOwnProperty.call(r, 'kc')) return {};
  const v = r.kc;
  if (v !== true && v !== false && v !== 0 && v !== 1) return null;
  return killcamRule(r);
}

// the lobby setter (src/lobby_state.js): the rules with the replay switched on (no field) or off (kc: false);
// null when nothing changes or the value is not a boolean
export function withKillcam(rules, on) {
  if (typeof on !== 'boolean' || !rules) return null;
  if ((rules.kc !== false) === on) return null;
  const { kc, ...rest } = rules;
  return on ? rest : { ...rest, kc: false };
}

// o: { wait (s until the earliest respawn), kind (deathKind), killer (id), victim (id), mode, on (killcamOn) }
export function planReplay(o, cfg = KILLCAM) {
  if (!o || !o.on || !cfg.modes.includes(o.mode)) return null;
  if (cfg.noReplayKinds.includes(o.kind)) return null;
  if (!Number.isInteger(o.killer) || o.killer <= 0 || o.killer === o.victim) return null;
  if (!finite(o.wait)) return null;
  const budget = o.wait - cfg.margin;
  let slowLast = cfg.slowLast;
  const extra = (s) => s * (1 / cfg.slowRate - 1); // wall time the slow part adds
  let lead = Math.min(cfg.lead, budget - cfg.tail - extra(slowLast));
  if (lead < cfg.minLead) { slowLast = 0; lead = Math.min(cfg.lead, budget - cfg.tail); }
  if (lead < cfg.minLead) return null;
  slowLast = Math.min(slowLast, lead);
  return { lead, tail: cfg.tail, slowLast, slowRate: cfg.slowRate, wall: lead + cfg.tail + extra(slowLast) };
}

// the plan cut to the history there is (have: s recorded before the fatal hit); null when too short
export function clipLead(p, have, cfg = KILLCAM) {
  if (!p || !finite(have)) return null;
  if (have >= p.lead) return p;
  if (have < cfg.minLead) return null;
  const slowLast = Math.min(p.slowLast, have), extra = slowLast * (1 / p.slowRate - 1);
  return { ...p, lead: have, slowLast, wall: have + p.tail + extra };
}

// ---- the duel: a short replay inside the round end, which grows by `extra` s at most duelExtraMax
export const duelReplayOn = (settings, cfg = KILLCAM) => cfg.duel === true && !!settings && settings.killcam !== false;

const duelExtraOf = (wall, roundEnd, cfg) => clamp(wall + cfg.margin - roundEnd, 0, cfg.duelExtraMax);

// o: { on (duelReplayOn), kind (deathKind), killer (id), victim (id), roundEnd (RULES.roundEnd) }
export function planDuelReplay(o, cfg = KILLCAM) {
  if (!o || cfg.duel !== true || !finite(o.roundEnd)) return null;
  const p = planReplay({ ...o, mode: 'duel', wait: o.roundEnd + cfg.duelExtraMax }, { ...cfg, lead: cfg.duelLead, modes: ['duel'] });
  return p && { ...p, extra: duelExtraOf(p.wall, o.roundEnd, cfg) };
}

export function clipDuel(p, have, roundEnd, cfg = KILLCAM) {
  const c = clipLead(p, have, cfg);
  return !c || c === p ? c : { ...c, extra: duelExtraOf(c.wall, roundEnd, cfg) };
}

export function cleanDuelExtra(x, cfg = KILLCAM) {
  return cfg.duel === true && finite(x) && x > 0 && x <= cfg.duelExtraMax ? x : 0;
}

// the guest's replay is its own page's; the host only grants the time a full one needs
export function duelGrant(kc, roundEnd = RULES.roundEnd, cfg = KILLCAM) {
  if (kc !== 1 && kc !== true) return 0;
  const p = planDuelReplay({ on: true, kind: 'shot', killer: 2, victim: 1, roundEnd }, cfg);
  return p ? cleanDuelExtra(p.extra, cfg) : 0;
}

// replay time (s, 0 = the fatal hit, negative before it) after `elapsed` wall seconds
export function replayClock(p, elapsed) {
  const e = Math.max(0, elapsed), fast = p.lead - p.slowLast, slowWall = p.slowLast / p.slowRate;
  if (e <= fast) return -p.lead + e;
  if (e <= fast + slowWall) return -p.slowLast + (e - fast) * p.slowRate;
  return Math.min(p.tail, e - fast - slowWall);
}

// forward of yaw / pitch is (-sin yaw cos pitch, sin pitch, -cos yaw cos pitch), as the player's camera
export function lookAngles(dx, dy, dz, out) {
  const h = Math.hypot(dx, dz);
  if (!(h > 1e-6 || Math.abs(dy) > 1e-6)) return false;
  out.yaw = Math.atan2(-dx, -dz);
  out.pitch = Math.atan2(dy, h);
  return true;
}

export function aimMix(base, target, w, out) {
  const k = clamp(w, 0, 1);
  let d = (target.yaw - base.yaw) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  out.yaw = base.yaw + d * k;
  out.pitch = base.pitch + (target.pitch - base.pitch) * k;
  return out;
}

const smooth = (x) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };

export function lockWeight(tRel, cfg = KILLCAM) {
  if (tRel >= 0) return 1;
  return smooth(1 + tRel / cfg.lockS);
}

export function shotWeight(tRel, shotRel, cfg = KILLCAM) {
  const d = Math.abs(tRel - shotRel);
  return d >= cfg.shotBlend ? 0 : smooth(1 - d / cfg.shotBlend);
}

export function replayFov(fov, dist, cfg = KILLCAM) {
  if (!finite(fov)) return fov;
  if (!finite(dist) || dist <= cfg.refDist) return fov;
  // the same angular size of the victim as at refDist, never narrower than minFov
  const half = Math.atan(Math.tan((fov * Math.PI) / 360) * (cfg.refDist / dist));
  return Math.max(cfg.minFov, (half * 360) / Math.PI);
}

// the close-up's fov (deg): the victim (bodyH tall) fills frameShare of the view's height at dist m; never wider
// than the player's own fov, never narrower than tightMinFov
export function framedFov(fov, dist, cfg = KILLCAM) {
  if (!finite(fov) || !finite(dist) || dist <= 0) return fov;
  const half = Math.atan(cfg.bodyH / (2 * cfg.frameShare * dist));
  return clamp((half * 360) / Math.PI, cfg.tightMinFov, fov);
}

// 0 .. 1: how far the view has zoomed from the opening fov to the close-up at tRel (s from the hit)
export function zoomWeight(tRel, cfg = KILLCAM) {
  return smooth((tRel + cfg.zoomFrom) / (cfg.zoomFrom - cfg.zoomTo));
}

// the fov between the opening (wide) and the close-up (tight) for zoom weight k, eased in tan space so the
// picture's scale changes evenly
export function cutWeight(tRel, cfg = KILLCAM) { return tRel >= -(cfg.zoomFrom + cfg.zoomTo) / 2 ? 1 : 0; }
export function zoomFov(wide, tight, k) {
  const r = Math.PI / 360, a = Math.tan(wide * r), b = Math.tan(tight * r);
  return Math.atan(a + (b - a) * clamp(k, 0, 1)) / r;
}

// the name shown for a weapon id: its WEAPONS entry, or the frag grenade (GRENADE.name)
export function weaponName(id) {
  if (typeof id === 'string' && Object.hasOwn(WEAPONS, id) && WEAPONS[id].name) return WEAPONS[id].name;
  return id === 'grenade' ? GRENADE.name : String(id ?? '');
}
