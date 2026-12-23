// The career profile in browser storage (this device only). A private window keeps it for the visit.
import { CAREER } from './config_career.js';
import { cleanCareer } from './career_rules.js';

let memory = null; // the profile when storage refuses (private mode)

export function readCareer() {
  try { const raw = localStorage.getItem(CAREER.storageKey); if (raw) return cleanCareer(raw); } catch { /* no storage */ }
  return cleanCareer(memory);
}

export function writeCareer(career) {
  const c = cleanCareer(career);
  memory = c;
  try { localStorage.setItem(CAREER.storageKey, JSON.stringify(c)); } catch { /* private mode: this visit only */ }
  return c;
}
