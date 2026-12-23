// Compact service-weapon credit list for the loadout picker (main menu and respawn screen). Every fact
// comes from the generated credits data (src/credits_data.js, built from CREDITS.md by
// tools/credits-build.mjs), so this list and the in-game credits sheet cannot drift apart.
import { CREDITS, LICENCES } from './credits_data.js';
import { tx } from './menu_text.js';

const SECTION = 'Service weapon models';

export function serviceCredits(doc) {
  const section = CREDITS.find((s) => s.title === SECTION);
  const details = doc.createElement('details'), title = doc.createElement('summary');
  tx(title, 'cr.service');
  details.className = 'lp-credits';
  details.append(title);
  const list = doc.createElement('ul');
  let licence = '';
  for (const item of (section ? section.items : [])) {
    const row = doc.createElement('li'), link = doc.createElement('a');
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = item.asset;
    const by = doc.createElement('span'), author = doc.createElement('span');
    author.textContent = item.author;
    author.setAttribute('translate', 'no');
    row.append(link, tx(by, 'cr.by'), author);
    list.append(row);
    licence = item.licence || licence;
  }
  details.append(list, tx(doc.createElement('span'), 'cr.serviceNote'));
  const url = (LICENCES.find((l) => l.name === licence) || {}).url;
  if (url) {
    const link = doc.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = licence;
    details.append(link);
  } else {
    details.append(licence);
  }
  details.append('.');
  return details;
}
