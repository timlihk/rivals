// A goal as one line of text in the page's language (src/text_career.js).
import { t } from './menu_text.js';

const BARE = new Set(['win', 'double', 'boss']); // reached or not: no count

// { title, text, count }: "GOAL" / "Get 3 headshots" / "1/3"
export function goalText(goal, p = {}, done = false) {
  if (!goal || !goal.id) return { title: '', text: '', count: '' };
  const count = done || BARE.has(goal.id) ? '' : goal.id === 'accuracy' ? (p.have > 0 ? t('career.pct', { have: p.have }) : '') : t('career.count', { have: p.have || 0, need: goal.need });
  return { title: t(done ? 'career.goalDone' : 'career.goal'), text: t('career.g.' + goal.id, { need: goal.need }), count };
}
