// Fixture for test/child_reaper.test.mjs: spawns a tracked sleeper, prints its pid, then ends the way argv[2] says.
import { spawn } from 'node:child_process';
import { track } from '../../tools/child-reaper.mjs';
const sleeper = track(spawn('sleep', ['60'], { stdio: 'ignore' }));
console.log(sleeper.pid);
const how = process.argv[2];
if (how === 'throw') setTimeout(() => { throw new Error('boom'); }, 100);
else if (how === 'reject') setTimeout(() => Promise.reject(new Error('boom')), 100);
else if (how === 'exit') setTimeout(() => process.exit(3), 100);
else setInterval(() => {}, 1000); // 'signal': wait for SIGTERM
