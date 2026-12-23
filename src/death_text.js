// A death report (src/death_report.js) -> what the death card shows: the arrow's angle and up to three
// short lines. Words come from the text table (src/menu_text.js, keys death*). Pure: no DOM.
import { t } from './menu_text.js';
import { areaLabel } from './death_area.js';

// report -> { arrow: degrees (0 = ahead, positive = right) | null, dir: string, lines: string[] } | null
export function deathCardModel(r) {
  if (!r || typeof r !== 'object') return null;
  if (r.kind === 'fall') return { arrow: null, dir: '', lines: [t('deathFall')] };
  if (r.kind === 'self') return { arrow: null, dir: '', lines: [t(r.weapon === 'grenade' ? 'deathSelfFrag' : 'deathSelf')] };
  const dir = r.sector ? t('death_' + r.sector) : '';
  const facts = [];
  if (r.dist != null) {
    if (r.kind === 'blast') facts.push(t('deathBlast', { n: r.dist }));
    else if (r.kind === 'melee') facts.push(t('deathMelee'));
    else facts.push(t('deathDist', { n: r.dist }));
  }
  if (r.head) facts.push(t('deathHead'));
  const lines = [];
  if (facts.length) lines.push(facts.join(' · '));
  if (r.area) lines.push(t(r.kind === 'blast' ? 'deathThrower' : 'deathArea', { area: areaLabel(r.area) }));
  if (!dir && !lines.length) return null;
  return { arrow: Number.isFinite(r.angle) && r.sector ? r.angle : null, dir, lines };
}
