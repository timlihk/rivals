// Tunables for fast-deploy weapon preparation overlap (match_prep.js, countdown_prep.js,
// viewmodel_hd.js, viewmodel_warm.js). Pure config: no DOM or THREE imports.
export const FAST_DEPLOY = Object.freeze({
  // Defer the non-frame-1 weapon prep into the countdown at all. Off since a smoothness pass:
  // its steps are not divisible below one weapon's HD bake, so on a desktop GPU they ran as 60-134 ms main-thread tasks inside
  // the countdown (frames of 100-450 ms the player sees) although the slice budget is 3.5 ms. With it off the weapons
  // are prepared behind the loading veil as in 18f. ?fastdeploy on the URL turns it on (measurement, A/B).
  deferWeapons: false,
  // Minimum guaranteed countdown duration (ms) required to defer non-frame-1 weapon prep into
  // the countdown. Shorter or absent countdowns (tests, manual, practice, rejoin, late joiner)
  // finish all weapon preparation behind the loading veil.
  minCountdownMs: 2500,
  // Duel countdown goes live when countT <= 0.7 s (src/main.js).
  duelLiveOffsetMs: 700,
  // Normal per-frame time-slice budget (ms) during countdown to keep 60 Hz frames smooth (< 25 ms).
  sliceMs: 3.5,
  // Accelerated per-frame slice (ms) if remaining countdown drops below rushBelowMs.
  rushSliceMs: 7,
  // Remaining countdown (ms) below which slice budget steps up to rushSliceMs.
  rushBelowMs: 900,
  // Remaining countdown (ms) at which any unfinished deferred weapon prep drains before live.
  drainBeforeLiveMs: 250,
  // Floor (ms) passed to a single sub-step when a slice still has remaining time.
  minSliceMs: 0.5,
  // Faint alpha used to warm the optic reticle pipeline inside update() before render() clears it.
  opticWarmAlpha: 0.002,
  // Safety iteration guard for synchronous last-resort HD drain.
  drainMaxSteps: 10000,
  // Slice budget (ms) for HD upgrades run behind the opaque loading veil (reduces 4 ms timer clamp
  // overhead while still yielding for parallel shader prewarm and loading-bar repaints).
  veilHdSliceMs: 60,
  // Slice budget (ms) for weapon shader/texture warm-up steps inside a countdown frame.
  warmSliceMs: 3,
  // Caps (ms) for individual preparation steps.
  opticCapMs: 1000,
  soldierCapMs: 1000,
  poolCapMs: 4000,
  fxCapMs: 2000,
  nadeCapMs: 1000,
  projCapMs: 1000,
  drainCapMs: 5000,
});

// The loading veil after a match deploy (src/veil_hold.js): it goes once `need` drawn frames in a row came less
// than `maxMs` apart (two refreshes at 60 Hz), or `capMs` after the deploy finished. Countdown clocks keep
// running behind it (an online countdown is the host's), so the cap stays well under the 5 s countdown.
export const VEIL_HOLD = Object.freeze({
  need: 3,
  maxMs: 34,
  capMs: 2500,
});

// Background threads for the weapons' hand fits and AO bake (src/geo_worker_host.js). prio: lower runs first —
// a high-detail upgrade's jobs, then the fits a match needs at once, then every other weapon's, last the lite fits
// of weapons whose high-detail model brings its own.
export const GEO_WORKER = Object.freeze({
  workers: 4,
  spareCores: 2, // cores left to the page and the GPU process: workers = min(workers, cores - spareCores), at least 1
  prio: Object.freeze({ hd: 0, now: 1, later: 2, spare: 3 }),
});
