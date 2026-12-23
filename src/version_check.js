// "New version available" notice: the page compares its own BUILD against the build the server is serving
// (a small `build` field on /info, written by build.mjs into a <meta name="build"> and read back by server.js
// and the edge worker). When the served build is newer, it shows a menu banner with a Refresh button. It never
// reloads by itself, and it never checks (or nags) during a live match.
import { BUILD } from './lobby.js';
import { olderBuild } from './build_age.js';
import { t } from './menu_text.js';

// how often the page re-checks while it is open (a hidden tab's timers are throttled by the browser)
export const VERSION_CHECK_MS = 60000;


// the banner text for a served build vs this page's, or '' when there is nothing to say (pure, testable)
export function bannerFor(mine, served) {
  if (!served || served === mine) return '';
  // only a genuinely newer served build is worth a refresh; a newer-than-served dev page stays quiet
  return olderBuild(mine, served) === 'mine' ? t('ver.newBuild') : '';
}

// /info only exists when the page is served over HTTP or HTTPS (a file:// page hits a CORS error)
export function canCheckBuild(loc = typeof location !== 'undefined' ? location : null) {
  const proto = loc && loc.protocol;
  return proto === 'http:' || proto === 'https:';
}

// one check, guarded so it does nothing mid-match or on non-http(s) origins (the banner lives in the menu)
export async function checkNewBuild(game, loc) {
  if (!game || game._inMatch?.() || !canCheckBuild(loc)) return;
  let build = '';
  try {
    const res = await fetch('/info', { cache: 'no-store', headers: { accept: 'application/json' } });
    if (!res.ok) return;
    build = (await res.json()).build || '';
  } catch { return; } // not served by server.js / the edge worker, or offline: nothing to say
  game.hud.setVersionBanner(bannerFor(BUILD, build));
}
