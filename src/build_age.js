// Which of two build stamps is older, and what each device should be told when two pages differ (pure).
// A stamp starts with build.mjs minuteStamp, MMDD-HHMM (UTC, no year). The page that is older is the one a
// refresh fixes: telling the up-to-date device to "refresh the other device" is right, telling the old one
// the same is not. Unknown cases (no stamp, a dev page, the same minute, a Dec/Jan pair that may wrap the
// year) ask for a refresh on both devices, which is always right.
import { t } from './menu_text.js';

const STAMP = /^(\d{2})(\d{2})-(\d{4})/;
const WRAP_MONTHS = 6; // months apart: more likely a year boundary than a page left open that long

/**
 * @param {string} mine this page's BUILD
 * @param {string} theirs the other page's BUILD
 * @returns {'mine' | 'theirs' | 'unknown'} the older one
 */
export function olderBuild(mine, theirs) {
  const a = STAMP.exec(typeof mine === 'string' ? mine : ''), b = STAMP.exec(typeof theirs === 'string' ? theirs : '');
  if (!a || !b) return 'unknown';
  if (Math.abs(Number(a[1]) - Number(b[1])) > WRAP_MONTHS) return 'unknown';
  const ka = a[1] + a[2] + a[3], kb = b[1] + b[2] + b[3];
  if (ka === kb) return 'unknown';
  return ka < kb ? 'mine' : 'theirs';
}

/**
 * The duel lobby's message for a version mismatch.
 * @param {string} mine this page's BUILD
 * @param {string | null} theirs the other page's BUILD (null: it never said, so it is an older page)
 * @returns {{ line: string, toast: string }}
 */
export function versionAdvice(mine, theirs) {
  const older = theirs ? olderBuild(mine, theirs) : 'theirs';
  if (older === 'mine') return { line: t('ver.mineLine'), toast: t('ver.mineToast') };
  if (older === 'theirs') return { line: t('ver.theirsLine'), toast: t('ver.theirsToast') };
  return { line: t('ver.bothLine'), toast: t('ver.bothToast') };
}
