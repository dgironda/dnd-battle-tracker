/**
 * Stops a test that spins without ever giving control back. vitest's own time
 * limit can't: its timer never gets to run. On Dec 30 one spun for 28 minutes
 * in the middle of a deploy, and nothing said which.
 *
 * Runs on a thread of its own (started by setupTests.ts). When the tests'
 * thread hasn't beaten for LIMIT_S, it writes down the file and where the code
 * is, a few times over, and ends that process, so the run fails and says why.
 */
import { writeSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { workerData } from 'node:worker_threads';

const { beats, file, limitS } = workerData;
const LOOKS = 40;
const FRAMES = 15;

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/* Straight to stderr: console.log here would wait for the stuck thread. */
const say = (text) => writeSync(2, `${text}\n`);

/* Counted in seconds this thread was awake, so a PC back from sleep isn't taken for a loop. */
let quiet = 0;
let last = -1;
while (quiet < limitS) {
  pause(1000);
  const now = Atomics.load(beats, 0);
  quiet = now === last ? quiet + 1 : 0;
  last = now;
}

say(`\nSTUCK TEST: ${file} ran for ${limitS} s without a break, so it's being stopped.`);
/* If the tests' thread won't stop to be looked at, it's still ended. */
const giveUp = setTimeout(() => process.kill(process.pid, 'SIGKILL'), 10_000);
try {
  const session = new Session();
  const urls = new Map();
  session.on('Debugger.scriptParsed', ({ params }) => urls.set(params.scriptId, params.url));
  session.connectToMainThread();
  await session.post('Debugger.enable');

  const look = async () => {
    const paused = new Promise((resolve) => session.once('Debugger.paused', resolve));
    await session.post('Debugger.pause');
    const { params } = await paused;
    await session.post('Debugger.resume');
    return params.callFrames.map(({ functionName, location }) => ({
      name: functionName || '(no name)',
      where: `${urls.get(location.scriptId) ?? '?'}:${location.lineNumber + 1}`,
    }));
  };

  /* A loop through React shows our own component only while it renders, so many looks, and a count of whose code came up. */
  const ours = new Map();
  let first;
  for (let i = 0; i < LOOKS; i++) {
    const frames = await look();
    first ??= frames;
    const seen = new Set(frames.filter((f) => /\/(src|tests)\//.test(f.where) && !f.where.includes('node_modules')).map((f) => `${f.name}  ${f.where}`));
    for (const line of seen) ours.set(line, (ours.get(line) ?? 0) + 1);
    await new Promise((resolve) => setTimeout(resolve, 23));
  }
  say(`Our code on the stack, in ${LOOKS} looks:`);
  for (const [line, times] of [...ours].sort((a, b) => b[1] - a[1])) say(`  ${times}x  ${line}`);
  say('The first look, innermost first:');
  for (const { name, where } of first.slice(0, FRAMES)) say(`  ${name}  ${where}`);
} catch (error) {
  say(`Couldn't look at where it was: ${error}`);
}
clearTimeout(giveUp);
process.kill(process.pid, 'SIGKILL');
