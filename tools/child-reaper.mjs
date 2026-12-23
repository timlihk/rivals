// Kills the child processes a test tool started (headless Chrome, the private relay) whenever the tool ends:
// a normal exit, process.exit() from any path, an uncaught exception or rejection, or SIGINT / SIGTERM /
// SIGHUP (a killed or timed-out run). Without it a run that died or was stopped left its browsers behind,
// re-parented to the init process and still rendering (seen: 21 orphaned Chromes at about 26% CPU each).
//   track(proc)        remember a spawned ChildProcess until it exits
//   onCleanup(fn)      a synchronous step for the end (remove a temp dir, close a proxy)
//   reap()             kill everything still tracked and run the steps (idempotent; called by the handlers)
// SIGKILL cannot be caught: stop a tool with SIGTERM or Ctrl-C.
const live = new Set();
const steps = [];
let installed = false;

export function reap() {
  for (const p of live) { try { p.kill('SIGTERM'); } catch { /* already gone */ } }
  live.clear();
  for (const fn of steps.splice(0)) { try { fn(); } catch { /* best effort at exit */ } }
}

function install() {
  if (installed) return;
  installed = true;
  process.on('exit', reap);
  for (const [sig, n] of [['SIGINT', 2], ['SIGTERM', 15], ['SIGHUP', 1]]) {
    process.on(sig, () => { reap(); process.exit(128 + n); });
  }
  const fatal = (e) => { console.error((e && e.stack) || e); reap(); process.exit(1); };
  process.on('uncaughtException', fatal);
  process.on('unhandledRejection', fatal);
}

export function track(proc) {
  install();
  if (!proc || proc.exitCode !== null) return proc;
  live.add(proc);
  proc.once('exit', () => live.delete(proc));
  return proc;
}

export function onCleanup(fn) {
  install();
  steps.push(fn);
}
