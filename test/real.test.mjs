// What the first runs with the real tools showed (Claude Code 2.1.354, Codex 0.177.3, Antigravity CLI 1.6.2).
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import { fromHook } from '../server/adapters.mjs'; import { look } from '../server/names.mjs'; import { Hive } from '../server/hive.mjs'; import { folder } from './support.mjs';
const NOW = Date.now(), put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof s === 'string' ? s : JSON.stringify(s)); };
function play(host, list, now = NOW) { const h = new Hive(); list.forEach(([p, ago], i) => { const e = fromHook(host, p, look(host, p)); if (e) h.apply({ v: 1, at: now - ago * 1000 + i, ...e }, now); }); return h.build({ now }); }

test('Codex puts the group of a tool in front of its name', () => {
  const p = { session_id: 's', turn_id: 't', cwd: '/w/shop', transcript_path: null, hook_event_name: 'PreToolUse', tool_use_id: 'c' };
  const e = fromHook('codex', { ...p, tool_name: 'collaborationspawn_agent', tool_input: { task_name: 'count_trees', message: 'SECRET' } }, {});
  assert.equal(e.now, 'Sending out an agent'); assert.equal(e.spawn[0].title, 'Count trees'); assert.doesNotMatch(JSON.stringify(e), /SECRET/);
  assert.equal(fromHook('codex', { ...p, tool_name: 'collaborationwait_agent', tool_input: {} }, {}).now, 'Waiting for something to finish');
});
test('a Claude chat first heard of through a helper has its name', t => {
  const dir = folder(t), file = path.join(dir, 'chat.jsonl'); put(file, '{"type":"ai-title","aiTitle":"Repair the login page"}\n');
  const s = play('claude', [[{ session_id: 's', cwd: '/w/shop', transcript_path: file, hook_event_name: 'PreToolUse', agent_id: 'a1', agent_type: 'Explore', tool_name: 'Grep', tool_input: {} }, 5]]);
  assert.equal(s.chats[0].name, 'Repair the login page');
  const bare = play('claude', [[{ session_id: 's', cwd: '/w/shop', transcript_path: path.join(dir, 'none.jsonl'), hook_event_name: 'PreToolUse', agent_id: 'a1', agent_type: 'Explore', tool_name: 'Grep', tool_input: {} }, 5]]);
  assert.equal(bare.chats[0].name, 'shop');
});
test('a turn that ended while helpers still run is not the turn of the person', () => {
  const p = { session_id: 's', cwd: '/w/shop' }, start = [[{ ...p, hook_event_name: 'UserPromptSubmit' }, 30], [{ ...p, hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'Explore' }, 20], [{ ...p, hook_event_name: 'Stop', background_tasks: [{ type: 'workflow' }] }, 10]];
  const c = play('claude', start).chats[0]; assert.deepEqual([c.status, c.now], ['working', 'Waiting for its helpers']);
  const d = play('claude', [...start, [{ ...p, hook_event_name: 'SubagentStop', agent_id: 'a1', agent_type: 'Explore' }, 5]]).chats[0]; assert.deepEqual([d.status, d.now], ['idle', 'Waiting for you']);
});
test('swarm workers of Antigravity run no hooks: they are read beside their main agent', t => {
  const app = folder(t), root = '11111111-1111-4111-8111-111111111111', w = n => `22222222-2222-4222-8222-22222222222${n}`, sys = id => path.join(app, 'brain', id, '.system_generated');
  const clock = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
  ['tree-line-counter', 'answer-checker'].forEach((name, i) => { put(path.join(sys(root), 'subagents', `${w(i)}.json`), { conversationId: w(i), state: 'SUBAGENT_STATE_ALIVE', subagentDescriptor: { typeName: 'worker', role: `Swarm Worker (${name})` } }); for (const n of [3, 5]) put(path.join(sys(w(i)), 'steps', String(n), 'output.txt'), 'SECRET-OUTPUT'); });
  const board = (...l) => put(path.join(sys(root), 'swarm', 'board.jsonl'), l.map((x, i) => JSON.stringify({ seq: i + 1, request_id: 'r', time: clock(Date.now()), ...x })).join('\n') + '\n');
  const p = { conversationId: root, transcriptPath: path.join(app, 'brain', root, '.system_generated', 'logs', 'transcript.jsonl'), workspacePaths: ['/w/shop'] };
  board({ agent: 'coordinator', kind: 'brief', text: '@tree-line-counter SECRET-BRIEF' }, { agent: 'coordinator', kind: 'brief', text: '@answer-checker SECRET-BRIEF' }, { agent: 'tree-line-counter', text: '@coordinator [done] trees.txt: 4 lines' });
  const later = Date.now() + 1000, run = ev => { const s = play('antigravity', [[{ ...p, hookEventName: 'PreInvocation' }, 0], ...ev], later); return Object.fromEntries(s.agents.map(a => [a.title, a])); };
  let a = run([]); assert.deepEqual(Object.keys(a).sort(), ['Answer checker', 'Tree line counter']);
  assert.equal(a['Tree line counter'].status, 'done'); assert.match(a['Tree line counter'].found, /4 lines/); assert.doesNotMatch(a['Tree line counter'].found, /coordinator|\[done\]/);
  assert.deepEqual([a['Answer checker'].status, a['Answer checker'].steps, a['Answer checker'].role], ['working', 2, 'tester']); assert.doesNotMatch(JSON.stringify(a), /SECRET/);
  board({ agent: 'tree-line-counter', text: '@coordinator [done] trees.txt: 4 lines' }, { agent: 'coordinator', kind: 'brief', text: '@tree-line-counter once more' });
  a = run([]); assert.equal(a['Tree line counter'].status, 'working');
  // the queen is done, nothing runs any more, and one worker never said that it was ready
  const stop = [{ ...p, hookEventName: 'Stop', fullyIdle: true }, -20];
  board({ agent: 'tree-line-counter', text: '@coordinator [done] trees.txt: 4 lines' });
  a = run([stop]); assert.equal(a['Tree line counter'].status, 'done'); assert.deepEqual([a['Answer checker'].status, a['Answer checker'].now], ['failed', 'Ended without a report'], 'no report, no success');
  board({ agent: 'tree-line-counter', text: '@coordinator [done] trees.txt: 4 lines' }, { agent: 'answer-checker', text: '@coordinator [done] all right' });
  a = run([stop, [{ ...p, hookEventName: 'PreInvocation' }, -30]]); assert.equal(a['Answer checker'].status, 'done', 'a report that came in late still counts');
});
