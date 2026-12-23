// Error bookkeeping of the lookdev harness: every console error, uncaught exception and rejected promise is
// counted in window.__errors; makeSafe wraps a stage's code so one failing part logs once and the rest runs on.

export function captureErrors() {
  const errors = [];
  const text = (args) => args.map((a) => (a && a.stack) || (typeof a === 'object' ? safeJson(a) : String(a))).join(' ').slice(0, 600);
  const orig = console.error.bind(console);
  console.error = (...args) => { errors.push(text(args)); orig(...args); };
  window.addEventListener('error', (e) => errors.push('exception: ' + String(e.message || e.error).slice(0, 600)));
  window.addEventListener('unhandledrejection', (e) => errors.push('rejection: ' + String((e.reason && e.reason.stack) || e.reason).slice(0, 600)));
  return errors;
}

function safeJson(o) { try { return JSON.stringify(o); } catch (e) { return String(o); } }

export function makeSafe(errors) {
  const failed = new Set();
  return (name, fn) => {
    try { return fn(); } catch (e) {
      if (!failed.has(name)) { failed.add(name); console.error('lookdev: ' + name + ' failed:', (e && e.stack) || e); }
      return undefined;
    }
  };
}
