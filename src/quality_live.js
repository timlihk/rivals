// A Quality change in the middle of a match (src/main.js setSetting). A new preset means new shader programs for
// nearly every material; drawn straight away, the next frame waited for all of them to link and the page stood
// still for 0.4 to 3.6 s (sound, network and input with it). Here the last frame stays on screen instead while the
// programs link in the background (KHR_parallel_shader_compile, src/load_warm.js): the page keeps running, a note
// shows how far the work is, and the first frame of the new preset is drawn when it can be drawn without a wait.
// The match itself is never paused by this: online it goes on behind the open settings, as it always has.
import { t } from './menu_text.js';
import { syncQualityPools } from './match_draw.js';

// worldMs: longest wait for the world's programs; frameMs: for the weapon's programs and the first frame. Past a
// cap the frame is drawn anyway (and may then wait, as it used to). shares: the note's bar at the end of each step.
export const QUALITY_LIVE = Object.freeze({ worldMs: 8000, frameMs: 3000, shares: Object.freeze([0.06, 0.82, 1]) });

let el = null;
// The note: "Applying graphics 40%" over a thin bar, above the settings panel. pct null hides it.
export function qualityNote(pct) {
  if (typeof document === 'undefined' || !document.body) return;
  if (pct === null) { if (el) el.classList.remove('on'); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'qualityNote';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;bottom:calc(64px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:40;' +
      'min-width:220px;padding:9px 16px 11px;background:rgba(8,12,16,0.92);border:1px solid rgba(255,255,255,0.22);color:#e8eef2;' +
      'font-size:12px;letter-spacing:0.18em;text-transform:uppercase;text-align:center;pointer-events:none;display:none';
    el.append(document.createElement('span'), document.createElement('i'));
    el.lastChild.style.cssText = 'display:block;height:2px;margin-top:7px;background:#7fd4ff;width:0;transition:width 0.15s linear';
    document.body.appendChild(el);
  }
  const p = Math.max(0, Math.min(100, Math.round(pct * 100)));
  el.firstChild.textContent = t('qualityApplying', { pct: p });
  el.lastChild.style.width = p + '%';
  el.style.display = 'block';
  el.classList.add('on');
}
function hideNote() { qualityNote(null); if (el) el.style.display = 'none'; }

// Applies game.qualityLevel to the running match. Returns a promise of true when this call's preset is on screen,
// false when a later change took over (that call finishes the work). Never rejects.
export function applyQualityLive(game, { paint = game._paintFrame, note = qualityNote, caps = QUALITY_LIVE } = {}) {
  const id = game._qualityJob = (game._qualityJob || 0) + 1, level = game.qualityLevel, S = caps.shares;
  const stale = () => game._qualityJob !== id;
  game._qualityHold = true; // src/main.js _tick draws nothing: the last frame stays up
  note(0);
  const run = async () => {
    await paint?.(); // the note is on screen before anything that can take time
    if (stale()) return false;
    const post = game.post;
    post.setScale(1); game.scaleCtl?.reset(1); game.worldCtl?.reset(1); post.setWorldScale?.(1);
    post.setQuality(level, { prewarm: false });
    game._ensureNormalCells?.();
    syncQualityPools(game); // effect pools and the map look's tier switches, before anything is compiled for them
    note(S[0]);
    await post.prewarmAsync?.(caps.worldMs, (f) => { if (!stale()) note(Math.min(S[1], S[0] + (S[1] - S[0]) * f)); });
    if (stale()) return false;
    note(S[1]);
    await post.warmFrame?.(caps.frameMs); // the weapon's programs, then the post chain once
    if (stale()) return false;
    // one whole frame as the loop draws it (mirrors, the weapon's own passes): what still has to be built is
    // built here, under the note, and not in the first frame the player is shown
    try { game.render?.(1 / 60); } catch { /* the loop's next frame draws it */ }
    return true;
  };
  return run().catch(() => !stale()).then((ok) => {
    if (stale()) return false;
    note(S[2]);
    game._qualityHold = false;
    game._sinceDraw = 0; // the held time is not one long frame for the effects
    hideNote();
    if (game.renderer?.shadowMap) game.renderer.shadowMap.needsUpdate = true;
    return ok;
  });
}
