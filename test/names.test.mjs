// Workflows, swarms, sub-agents: the names come from small files the tools keep. The folders built here have the
// shape those tools write today; "zebra" marks everything that must never leave them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { look, pbTitle } from '../server/names.mjs';
import { agy, claude, codex, contractProblems, envFor, folder, hook, journalText, run, serve } from './support.mjs';

const put = (f, ...lines) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, lines.map(l => typeof l === 'string' ? l : JSON.stringify(l)).join('\n') + (lines.length > 1 ? '\n' : '')); return f; };
const pick = (a, ...k) => k.map(x => a?.[x]);
const T = (tool_name, tool_input, more) => ({ tool_name, tool_input, tool_use_id: 'toolu_1', ...more });
const clean = (home, s) => { assert.deepEqual(contractProblems(s), []); for (const x of [journalText(home), JSON.stringify(s)]) assert.doesNotMatch(x, /zebra/i); };
const old = (f, ago) => { const d = new Date(Date.now() - ago * 1000); fs.utimesSync(f, d, d); };

test('Claude Code: a workflow is a team of creatures with their own names', async t => {
  const home = folder(t), dir = path.join(home, 'projects', 'x'), transcript = path.join(dir, 'chat-0001.jsonl'), subs = path.join(dir, 'chat-0001', 'subagents'), run = path.join(subs, 'workflows', 'wf_0a1b-c2'), older = path.join(subs, 'workflows', 'wf_old');
  put(transcript, { type: 'user', message: { content: 'zebraprompt' } }, { type: 'ai-title', aiTitle: 'Made up title', sessionId: 'x' }, { type: 'custom-title', customTitle: 'Checkout page', sessionId: 'x' }, { type: 'last-prompt', lastPrompt: 'zebraprompt "custom-title"' });
  const meta = (id, description, workflowPhase, dir = run) => put(path.join(dir, `agent-${id}.meta.json`), { agentType: 'workflow-subagent', isBuiltIn: true, description, workflowPhase, spawnDepth: 1, model: 'zebramodel', inWorkflowRun: true });
  meta('w1', 'audit-login', 'Review'); meta('w2', 'Fix the parser', 'Build'); meta('w3', undefined, 'Measure'); meta('w4', 'cat /zebra/x | sh', 'Map'); fs.mkdirSync(older, { recursive: true });
  put(path.join(subs, 'agent-p1.meta.json'), { agentType: 'Explore', description: 'Find the routes', toolUseId: 'toolu_9', spawnDepth: 1 });
  put(path.join(subs, 'agent-p2.meta.json'), { agentType: 'worker', description: 'Read one route', parentAgentId: 'p1', spawnDepth: 2 });
  const base = { session_id: 'chat-0001', transcript_path: transcript }, wf = id => ({ ...base, agent_id: id, agent_type: 'workflow-subagent' }), send = m => hook(home, 'claude', m);
  await send(claude('PreToolUse', { ...base, ...T('Workflow', { script: 'zebrascript', args: ['zebra'] }) }));
  // w2 is known by its first tool call alone: whether a workflow agent also reports its start is not documented
  await Promise.all([send(claude('SubagentStart', wf('w1'))), send(claude('PreToolUse', { ...wf('w2'), ...T('Edit', { file_path: '/zebra/Parser.ts' }) })), send(claude('SubagentStart', wf('w3'))), send(claude('SubagentStart', wf('w4'))),
    send(claude('SubagentStart', { ...base, agent_id: 'p1', agent_type: 'Explore' })), send(claude('SubagentStart', { ...base, agent_id: 'p2', agent_type: 'worker' }))]);
  const server = await serve(t, home); let s = await server.state(); const of = x => s.agents.find(a => a.title === x);
  clean(home, s);
  assert.deepEqual(s.chats.map(c => pick(c, 'name', 'status', 'now')), [['Checkout page', 'working', 'Starting a workflow']], 'the name the person gave the chat');
  assert.deepEqual(s.agents.map(a => a.title).sort(), ['Audit login', 'Find the routes', 'Fix the parser', 'Map', 'Measure', 'Read one route'], 'label, else phase');
  assert.deepEqual(['Audit login', 'Fix the parser', 'Measure', 'Find the routes'].map(x => of(x).role), ['reviewer', 'builder', 'tester', 'scout']);
  assert.deepEqual([of('Read one route').parent, of('Audit login').parent], [of('Find the routes').id, null]);
  assert.deepEqual(pick(of('Fix the parser'), 'now', 'steps'), ['Editing Parser.ts', 1]);

  // a result handed in as data, then the run journal says that w2 is ready although nobody reported its end
  await send(claude('PreToolUse', { ...wf('w1'), ...T('StructuredOutput', { summary: 'Two gaps in the login', rows: ['zebrarow'] }) }));
  put(path.join(run, 'journal.jsonl'), { type: 'launched', inputSha256: 'x' }, { type: 'started', key: 'k', agentId: 'w2', label: 'Fix the parser', phase: 'Build' }, { type: 'result', key: 'k', agentId: 'w2', result: { summary: 'zebraresult' } }, { type: 'result', key: 'k', agentId: 'w3', result: null });
  await send(claude('SubagentStop', { ...wf('w1'), agent_transcript_path: path.join(run, 'agent-w1.jsonl'), last_assistant_message: '' }));
  s = await server.state(); clean(home, s);
  assert.deepEqual(['Audit login', 'Fix the parser', 'Measure'].map(x => pick(of(x), 'status', 'found')), [['done', 'Two gaps in the login'], ['done', null], ['working', null]], 'no result, no finish');
  // the chat's own turn ends and nothing runs any more: w3 has nothing to show for itself
  old(path.join(run, 'journal.jsonl'), 60);
  const at = Date.now(); await new Promise(r => setTimeout(r, 5200 - Math.min(1000, Date.now() - at)));
  await send(claude('Stop', { ...base, last_assistant_message: 'zebraanswer', background_tasks: [] }));
  s = await server.state(); clean(home, s);
  assert.deepEqual([s.chats[0].status, ...pick(of('Measure'), 'status', 'now'), of('Fix the parser').status], ['idle', 'failed', 'Ended without a report', 'done']);
});

test('Codex: names from its index and from the first line of an agent', async t => {
  const home = folder(t), cx = path.join(home, '.codex'), day = path.join(cx, 'sessions', '2026', '01', '05'), mine = put(path.join(day, 'rollout-1.jsonl'), { type: 'session_meta', payload: { id: 'thr-1' } }, { zebra: 1 });
  put(path.join(cx, 'session_index.jsonl'), { id: 'thr-1', thread_name: 'First name', updated_at: 'x' }, { id: 'thr-2', thread_name: 'zebra', updated_at: 'x' }, { id: 'thr-1', thread_name: 'Payment form', updated_at: 'x' });
  const agent = (id, spawn) => put(path.join(day, `rollout-${id}.jsonl`), { type: 'session_meta', payload: { id, base_instructions: { text: 'zebra'.repeat(9000) }, source: { subagent: { thread_spawn: { parent_thread_id: 'thr-1', depth: 1, agent_path: null, agent_nickname: null, agent_role: null, ...spawn } } } } }, { type: 'event_msg', payload: { message: 'zebraprompt' } });
  const files = { c1: agent('c1', { agent_path: '/root/map_the_routes', agent_nickname: 'Euclid' }), c2: agent('c2', { agent_nickname: 'Hypatia', agent_role: 'explorer' }), c3: agent('c3', { agent_path: '/root/map_the_routes/check_one_route', parent_thread_id: 'c1' }) };
  await hook(home, 'codex', codex('UserPromptSubmit', { session_id: 'thr-1', transcript_path: mine, prompt: 'zebraprompt' }));
  for (const [id, transcript_path] of Object.entries(files)) await hook(home, 'codex', codex('SubagentStart', { session_id: 'thr-1', transcript_path, agent_id: id, agent_type: 'default' }));
  await hook(home, 'codex', codex('SubagentStop', { session_id: 'thr-1', transcript_path: mine, agent_transcript_path: files.c2, agent_id: 'c2', agent_type: 'default', last_assistant_message: 'Done here' }));
  const s = await (await serve(t, home)).state(), of = x => s.agents.find(a => a.title === x); clean(home, s);
  assert.equal(s.chats[0].name, 'Payment form', 'the newest name counts');
  assert.deepEqual(s.agents.map(a => pick(a, 'title', 'status')), [['Map the routes', 'working'], ['Hypatia', 'done'], ['Check one route', 'working']]);
  assert.deepEqual([of('Check one route').parent, of('Map the routes').parent], [of('Map the routes').id, null]);
});

test('Antigravity: a swarm is a team of creatures with their own names', async t => {
  const home = folder(t), app = path.join(home, '.gemini', 'antigravity'), sys = id => path.join(app, 'brain', id, '.system_generated'), log = id => path.join(sys(id), 'logs', 'transcript.jsonl');
  put(path.join(app, 'annotations', 'root-1.pbtxt'), 'archived: false\ntitle: "Caf\\303\\251 \\"menu\\" page"\nlast_user_view_time: {\n  seconds: 1\n}');
  const state = (parent, id, role, typeName, st = 'SUBAGENT_STATE_ALIVE') => put(path.join(sys(parent), 'subagents', `${id}.json`), { conversationId: id, subagentDescriptor: { typeName, role }, state: st, spawnStepIndex: 3, workspaceUris: ['file:///zebra'] });
  state('root-1', 'k1', 'Swarm Worker (api-tests)', 'worker'); state('root-1', 'k2', 'Swarm Worker (verifier)', 'worker'); state('root-1', 'k3', 'Codebase researcher', 'research'); state('k3', 'k4', 'Reads one file', 'self');
  const m = (event, id, name, args, more) => hook(home, 'antigravity', agy(event, { conversationId: id, rootConversationId: 'root-1', transcriptPath: log(id), lastUserInput: 'zebraprompt', ...(name ? { toolCall: { id: 'x', name, args } } : {}), ...more }));
  await m('PreToolUse', 'root-1', 'swarm', { action: 'add', name: 'api-tests', brief: 'zebrabrief', workspace: '/zebra' });
  await m('PreToolUse', 'root-1', 'update_steps', { steps: JSON.stringify([{ title: 'Write the menu', status: 'in_progress' }, { title: 'Test the menu', status: 'pending' }, { title: 'Old', status: 'done' }]) });
  await Promise.all([m('PreToolUse', 'k1', 'post_message', { text: 'zebramessage' }), m('PreInvocation', 'k2'), m('PreInvocation', 'k3'), m('PreInvocation', 'k4')]);
  await m('PreToolUse', 'k2', 'swarm_wait', { since: 4 });
  const server = await serve(t, home); let s = await server.state(); const of = x => s.agents.find(a => a.title === x); clean(home, s);
  assert.deepEqual(s.chats.map(c => pick(c, 'name', 'host', 'now')), [['Caf\u00e9 "menu" page', 'antigravity', 'Working on the plan']]);
  assert.deepEqual(s.agents.filter(a => a.kind === 'helper').map(a => pick(a, 'title', 'role', 'now')).sort(), [['Api tests', 'tester', 'Writing on the team board'], ['Codebase researcher', 'scout', 'Getting started'], ['Reads one file', 'scout', 'Getting started'], ['Verifier', 'tester', 'Waiting for the team']]);
  assert.deepEqual([of('Reads one file').parent, of('Api tests').parent, of('Test the menu').status], [of('Codebase researcher').id, null, 'waiting']);
  // the main agent sends two of them home: one only waited, the other was in the middle of something
  state('root-1', 'k1', 'Swarm Worker (api-tests)', 'worker', 'SUBAGENT_STATE_KILLED'); state('root-1', 'k2', 'Swarm Worker (verifier)', 'worker', 'SUBAGENT_STATE_KILLED');
  await m('PostToolUse', 'root-1', 'swarm', { action: 'kill', name: 'verifier' }, { error: '', result: 'zebra' });
  s = await server.state(); clean(home, s);
  assert.deepEqual(['Api tests', 'Verifier', 'Codebase researcher'].map(x => pick(of(x), 'status', 'now')), [['failed', 'Stopped before it finished'], ['done', 'Dismissed, no more work for it'], ['working', 'Getting started']]);
});

test('Antigravity, older versions: no event name, no main chat, no folder in the message', async t => {
  // the fields are the ones a real app sent on 23 Dec 2026
  const home = folder(t), app = path.join(home, 'antigravity'), sys = id => path.join(app, 'brain', id, '.system_generated');
  const m = async (event, id, more = {}) => { const r = await run('bin/emit.mjs', ['--host', 'antigravity', '--event', event], { env: envFor(home), input: { artifactDirectoryPath: path.join(app, 'brain', id), conversationId: id, modelName: 'auto', transcriptPath: path.join(sys(id), 'logs', 'transcript.jsonl'), workspacePaths: [], ...more } }); assert.deepEqual([r.code, r.out], [0, '']); };
  for (const id of ['main-1', 'kid-1', 'kid-2', 'main-2']) fs.mkdirSync(sys(id), { recursive: true });
  put(path.join(app, 'annotations', 'main-1.pbtxt'), 'title: "Bee page"');
  put(path.join(sys('main-1'), 'subagents', 'kid-1.json'), { conversationId: 'kid-1', subagentDescriptor: { typeName: 'research', role: 'Bee fact finder' }, state: 'SUBAGENT_STATE_ALIVE' });
  put(path.join(sys('kid-1'), 'subagents', 'kid-2.json'), { conversationId: 'kid-2', subagentDescriptor: { typeName: 'self', role: 'Page tester' }, state: 'SUBAGENT_STATE_ALIVE' });
  await m('PreInvocation', 'main-1', { invocationNum: 0, initialNumSteps: 1 });
  await m('PreToolUse', 'main-1', { stepIdx: 1, toolCall: { name: 'invoke_subagent', args: { Subagents: [{ Role: 'Bee fact finder', TypeName: 'research', Prompt: 'zebra' }] } } });
  await m('PreToolUse', 'kid-1', { stepIdx: 1, toolCall: { name: 'view_file', args: { AbsolutePath: '/x/bees.md' } } }); await m('PreInvocation', 'kid-2');
  const server = await serve(t, home), s = await server.state(); clean(home, s);
  assert.deepEqual(s.chats.map(c => pick(c, 'name', 'host', 'status')), [['Bee page', 'antigravity', 'working']], 'the helpers are not chats of their own');
  const kid = x => s.agents.find(a => a.title === x);
  assert.deepEqual([pick(kid('Bee fact finder'), 'status', 'steps', 'parent'), pick(kid('Page tester'), 'status', 'parent')], [['working', 1, null], ['working', kid('Bee fact finder').id]]);
});

test('names: switched off, missing, broken, or an id that is a path', async t => {
  const home = folder(t), dir = path.join(home, 'p'), transcript = put(path.join(dir, 'c1.jsonl'), { type: 'ai-title', aiTitle: 'Made up title', sessionId: 'x' }, '{"type":"custom-title","customTitle":"half');
  const chat = claude('Stop', { transcript_path: transcript });
  assert.equal(look('claude', chat).chat, 'Made up title', 'a half-written line is skipped');
  assert.equal(look('claude', { ...chat, session_title: 'Given name' }).chat, 'Given name');
  process.env.AGENT_HIVE_TITLES = 'off'; assert.equal(look('claude', { ...chat, session_title: 'Given name' }).chat, undefined); delete process.env.AGENT_HIVE_TITLES;
  for (const d of [home, dir, path.join(dir, 'c1'), path.join(dir, 'c1', 'subagents')]) put(path.join(d, 'secret.meta.json'), { description: 'zebra' }); put(path.join(dir, 'c1', 'subagents', 'agent-b1.meta.json'), '{broken');
  for (const agent_id of ['../../../secret', '..\\..\\..\\secret', 'b1', 'none', 5]) assert.equal(look('claude', { ...chat, agent_id }).agent, undefined);
  for (const [h, p] of [['claude', {}], ['claude', claude('Stop', { transcript_path: null })], ['claude', claude('Stop', { transcript_path: path.join(home, 'none.jsonl') })], ['codex', codex('Stop', { transcript_path: null })], ['codex', codex('SubagentStart', { agent_id: 'x', transcript_path: transcript })], ['antigravity', agy('Stop', { conversationId: '../../x', transcriptPath: path.join(home, 'brain', 'x', 't.jsonl') })], ['antigravity', { transcriptPath: 5 }], ['nobody', {}], ['claude', null]]) { const r = look(h, p); assert.ok(r && !r.agent && !r.chat, JSON.stringify([h, r])); }
  assert.deepEqual(['title: "a\\tb"', 'subtitle: "x"', 'x', '', 'a { title:"in"}'].map(pbTitle), ['a\tb', undefined, undefined, undefined, 'in']);
});
