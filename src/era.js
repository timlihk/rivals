// The era a building belongs to from its start_date: the last entry of the table whose `from` year the
// building is not older than. The tables themselves stay with their own map (HK_ERA in src/hk_config.js for
// Hong Kong Central and the park, ERAS in src/namwai_house_tune.js for the village). Pure: no THREE, no DOM.
export function eraOf(eras, year) {
  let e = eras[0];
  for (const x of eras) if (year >= x.from) e = x;
  return e;
}
