// When a reflection that is redrawn every few frames takes its turn. The sun's shadow
// map is redrawn on a cadence of its own (src/post.js shadowEvery), and a reflection that counts frames from the
// same start lands on the same frames: on Central at High both were drawn on every second frame, so frames
// alternated between 308 and 398 draw calls and the dear ones came late. A reflection that is due on a frame the
// shadow map is redrawn in waits for the next frame; from then on the two stay apart for as long as both
// cadences hold (shadow on even frames, reflection on odd ones at 2 and 2).
//   due(every, busy)  call once per drawn frame: true when the reflection is to be redrawn now.
//     every  frames between redraws (1: every frame, never deferred)
//     busy   another periodic pass (the sun's shadow map) is redrawn in this frame
// A redraw is deferred by one frame at a time and for at most `every - 1` frames in a row, so the reflection is
// never older than 2 * every - 1 frames. Pure (test/redraw_phase.test.mjs).
export function createRedrawPhase() {
  let since = Infinity; // frames since the last redraw
  return {
    get since() { return since; },
    reset() { since = Infinity; },
    due(every = 1, busy = false) {
      const n = Math.max(1, Math.floor(every) || 1);
      since = since === Infinity ? Infinity : since + 1;
      if (since < n) return false;
      if (busy && n > 1 && since < 2 * n - 1) return false;
      since = 0;
      return true;
    },
  };
}
