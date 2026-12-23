import test from 'node:test';
import { whose as whoseIs } from '../server/server.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { claude, contractProblems, envFor, folder, hook, run, serve, sleep, until, writeJournal } from './support.mjs';

const ev = (ago, more) => ({ at: Date.now() - ago * 1000, host: 'claude', s: 'aaaaaaaaaaaa', ...more });

test('hooks, live stream, restart, lost files', async t => {
  const home = folder(t), server = await serve(t, home), sub = { agent_id: 'a1', agent_type: 'Explore' };
  let s = await server.state();
  assert.deepEqual(contractProblems(s), []); assert.deepEqual([s.agents, s.chats, s.events, s.stale], [[], [], [], false]);

  const seen = [], got = (zip) => new Promise(r => {
    const q = http.get({ host: '127.0.0.1', port: server.port, path: '/api/live', agent: false, headers: zip ? { 'accept-encoding': 'gzip' } : {} }, res => {
      let raw = ''; const src = zip ? res.pipe(zlib.createGunzip()) : res; src.on('error', () => {}); assert.equal(res.headers['content-encoding'], zip ? 'gzip' : undefined);
      src.on('data', d => { raw += d; for (let i; (i = raw.indexOf('\n\n')) >= 0; raw = raw.slice(i + 2)) { const m = /event: state\ndata: (.*)/.exec(raw.slice(0, i)); if (m) seen.push([zip, JSON.parse(m[1])]); } r(q); });
    });
    q.on('error', () => {});
  });
  const streams = await Promise.all([got(false), got(true)]);
  assert.ok(await until(() => seen.length >= 2), 'the state comes at once');
  await hook(home, 'claude', claude('SubagentStart', sub));
  await hook(home, 'claude', claude('SubagentStop', { ...sub, last_assistant_message: 'Two routes found' }));
  for (const zip of [false, true]) assert.ok(await until(() => seen.some(([z, x]) => z === zip && x.agents[0]?.found === 'Two routes found')), `pushed, gzip ${zip}`);
  assert.ok(seen.every(([, x]) => contractProblems(x).length === 0));
  const n = seen.length; await sleep(1300); assert.ok(seen.length - n <= 6, 'nothing is pushed when nothing changed, apart from the computer load');
  streams.forEach(q => q.destroy());

  const { generatedAt, pcLoad, ...before } = await server.state();
  await server.stop();
  const again = await serve(t, home), { generatedAt: g, pcLoad: p, ...after } = await again.state();
  assert.deepEqual(after, before, 'a restart changes nothing');

  // a broken and a half-written line, then a journal that is replaced and one that disappears
  const dir = path.join(home, 'journal'), file = path.join(dir, fs.readdirSync(dir)[0]);
  const line = JSON.stringify(ev(1, { a: 'bbbbbbbbbbbb', ev: 'start', type: '\u00dcbung' })) + '\n', half = Buffer.from(line).indexOf(Buffer.from('\u00dc')) + 1;
  fs.appendFileSync(file, '{broken\n'); fs.appendFileSync(file, Buffer.from(line).subarray(0, half));
  assert.equal((await again.state()).agents.length, 1);
  fs.appendFileSync(file, Buffer.from(line).subarray(half));
  assert.deepEqual((await again.state()).agents.map(a => a.title).sort(), ['Explore', '\u00dcbung']);
  fs.writeFileSync(file, line); assert.deepEqual((await again.state()).agents.map(a => a.title), ['\u00dcbung'], 'replaced: read again from the start');
  fs.renameSync(dir, dir + '-away'); s = await again.state(); assert.deepEqual([s.stale, s.agents.length], [true, 1]); assert.deepEqual(contractProblems(s), []);
  fs.renameSync(dir + '-away', dir); assert.equal((await again.state()).stale, false);
});

test('the web side gives away nothing it should not', async t => {
  const home = folder(t), pub = path.join(home, 'public');
  fs.mkdirSync(path.join(pub, 'vendor'), { recursive: true });
  fs.writeFileSync(path.join(home, 'private.txt'), 'outside'); fs.writeFileSync(path.join(pub, '.hidden.txt'), 'no');
  fs.writeFileSync(path.join(pub, 'index.html'), '<!doctype html><script type="importmap">{"imports":{}}</script>' + ' '.repeat(900)); fs.writeFileSync(path.join(pub, 'vendor', 'a.js'), 'export const a = 1;\n'.repeat(200));
  const { ask } = await serve(t, home, { AGENT_HIVE_PUBLIC: pub, AGENT_HIVE_ALLOW_HOSTS: 'hive.home.example' });
  let r = await ask('/', { headers: { 'accept-encoding': 'br' } });
  assert.deepEqual([r.code, r.h['content-encoding'], r.h['access-control-allow-origin'], r.h['cache-control']], [200, 'br', undefined, 'private, no-cache']);
  const policy = r.h['content-security-policy']; assert.match(policy, /default-src 'none'; script-src 'self' 'sha256-[^']+';/); assert.doesNotMatch(policy, /unsafe|https?:|\*/);
  r = await ask('/vendor/a.js', { headers: { 'accept-encoding': 'gzip' } });
  assert.deepEqual([r.code, r.h['content-type'], r.h['content-encoding']], [200, 'text/javascript; charset=utf-8', 'gzip']);
  assert.equal((await ask('/vendor/a.js', { headers: { 'accept-encoding': 'gzip', 'if-none-match': r.h.etag } })).code, 304);
  for (const p of ['/../private.txt', '/..%2fprivate.txt', '/%2e%2e/private.txt', '/..%5cprivate.txt', '/vendor/..%2f..%2fprivate.txt', '/.hidden.txt', '/C:/Windows/win.ini', '/index.html::$DATA', '//127.0.0.1/c$/x.txt', '/%00.txt', '/%zz', '/api/nope', '/vendor', '/journal/', '/server.json'])
    { r = await ask(p); assert.ok([400, 404].includes(r.code) && !r.body.includes('outside'), `${p} -> ${r.code}`); }
  for (const [host, code] of [['127.0.0.1:18950', 200], ['localhost', 200], ['[::1]:1', 200], ['my-pc', 403], ['hive.localhost', 200], ['pc.tail1.ts.net', 200], ['hive.home.example', 200], ['evil.example', 403], ['127.0.0.1.evil.example', 403], ['ts.net.evil.example', 403]]) assert.equal((await ask('/api/state', { headers: { host, 'sec-fetch-site': 'same-origin' } })).code, code, host);
  assert.equal((await ask('/api/state', { headers: { host: 'pc.tail1.ts.net' } })).code, 403, 'a private name over plain http, as a hostile network could fake it');
  assert.equal((await ask('/api/state', { headers: { 'sec-fetch-site': 'cross-site' } })).code, 403, 'a script on a foreign page');
  for (const [p, method] of [['/api/state', 'POST'], ['/', 'DELETE'], ['/api/live', 'PUT']]) assert.equal((await ask(p, { method })).code, 405);
  for (const p of ['/api/state', '/api/live', '/']) { r = await ask(p, { method: 'HEAD' }); assert.deepEqual([r.code, r.body], [200, '']); }
  const saved = process.env.AGENT_HIVE_HOME; process.env.AGENT_HIVE_HOME = home; const aboutHome = whoseIs(); if (saved === undefined) delete process.env.AGENT_HIVE_HOME; else process.env.AGENT_HIVE_HOME = saved;
  assert.deepEqual(JSON.parse((await ask('/api/about')).body), { app: 'agent-hive', v: 3, instance: null, home: aboutHome });
});

test('the page of this repository is served', async t => {
  const { ask } = await serve(t, folder(t)), r = await ask('/');
  assert.equal(r.code, 200); assert.match(r.h['content-type'], /text\/html/);
});

test('the port is taken: by another hive, by something else', async t => {
  const home = folder(t), first = await serve(t, home), start = port => run('server/server.mjs', [], { env: envFor(home, { AGENT_HIVE_PORT: String(port) }) });
  let r = await start(first.port); assert.equal(r.code, 0); assert.match(r.out, /already running/);
  const other = http.createServer((q, s) => s.end('hello')); await new Promise(ok => other.listen(0, '127.0.0.1', ok)); t.after(() => other.close());
  r = await start(other.address().port); assert.equal(r.code, 1); assert.match(r.err, /used by another program/);
});

test('the optional sources: a plan file and Claude Code workflow logs', async t => {
  const home = folder(t), logs = path.join(home, 'logs'), planFile = path.join(home, 'plan.json'), iso = ago => new Date(Date.now() - ago * 1000).toISOString();
  const add = (f, ...o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, o.map(x => typeof x === 'string' ? x : JSON.stringify(x) + '\n').join('')); };
  const say = (id, ago, tokens, ...content) => ({ parentUuid: 'p', agentId: 'x', message: { id, role: 'assistant', content, usage: { output_tokens: tokens } }, type: 'assistant', uuid: id + content.length, timestamp: iso(ago) });
  const use = (id, name, input) => ({ type: 'tool_use', id, name, input }), got = (ago, text = 'ok') => ({ parentUuid: 'p', agentId: 'x', type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: text }] }, timestamp: iso(ago) });
  const wf = path.join(logs, 'wf_one'), journal = path.join(wf, 'journal.jsonl'), A = id => path.join(wf, `agent-${id}.jsonl`);
  fs.writeFileSync(planFile, JSON.stringify([{ label: 'map-code', title: 'Map the code', role: 'scout' }, { label: 'later', title: 'Later job', role: 'planner' }]));
  add(journal, { type: 'launched' }, { type: 'started', key: 'k', agentId: 'a1', label: 'map-code', phase: 'Map' }, { type: 'started', agentId: 'a2', label: 'fix-parser', phase: 'Build' }, { type: 'started', agentId: 'a3', label: 'halted', phase: 'Build' }, { type: 'started', agentId: 'a4', label: 'slow-build', phase: 'Build' }, { type: 'started', agentId: 'a5', label: 'gone', phase: 'Build' }, { type: 'failed', agentId: 'a2' });
  add(A('a1'), { parentUuid: null, type: 'attachment', timestamp: iso(5000) }, got(60, 'zebraprompt'), say('m1', 50, 100, { type: 'thinking', thinking: 'zebrathought' }), say('m1', 50, 100, use('t1', 'Read', { file_path: '/q/Parser.ts' })), say('m1', 50, 100, use('t2', 'Read', { file_path: '/q/Lexer.ts' })));
  add(A('a2'), got(40), say('n1', 30, 7, use('u1', 'Grep', {})));
  add(A('a3'), got(40), say('o1', 30, 7), { type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] }, timestamp: iso(20) });
  add(A('a4'), got(400), say('q1', 300, 7, use('u2', 'Bash', { command: 'make zebracommand' })));
  add(A('a5'), got(9000), say('r1', 8900, 7));
  writeJournal(home, ev(5, { a: 'cccccccccccc', ev: 'start', type: 'Explore' }));

  const off = await serve(t, home); assert.deepEqual((await off.state()).agents.map(a => a.title), ['Explore'], 'without the setting the logs are not read'); await off.stop();
  const { state } = await serve(t, home, { AGENT_HIVE_CLAUDE_LOGS: logs, AGENT_HIVE_PLAN: planFile }), one = (s, l) => s.agents.find(a => a.title === l);
  let s = await state(); assert.deepEqual(contractProblems(s), []);
  assert.deepEqual([one(s, 'Map the code')].map(a => [a.title, a.role, a.status, a.steps, a.tokens, a.now]), [['Map the code', 'scout', 'working', 2, 100, 'Reading Lexer.ts']]);
  assert.deepEqual([s.chats.length, one(s, 'Later job').chat === one(s, 'Map the code').chat, one(s, 'Later job').kind], [2, true, 'task']);
  assert.ok(Math.abs(Date.now() - one(s, 'Map the code').startedAt - 60000) < 9000, 'copied background lines do not set the start time');
  assert.deepEqual(['Fix parser', 'Halted', 'Slow build', 'Gone', 'Later job'].map(l => [one(s, l).status, one(s, l).role]), [['failed', 'builder'], ['failed', 'builder'], ['quiet', 'builder'], ['failed', 'builder'], ['waiting', 'planner']]);
  assert.equal(one(s, 'Slow build').now, 'Building'); assert.match(one(s, 'Gone').now, /never reported an end/);

  add(journal, '{"type":"result","agentId":"a1","result":{"file":"/deep/MAP-'); s = await state(); assert.equal(one(s, 'Map the code').status, 'working', 'half a result is not a finish');
  add(journal, 'ONE.md","summary":"**Found** 3 gaps in /deep/zebrafolder/x.md"}}\n'); s = await state();
  assert.deepEqual([one(s, 'Map the code').status, one(s, 'Map the code').doc, one(s, 'Map the code').found], ['done', 'MAP-ONE.md', 'Found 3 gaps in x.md']);
  add(path.join(logs, 'wf_two', 'journal.jsonl'), { type: 'started', agentId: 'c1', label: 'map-code', phase: 'Fix' }); add(path.join(logs, 'wf_two', 'agent-c1.jsonl'), got(1), say('z1', 0, 9));
  s = await state(); assert.deepEqual([one(s, 'Map the code').status, one(s, 'Map the code').tokens, s.agents.length], ['working', 9, 7], 'a job that runs again replaces its earlier run');
  assert.doesNotMatch(JSON.stringify(s), /zebra/);
  fs.renameSync(logs, logs + '-away'); s = await state(); assert.equal(s.stale, true); fs.renameSync(logs + '-away', logs);
});

test('an agent seen by hook and log is shown once, with its tokens', async t => {
  const home = folder(t), chat = path.join(home, 'x', 'chat-0001'), logs = path.join(chat, 'subagents', 'workflows', 'wf_x'); fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(chat + '.jsonl', '{"type":"custom-title","customTitle":"Release notes","sessionId":"x"}\n');
  fs.writeFileSync(path.join(logs, 'journal.jsonl'), JSON.stringify({ type: 'started', agentId: 'same1', label: 'read-docs' }) + '\n');
  fs.writeFileSync(path.join(logs, 'agent-same1.jsonl'), JSON.stringify({ type: 'assistant', uuid: 'u', timestamp: new Date().toISOString(), message: { id: 'm', usage: { output_tokens: 42 }, content: [] } }) + '\n');
  await hook(home, 'claude', claude('SubagentStart', { session_id: 'chat-0001', transcript_path: chat + '.jsonl', agent_id: 'same1', agent_type: 'worker' }));
  const s = await (await serve(t, home, { AGENT_HIVE_CLAUDE_LOGS: path.dirname(logs) })).state();
  assert.deepEqual(s.agents.map(a => [a.title, a.tokens]), [['Read docs', 42]]);
  assert.deepEqual(s.chats.map(c => [c.name, c.id === s.agents[0].chat]), [['Release notes', true]], 'and in its own chat');
});
