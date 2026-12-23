#!/usr/bin/env node
// The hook. Reads one message from stdin, notes one small harmless line, and gets out of the way.
// It never blocks, never changes what the agent does, and never fails loudly.
//   node bin/emit.mjs --host claude | codex | antigravity [--event name]
import { fromHook } from '../server/adapters.mjs';
import { append, prune } from '../server/journal.mjs';
import { fill, look } from '../server/names.mjs';

const at = Math.round(Date.now() - process.uptime() * 1000);     // when the hook fired, not when Node was ready
const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const host = arg('--host'), event = arg('--event');
const MAX = 64 << 20;

// Says nothing, ever: silence is the only answer that means "no opinion" everywhere. Before 1.5.30 Antigravity refused every tool
// when the hook in front of it answered {}, and "allow" used to skip the question to the person.
function leave() { process.exit(0); }
process.on('uncaughtException', leave);
process.on('unhandledRejection', leave);
setTimeout(leave, 3000).unref();

const parts = []; let size = 0;
process.stdin.on('data', d => { size += d.length; if (size <= MAX) parts.push(d); else parts.length = 0; });
process.stdin.on('error', leave);
process.stdin.on('end', () => {
  try {
    if (size <= MAX) {
      const p = fill(host, JSON.parse(Buffer.concat(parts).toString('utf8').replace(/^\ufeff/, '')), event), e = fromHook(host, p, look(host, p));
      if (e) append({ v: 1, at, ...e });
      if (e?.ev === 'session' || e?.ev === 'close') prune();
    }
  } catch { /* an unknown message is no reason to disturb anybody */ }
  leave();
});
