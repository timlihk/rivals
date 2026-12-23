// The sentence of every callout, in English or Chinese (pure; tests in test/voice_lines.test.mjs). The words
// themselves are in the text table src/text_voice.js (registered in src/text_all.js).
//   lineText(kind, lang, place, opts) -> the sentence; place from src/voice_place.js (only its true words are
//   used), opts { variant (any integer), name (a fallen team-mate), cover (reload with a mate near) }
// A location adds at most two words, in this order of use: a height, the direction, the named area.
import { VOICE_TEXT, VOICE_COUNTS } from './text_voice.js';
import { AREA_TEXT } from './text_area.js';

export const LANGS = ['en', 'zh'];
const word = (lang, k) => (VOICE_TEXT[lang] || VOICE_TEXT.en)['vo.w.' + k] ?? VOICE_TEXT.en['vo.w.' + k];

// a place name in the language: English as it is; Chinese from the caller's label (Central's streets), else the
// landmark table (src/text_area.js); a name with no Chinese is left out of a Chinese line
function areaName(area, lang, label) {
  if (!area) return null;
  if (lang !== 'zh') return area;
  const zh = label || AREA_TEXT.zh['area.' + area];
  return zh && !/[A-Za-z]/.test(zh) ? zh : null;
}

// the location words of a place, in the language's order
export function placeWords(place, lang) {
  if (!place) return '';
  const area = areaName(place.area, lang, place.areaLabel);
  const h = place.height ? word(lang, place.height) : '', d = place.dir ? word(lang, place.dir) : '';
  const a = area && !(h && d) ? word(lang, 'near').replace('{a}', area) : '';
  const c = !h && !d && !a && place.close ? word(lang, 'close') : '';
  // Chinese joins direction and height into one phrase ("你左边楼上"); English lists them
  const parts = lang === 'zh' ? [d + h, a, c] : [h, d, a, c];
  const sep = word(lang, 'sep'), s = parts.filter(Boolean).join(sep);
  return s ? sep + s : '';
}

export function lineText(kind, lang, place = null, opts = {}) {
  const key = kind === 'reload' && opts.cover ? 'reloadCover' : kind;
  const T = VOICE_TEXT[lang] || VOICE_TEXT.en, n = VOICE_COUNTS[key] || 0;
  let list = [];
  for (let i = 0; i < n; i++) list.push(T[`vo.${key}.${i}`] ?? VOICE_TEXT.en[`vo.${key}.${i}`]);
  if (!opts.name) list = list.filter((s) => !s.includes('{name}'));
  if (!list.length) return '';
  const v = Math.abs(Math.trunc(opts.variant || 0)) % list.length;
  return list[v].replace('{p}', placeWords(place, lang)).replace('{name}', opts.name || '');
}
