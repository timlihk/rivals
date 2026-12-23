// The weather-change part of tools/lan-test.mjs (--wxchange=mild|stormy): the duel host chooses weather changes
// and "start with clear sky", the guest chooses Fixed (the host's choice must win). Once both are live: the
// change runs on both pages with the same schedule and the same shared-clock start (the host's wt), and with
// both clocks moved into the middle of the first change both show the same blend.
const STATE = `JSON.stringify((() => { const w = __game.weather, c = w.change, s = c.state;
  return { on: c.active, sched: c.sched && c.sched.map((x) => [x.key, +x.t.toFixed(3), +x.trans.toFixed(3)]), wt: c.wt, ct: c.sched ? c.clock(0) : null, t: w.t,
    a: s && s.a, b: s && s.b, k: s && s.k, fog: __game.scene.fog.density, hear: w.rule.hear, mpWc: __game.mp && __game.mp.wc }; })())`;

export const wxSetup = (choice) => ({
  host: `(__game.setSetting('wxChange', ${JSON.stringify(choice)}), __game.setSetting('wxStartClear', true), 1)`,
  guest: "(__game.setSetting('wxChange', 'off'), __game.setSetting('wxStartClear', false), 1)",
});

export async function wxCheck(host, guest, fail, log) {
  const read = async (b) => JSON.parse(await b.ev(STATE));
  const h = await read(host), g = await read(guest);
  log(`weather change: host on ${h.on} wc ${h.mpWc} wt ${h.wt} ${h.sched ? h.sched.length : 0} steps | guest on ${g.on} wc ${g.mpWc} wt ${g.wt}`);
  if (!h.on || !g.on) {
    const dbg = "JSON.stringify({ mp: __game.mp, s: [__game.settings.wxChange, __game.settings.wxStartClear, __game.settings.weather], id: __game.mpId, key: __game.weather.key })";
    log('weather change debug host ' + (await host.ev(dbg)) + ' | guest ' + (await guest.ev(dbg)));
    fail.push('weather change: not running on both pages'); return;
  }
  if (JSON.stringify(h.sched) !== JSON.stringify(g.sched)) fail.push('weather change: schedules differ');
  if (!Number.isFinite(h.wt) || h.wt !== g.wt) fail.push('weather change: shared start differs or missing');
  if (h.sched[0][0] !== 'clear') fail.push('weather change: did not start clear');
  const mid = h.sched[1][1] + h.sched[1][2] * 0.5, shift = Math.round((mid - h.ct) * 1000);
  for (const b of [host, guest]) await b.ev(`(__game.weather.change.wt -= ${shift}, 1)`);
  await new Promise((r) => setTimeout(r, 300));
  const h1 = await read(host), g1 = await read(guest);
  log(`weather change mid-blend: host ${h1.a}>${h1.b} k ${h1.k?.toFixed(3)} fog ${h1.fog.toFixed(4)} | guest ${g1.a}>${g1.b} k ${g1.k?.toFixed(3)} fog ${g1.fog.toFixed(4)}`);
  if (!(h1.k > 0 && h1.k < 1) || h1.a !== g1.a || h1.b !== g1.b || Math.abs(h1.k - g1.k) > 0.05) fail.push('weather change: blends differ mid-change');
  if (Math.abs(h1.fog - g1.fog) > 2e-4 || Math.abs(h1.hear - g1.hear) > 0.02) fail.push('weather change: fog or hearing differs');
  for (const b of [host, guest]) await b.ev(`(__game.weather.change.wt += ${shift}, 1)`);
}
