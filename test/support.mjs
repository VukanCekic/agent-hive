// Shared helpers. Every test gets its own empty folder and its own free port; nothing real is read or written.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Waits for something to become true, so that a busy computer makes a test slower and not red. */
export const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const v = await f(); if (v) return v; } return null; };
/** Processor time in ms: unlike the clock, it does not grow while other programs run. */
export const cpuMs = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };

export function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-hive-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
  return dir;
}
/** A clean environment: no setting of the person running the tests leaks in. */
export function envFor(home, extra = {}) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(?:AGENT_HIVE_|PLUGIN_|CLAUDE)/i.test(k) || k === 'NODE_TEST_CONTEXT') delete env[k];
  return { ...env, AGENT_HIVE_HOME: home, ...extra };
}
export function run(file, args, { env, input, cwd = ROOT, node = [] } = {}) {
  return new Promise((done, fail) => {
    const c = spawn(process.execPath, [...node, path.join(ROOT, file), ...args], { env, cwd, windowsHide: true });
    const out = [], err = [];
    c.stdout.on('data', d => out.push(d)); c.stderr.on('data', d => err.push(d));
    c.on('error', fail);
    c.on('close', code => done({ code, out: Buffer.concat(out).toString(), err: Buffer.concat(err).toString() }));
    c.stdin.on('error', () => {});
    c.stdin.end(typeof input === 'string' || Buffer.isBuffer(input) ? input : input === undefined ? '' : JSON.stringify(input));
  });
}
export const hook = (home, host, payload, extra) => run('bin/emit.mjs', ['--host', host], { env: envFor(home, extra), input: payload });

export const journalText = home => { const d = path.join(home, 'journal'); try { return fs.readdirSync(d).sort().map(n => fs.readFileSync(path.join(d, n), 'utf8')).join(''); } catch { return ''; } };
export const journalLines = home => journalText(home).split('\n').filter(Boolean).map(l => JSON.parse(l));
export function writeJournal(home, ...events) {
  const d = path.join(home, 'journal'); fs.mkdirSync(d, { recursive: true });
  for (const e of events) fs.appendFileSync(path.join(d, `${new Date(e.at).toISOString().slice(0, 10)}-00.jsonl`), JSON.stringify({ v: 1, ...e }) + '\n');
}

export async function serve(t, home, extra = {}) {
  const c = spawn(process.execPath, [path.join(ROOT, 'server/server.mjs')], { env: envFor(home, { AGENT_HIVE_PORT: '0', ...extra }), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const port = await new Promise((ok, no) => {
    let text = '';
    c.stdout.on('data', d => { text += d; const m = /127\.0\.0\.1:(\d+)/.exec(text); if (m) ok(+m[1]); });
    c.on('exit', code => no(new Error(`the server ended with ${code}`)));
  });
  const gone = new Promise(r => c.on('exit', r));
  const stop = async () => { c.kill(); await gone; };
  t.after(stop);
  const ask = (p, o = {}) => get(port, p, o);
  return { port, stop, ask, state: async () => { await sleep(560); return JSON.parse((await ask('/api/state')).body); } };
}
export const get = (port, p, o = {}) => new Promise((ok, no) => {
  const q = http.request({ host: '127.0.0.1', port, path: p, method: o.method || 'GET', headers: o.headers || {}, agent: false }, r => {
    const b = []; r.on('data', d => b.push(d)); r.on('end', () => ok({ code: r.statusCode, h: r.headers, body: Buffer.concat(b).toString() }));
  });
  q.on('error', no); q.end();
});

/** Checks one state object against CONTRACT.md, field by field. Returns the list of problems. */
export function contractProblems(s) {
  const bad = [], need = (ok, what) => { if (!ok) bad.push(what); };
  const keys = (o, list, what) => need(o && JSON.stringify(Object.keys(o).sort()) === JSON.stringify([...list].sort()), `${what} has fields ${Object.keys(o || {})}`);
  const ms = v => v === null || (Number.isInteger(v) && v > 1.6e12), text = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max, count = v => Number.isInteger(v) && v >= 0;
  keys(s, ['v', 'generatedAt', 'stale', 'pcLoad', 'chats', 'agents', 'events'], 'state');
  need(s.v === 3, 'v'); need(Number.isInteger(s.generatedAt), 'generatedAt'); need(typeof s.stale === 'boolean', 'stale'); need(s.pcLoad === null || (s.pcLoad >= 0 && s.pcLoad <= 1), 'pcLoad');
  need(s.chats.length <= 12, 'at most 12 chats');
  s.chats.forEach((c, i) => {
    keys(c, ['id', 'name', 'host', 'tool', 'status', 'startedAt', 'lastActivityAt', 'steps', 'tokens', 'now'], `chat ${c.id}`);
    need(text(c.id, 80) && text(c.name, 60), `names of chat ${c.id}`); need(['claude', 'codex', 'antigravity', 'other'].includes(c.host), `host of chat ${c.id}`);
    need(['working', 'quiet', 'idle', 'done'].includes(c.status), `status of chat ${c.id}`); need(ms(c.startedAt) && ms(c.lastActivityAt), `times of chat ${c.id}`);
    need((c.steps === null || count(c.steps)) && (c.tokens === null || count(c.tokens)), `numbers of chat ${c.id}`); need(c.now === null || text(c.now, 60), `now of chat ${c.id}`);
    need(c.lastActivityAt === null || s.generatedAt - c.lastActivityAt <= 864e5, `chat ${c.id} is too old`); need(!i || (s.chats[i - 1].lastActivityAt ?? 0) >= (c.lastActivityAt ?? 0), 'chats: last active first');
  });
  const chats = new Set(s.chats.map(c => c.id)), agents = new Map(s.agents.map(x => [x.id, x]));
  for (const x of s.agents) {
    keys(x, ['id', 'chat', 'parent', 'title', 'kind', 'role', 'status', 'startedAt', 'endedAt', 'lastActivityAt', 'steps', 'tokens', 'now', 'found', 'doc'], `agent ${x.id}`);
    need(text(x.id, 80) && text(x.title, 60), `names of ${x.id}`); need(chats.has(x.chat), `chat of ${x.id}`);
    need(x.parent === null || (x.parent !== x.id && agents.get(x.parent)?.chat === x.chat && agents.get(x.parent).kind === 'helper'), `parent of ${x.id}`);
    need(['scout', 'builder', 'tester', 'reviewer', 'planner', 'worker'].includes(x.role), `role of ${x.id}`); need(['waiting', 'working', 'quiet', 'done', 'failed'].includes(x.status), `status of ${x.id}`);
    need(x.kind === (x.status === 'waiting' ? 'task' : 'helper'), `kind of ${x.id}`); need(ms(x.startedAt) && ms(x.endedAt) && ms(x.lastActivityAt), `times of ${x.id}`);
    need((x.steps === null || count(x.steps)) && (x.tokens === null || count(x.tokens)), `numbers of ${x.id}`);
    need(x.now === null || text(x.now, 60), `now of ${x.id}`); need(x.found === null || text(x.found, 280), `found of ${x.id}`); need(x.doc === null || text(x.doc, 60), `doc of ${x.id}`);
    need((x.endedAt !== null) === ['done', 'failed'].includes(x.status), `end of ${x.id}`);
  }
  need(agents.size === s.agents.length && chats.size === s.chats.length, 'ids are unique'); need(s.events.length <= 60, 'events');
  s.events.forEach((e, i) => { keys(e, ['at', 'chat', 'id', 'type', 'text'], 'event'); need(agents.get(e.id)?.chat === e.chat && ['hatched', 'finished', 'failed'].includes(e.type) && text(e.text, 200), 'event values'); need(!i || s.events[i - 1].at >= e.at, 'events newest first'); });
  return bad;
}

// ---------- messages as the tools' own documentation shows them ----------

export const claude = (hook_event_name, more = {}) => ({ session_id: 'abc123', prompt_id: '550e8400-e29b-41d4-a716-446655440000', transcript_path: '/home/user/.claude/projects/x/abc123.jsonl', cwd: '/home/user/my-project', permission_mode: 'default', hook_event_name, ...more });
export const codex = (hook_event_name, more = {}) => ({ session_id: 'thr_123', transcript_path: '/workspace/.codex/rollout.jsonl', cwd: '/workspace', hook_event_name, model: 'some-model', permission_mode: 'default', turn_id: 'turn_1', ...more });
export const agy = (hookEventName, more = {}) => ({ hookEventName, cwd: '/workspace/project', conversationId: 'ec33ebf9-0cba-4100-8142-c61503f6c587', rootConversationId: 'ec33ebf9-0cba-4100-8142-c61503f6c587', workspacePaths: ['/workspace/project'], transcriptPath: '~/.gemini/antigravity/brain/ec33/transcript.jsonl', artifactDirectoryPath: '~/.gemini/antigravity/brain/ec33', modelName: 'some-model', lastUserInput: 'Fix the failing unit test', ...more });
