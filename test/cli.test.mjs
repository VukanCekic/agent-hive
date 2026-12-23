import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { envFor, folder, get, journalLines, run, serve, sleep } from './support.mjs';

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

test('start, status, event, open, stop', async t => {
  const home = folder(t), port = await freePort(), env = envFor(home, { AGENT_HIVE_PORT: String(port) }), hive = (...a) => run('bin/hive.mjs', a, { env });
  t.after(() => hive('stop'));
  let r = await hive('status'); assert.match(r.out, /Not running/); assert.match(r.out, /no tool has reported yet/);
  assert.match((await hive('stop')).out, /No hive is running/);
  r = await hive('start'); assert.deepEqual([r.code, r.err], [0, '']); assert.match(r.out, new RegExp(`http://localhost:${port}`));
  const pid = JSON.parse(fs.readFileSync(path.join(home, 'server.json'), 'utf8')).pid;
  assert.match((await hive('start')).out, /is running/); assert.match((await hive('open', '--no-browser')).out, new RegExp(`http://localhost:${port}`));
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'server.json'), 'utf8')).pid, pid, 'started only once');
  for (const a of [['chat', '--id', 'c1', '--folder', '/x/my-app', '--tool', 'My tool'], ['start', '--chat', 'c1', '--id', 'a1', '--title', 'Docs', '--role', 'scout'], ['step', '--id', 'a1', '--now', 'Reading Parser.ts'], ['done', '--id', 'a1', '--summary', 'All pages read, password=zebra1']]) { r = await hive('event', ...a); assert.deepEqual(r, { code: 0, out: '', err: '' }); }
  await sleep(560);                                      // the server may answer with what it read a moment ago
  const s = JSON.parse((await get(port, '/api/state')).body);
  assert.deepEqual(s.chats.map(c => [c.name, c.host, c.status]), [['my-app', 'other', 'working']]);
  assert.deepEqual(s.agents.map(a => [a.title, a.role, a.status, a.steps, a.found]), [['Docs', 'scout', 'done', 1, 'All pages read, [hidden]']]);
  r = await hive('status'); assert.match(r.out, /started by this command/); assert.match(r.out, /1 file, 1 KB/);
  assert.match((await hive('stop')).out, /has stopped/); assert.match((await hive('status')).out, /Not running/);
});

// On some versions of Windows the open log file keeps the empty folder until the hive stops, so only its contents are looked at.
test('the hive goes on when its notes are deleted, and stop says why it cannot help', async t => {
  const home = folder(t), port = await freePort(), env = envFor(home, { AGENT_HIVE_PORT: String(port) });
  assert.equal((await run('bin/hive.mjs', ['start'], { env })).code, 0);
  const { pid } = JSON.parse(fs.readFileSync(path.join(home, 'server.json'), 'utf8')); const end = async () => { try { process.kill(pid); for (;;) { process.kill(pid, 0); await sleep(50); } } catch { /* gone, and its files are free */ } };
  try {
    for (const n of ['server.json', 'journal']) fs.rmSync(path.join(home, n), { recursive: true, force: true });
    await sleep(1200); assert.equal((await get(port, '/api/state')).code, 200);
    const r = await run('bin/hive.mjs', ['stop'], { env }); assert.equal(r.code, 1); assert.match(r.err, /its folder was deleted/);
  } finally { await end(); }
});

test('stop leaves a hive alone that it did not start', async t => {
  const home = folder(t), server = await serve(t, home), env = envFor(home, { AGENT_HIVE_PORT: String(server.port) });
  // even when an old note names a process of somebody else
  fs.writeFileSync(path.join(home, 'server.json'), JSON.stringify({ instance: 'old', pid: process.pid, port: server.port }));
  const r = await run('bin/hive.mjs', ['stop'], { env }); assert.equal(r.code, 1); assert.match(r.err, /not started by this command/);
  assert.equal((await server.ask('/api/about')).code, 200);
  assert.match((await run('bin/hive.mjs', ['start'], { env })).out, /is running/);
});

test('says why the hive stays empty when a tool cannot find Node', async t => {
  const home = folder(t), look = async PATH => { const env = envFor(home, { AGENT_HIVE_PORT: String(await freePort()) }); delete env.Path; env.PATH = PATH; return (await run('bin/hive.mjs', ['status'], { env })).out; };
  assert.match(await look(home), /"node" is not on the PATH/); assert.doesNotMatch(await look([home, path.dirname(process.execPath)].join(path.delimiter)), /PATH/);
});

test('mistakes are explained', async t => {
  const home = folder(t), env = envFor(home), hive = (...a) => run('bin/hive.mjs', a, { env });
  for (const [args, want] of [[['event', 'start'], /--id is needed/], [['event', 'start', '--id', 'x', '--role', 'king'], /--role must be/], [['event', 'jump', '--id', 'x'], /chat, idle, start, step, done, failed/], [['event', 'start', '--nonsense'], /nonsense/], [['dance'], /Unknown command/]])
    { const r = await hive(...args); assert.equal(r.code, 2, args.join(' ')); assert.match(r.err, want); }
  assert.match((await hive()).out, /agent-hive open/); assert.equal(journalLines(home).length, 0);
});
