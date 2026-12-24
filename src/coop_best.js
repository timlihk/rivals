// The best Co-op Survival run on this device (browser storage) and the end screen's lines about a run.
//   readBest() / writeBest(best)   { wave, score }
//   coopSummary(D)                 the fields src/matchend_part.js lays over the team model
import { COOP } from './config_coop.js';
import { cleanBest } from './coop_rules.js';
import { t } from './menu_text.js';

export function readBest() { try { return cleanBest(localStorage.getItem(COOP.storageKey)); } catch { return cleanBest(null); } }
export function writeBest(b) { try { localStorage.setItem(COOP.storageKey, JSON.stringify(b)); } catch { /* private mode: this run only */ } }

export function coopSummary(D) {
  const { wave, score, won } = D.st, r = D.record, isNew = !!r && (r.newWave || r.newScore), best = D.best, of = COOP.last;
  return {
    headline: { title: won ? t('coop.wonTitle') : t('coop.endTitle', { n: wave }), cls: 'win' },
    leftLabel: t('coop.endWave'), scoreLeft: of ? wave + '/' + of : wave, rightLabel: t('coop.endScore'), scoreRight: score, teamLabel: t('coop.team'),
    pb: won ? { kind: 'new_pb', badge: t('coop.pbWonBadge'), text: t('coop.pbWon', { wave, score }) }
      : { kind: isNew ? 'new_pb' : 'progress', badge: t(isNew ? 'coop.pbBadge' : 'coop.pbBadgeOld'), text: t(isNew ? 'coop.pbNew' : 'coop.pbOld', best) },
  };
}
