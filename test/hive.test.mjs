// The rules of the hive, with made-up time. Messages follow the tools' own documentation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromCommand, fromHook } from '../server/adapters.mjs';
import { ASLEEP_MS, Hive, LOST_MS, LOST_OPEN_MS, readPlan, SHOW_MS } from '../server/hive.mjs';
import { agy, claude, codex, contractProblems } from './support.mjs';

const MIN = 60000, T0 = Date.UTC(2026, 0, 5, 9, 0, 0);
/** Feeds hook messages at given seconds and returns the state at a given second. */
function play(host, list, hive = new Hive()) {
  for (const [sec, msg] of list) { const e = fromHook(host, msg); if (e) hive.apply({ v: 1, at: T0 + sec * 1000, ...e }, T0 + sec * 1000); }
  return { hive, at: (sec, o) => { const s = hive.build({ now: T0 + sec * 1000, ...o }); assert.deepEqual(contractProblems(s), []); return s; } };
}
const subs = s => s.agents.filter(a => a.kind === 'helper'), chat = s => s.chats[0];
const pick = (a, ...k) => k.map(x => a?.[x]);
const tool = (tool_name, tool_input, more = {}) => ({ tool_name, tool_input, tool_use_id: more.id ?? 'toolu_1', ...more });

test('Claude Code: an agent from start to finish', () => {
  const sub = { agent_id: 'agent-abc123', agent_type: 'Explore' };
  const p = play('claude', [
    [0, claude('SessionStart', { source: 'startup', model: 'some-model' })],
    [1, claude('PreToolUse', tool('Agent', { prompt: 'Find all API endpoints in the code', description: 'Find API endpoints', subagent_type: 'Explore' }))],
    [2, claude('SubagentStart', sub)],
    [3, claude('PostToolUse', tool('Agent', { description: 'Find API endpoints' }, { tool_response: { status: 'async_launched', agentId: 'agent-abc123' } }))],
    [4, claude('PreToolUse', { ...sub, ...tool('Grep', { pattern: 'app.get' }) })],
    [9, claude('PreToolUse', { ...sub, ...tool('Read', { file_path: '/home/user/my-project/src/Parser.ts' }) })],
  ]);
  let s = p.at(10), a = subs(s)[0];
  assert.deepEqual(pick(a, 'title', 'chat', 'parent', 'role', 'status', 'steps', 'tokens', 'now', 'found', 'endedAt'), ['Find API endpoints', chat(s).id, null, 'scout', 'working', 2, null, 'Reading Parser.ts', null, null]);
  assert.deepEqual([s.chats.length, ...pick(chat(s), 'name', 'host', 'status', 'steps', 'now', 'tokens')], [1, 'my-project', 'claude', 'working', 1, 'Sending out an agent', null]);
  assert.equal(p.at(9 + 119).agents.find(x => x.id === a.id).status, 'working');
  assert.equal(p.at(9 + 121).agents.find(x => x.id === a.id).status, 'quiet');
  play('claude', [[20, claude('SubagentStop', { ...sub, stop_hook_active: false, last_assistant_message: 'Analysis complete. Found 3 potential issues in src/Parser.ts', background_tasks: [], session_crons: [] })]], p.hive);
  s = p.at(21);
  assert.deepEqual(pick(subs(s)[0], 'id', 'status', 'now', 'found', 'endedAt'), [a.id, 'done', 'Finished', 'Analysis complete. Found 3 potential issues in Parser.ts', T0 + 20000]);
  assert.deepEqual(pick(s.events[0], 'type', 'text'), ['finished', 'Find API endpoints finished']);
  // it is spoken to again later: the same agent goes on
  play('claude', [[60, claude('SubagentStart', sub)]], p.hive);
  assert.deepEqual(pick(subs(p.at(61))[0], 'id', 'status', 'found'), [a.id, 'working', null]);
});

test('a chat without helpers is the queen at work, waiting, closed', () => {
  for (const [host, m] of [['claude', claude], ['codex', codex]]) {
    const p = play(host, [[0, m('SessionStart', { source: 'startup' })]]), folder = host === 'claude' ? 'my-project' : 'workspace', c = chat(p.at(1));
    assert.deepEqual(pick(c, 'name', 'host', 'status', 'now', 'steps', 'startedAt'), [folder, host, 'idle', 'Waiting for you', 0, T0]);
    const look = (sec, ...k) => { const s = p.at(sec), x = chat(s); assert.deepEqual([x.id, s.agents.length, s.events.length], [c.id, 0, 0], 'a chat is never one of its own creatures'); return pick(x, ...k); }, more = (...l) => play(host, l, p.hive);
    more([2, m('UserPromptSubmit', { prompt: 'zebra: please refactor' })]);
    assert.deepEqual(look(3, 'status', 'now'), ['working', 'Getting started'], 'at work from the message on');
    more([5, m('PreToolUse', tool(host === 'claude' ? 'Edit' : 'apply_patch', { file_path: '/a/b.ts', command: '*** Update File: a/b.ts' }))]);
    assert.deepEqual(look(6, 'status', 'now', 'steps'), ['working', 'Editing b.ts', 1]);
    assert.equal(look(5 + 121, 'status')[0], 'quiet');
    more([130, m('Stop', { last_assistant_message: 'zebra done.' })]);
    assert.deepEqual(look(131, 'status', 'now', 'lastActivityAt'), ['idle', 'Waiting for you', T0 + 130000]);
    assert.equal(look(130 + ASLEEP_MS / 1000 - 5, 'status')[0], 'idle', 'it may wait for hours');
    more([200, m('UserPromptSubmit', { prompt: 'zebra' })], [201, m('Interrupt', { source: 'user' })]);
    assert.deepEqual(look(202, 'status', 'now'), ['idle', 'Stopped, waiting for you']);
    more([210, m('UserPromptSubmit', { prompt: 'zebra' })], [211, m('PreToolUse', tool('Read', {}))], [220, m('SessionEnd', { reason: 'other' })]);
    assert.deepEqual(look(221, 'status', 'now'), ['done', 'Closed']);
    more([300, m('SessionStart', { source: 'resume' })]);
    assert.equal(look(301, 'status')[0], 'idle', 'opened again: the same chat');
    assert.doesNotMatch(JSON.stringify([p.at(301), [...p.hive.chats.values()].map(x => ({ ...x, tasks: [] }))]), /zebra/, 'neither the message nor the answer is kept');
  }
});

test('a chat that goes silent is done in the end, not at work for ever', () => {
  let p = play('claude', [[0, claude('UserPromptSubmit')], [1, claude('Stop')]]);
  assert.deepEqual(pick(chat(p.at(ASLEEP_MS / 1000 + 2)), 'status', 'now'), ['done', 'No sign of life for a long time']);
  p = play('claude', [[0, claude('UserPromptSubmit')], [1, claude('PreToolUse', tool('Read', {}))]]);
  assert.deepEqual(pick(chat(p.at(LOST_MS / 1000 + 2)), 'status', 'now'), ['done', 'No sign of life for a long time']);
  // silent, but its agent is not
  play('claude', [[LOST_MS / 1000, claude('PreToolUse', { agent_id: 'a1', agent_type: 'worker', ...tool('Read', {}) })]], p.hive);
  assert.equal(chat(p.at(LOST_MS / 1000 + 2)).status, 'quiet');
  p = play('claude', [[0, claude('SessionStart')], [5, claude('SessionEnd', { reason: 'clear' })]]);
  assert.equal(p.at(6).chats.length, 0, 'opened and closed without a word: nothing to show');
  p = play('claude', [[0, claude('UserPromptSubmit')], [2, claude('StopFailure', { error: 'rate_limit', last_assistant_message: 'API Error: Rate limit reached' })]]);
  assert.deepEqual(pick(chat(p.at(3)), 'status', 'now'), ['idle', 'Stopped by an error, waiting for you']);
  p = play('claude', [[0, claude('UserPromptSubmit')]]); assert.equal(p.at(24 * 3600 - 5).chats.length, 1); assert.equal(p.at(24 * 3600 + 5).chats.length, 0, 'nothing older than a day');
});

test('Claude Code and Codex: nobody reports the beginning of a turn, the first step shows it', () => {
  for (const [host, m] of [['claude', claude], ['codex', codex]]) {
    const p = play(host, [[0, m('SessionStart', { source: 'startup' })]]), is = (sec, ...want) => { const c = chat(p.at(sec)); assert.deepEqual([c.status, c.now, c.steps], want); };
    is(1, 'idle', 'Waiting for you', 0);
    play(host, [[20, m('PreToolUse', tool('Read', {}))]], p.hive); is(21, 'working', 'Reading a file', 1);
    play(host, [[30, m('Stop')]], p.hive); is(31, 'idle', 'Waiting for you', 1);
    play(host, [[60, m('PreToolUse', tool('Read', {}))]], p.hive); is(61, 'working', 'Reading a file', 2);
    const talk = play(host, [[0, m('SessionStart', { source: 'startup' })], [9, m('Stop')], [20, m('SessionEnd', { reason: 'other' })]]); assert.equal(chat(talk.at(21)).status, 'done', 'a chat with answers but no steps was a chat too');
    assert.equal(play(host, [[0, m('SessionStart', { source: 'startup' })], [20, m('SessionEnd', { reason: 'other' })]]).at(21).chats.length, 0, 'opened and closed without a word');
  }
});
test('the name of a chat: its own title, else its folder, else its tool', () => {
  const name = cwd => chat(play('claude', [[0, claude('UserPromptSubmit', { cwd })]]).at(1)).name;
  for (const [cwd, want] of [['C:\\work\\deep\\my-app', 'my-app'], ['/srv/code/shop_2', 'shop_2'], ['/home/sam', 'Claude chat'], ['C:\\Users\\sam', 'Claude chat'], ['/', 'Claude chat'], ['C:\\', 'Claude chat'], ['/x/my-secret-keys', 'Claude chat'], ['/x/9f8e7d6c5b4a39281706', 'Claude chat'], [undefined, 'Claude chat'], [5, 'Claude chat']]) assert.equal(name(cwd), want, String(cwd));
  const p = play('claude', [[0, claude('UserPromptSubmit')], [60, claude('UserPromptSubmit', { session_id: 'second' })]]), names = p.at(61).chats.map(c => c.name);
  assert.equal(names[1], 'my-project'); assert.match(names[0], /^my-project \d\d:\d\d$/, 'two in the same folder can be told apart');
  play('claude', [[70, claude('SessionEnd')]], p.hive); assert.deepEqual(p.at(71).chats.map(c => c.name).sort(), [...names].sort(), 'and keep their names');
  const titled = (t, host = 'claude', m = claude) => { const hive = new Hive(); hive.apply({ v: 1, at: T0, ...fromHook(host, m('UserPromptSubmit'), { chat: t }) }, T0); return chat(hive.build({ now: T0 + 1 })).name; };
  assert.equal(titled('Checkout page'), 'Checkout page'); assert.equal(titled('Checkout page', 'codex', codex), 'Checkout page');
  assert.equal(titled('Use password=zebra9 in /home/sam/x'), 'my-project', 'a title that holds something private is not used'); assert.equal(titled('x'.repeat(20) + ' word'.repeat(30)).length <= 60, true);
});

test('many chats: last active first, twelve at most, every creature in its own', () => {
  const p = play('claude', []);
  for (let i = 0; i < 15; i++) play('claude', [[i, claude('UserPromptSubmit', { session_id: 's' + i, cwd: '/x/app' + i })], [i + 0.5, claude('SubagentStart', { session_id: 's' + i, agent_id: 'a' + i, agent_type: 'worker' })]], p.hive);
  let s = p.at(20); assert.deepEqual([s.chats.length, s.agents.length, s.chats[0].name], [12, 12, 'app14']);
  play('claude', [[21, claude('PreToolUse', { session_id: 's0', agent_id: 'a0', agent_type: 'worker', ...tool('Read', {}) })]], p.hive);
  s = p.at(22); assert.equal(s.chats[0].name, 'app0', 'the work of an agent counts for its chat'); assert.equal(s.agents.filter(x => x.chat === s.chats[0].id).length, 1);
});

test('open to-do items wait, and simply go away when they are taken up or done', () => {
  const open = s => s.agents.filter(a => a.kind === 'task').map(a => a.title);
  const p = play('claude', [[0, claude('UserPromptSubmit')], [1, claude('TaskCreated', { task_id: '1', task_subject: 'Implement user authentication', task_description: 'zebra' })], [2, claude('TaskCreated', { task_id: '2', task_subject: 'Review the login flow' })], [3, claude('TaskCreated', { task_id: '3', task_subject: 'Something' })]]);
  let s = p.at(4), t = s.agents.find(a => a.kind === 'task');
  assert.deepEqual(open(s), ['Implement user authentication', 'Review the login flow', 'Something']);
  assert.deepEqual(pick(t, 'status', 'role', 'chat', 'parent', 'startedAt', 'steps', 'tokens', 'now'), ['waiting', 'builder', chat(s).id, null, null, 0, null, 'Not started yet']);
  assert.deepEqual(s.agents.filter(a => a.kind === 'task').map(a => a.role), ['builder', 'reviewer', 'worker']); assert.doesNotMatch(JSON.stringify(s), /zebra/);
  play('claude', [[5, claude('PreToolUse', tool('TaskUpdate', { taskId: '1', status: 'in_progress' }))], [6, claude('TaskCompleted', { task_id: '2', task_subject: 'Review the login flow' })]], p.hive);
  s = p.at(7); assert.deepEqual(open(s), ['Something']); assert.deepEqual([s.agents.length, s.events.length], [1, 0], 'nothing pretends to have finished');
  play('claude', [[8, claude('PreToolUse', tool('TaskUpdate', { taskId: '1', status: 'pending' }))], [9, claude('PreToolUse', tool('TaskUpdate', { taskId: '3', status: 'deleted' }))]], p.hive);
  assert.deepEqual(open(p.at(10)), ['Implement user authentication'], 'put back on the list');
  play('claude', [[11, claude('SessionEnd')]], p.hive); assert.deepEqual(open(p.at(12)), [], 'a closed chat has nothing open');
  // the tools that send their whole list every time
  for (const [host, m, name, list] of [['claude', claude, 'TodoWrite', x => ({ todos: x.map(([content, status]) => ({ content, status, activeForm: content })) })], ['codex', codex, 'update_plan', x => ({ plan: x.map(([step, status]) => ({ step, status })) })]]) {
    const q = play(host, [[0, m('PreToolUse', tool(name, list([['Read the code', 'in_progress'], ['Write the fix', 'pending'], ['Run the tests', 'pending']])))]]);
    assert.deepEqual(open(q.at(1)), ['Write the fix', 'Run the tests']); const [first] = q.at(1).agents.filter(a => a.title === 'Run the tests');
    play(host, [[2, m('PreToolUse', tool(name, list([['Read the code', 'completed'], ['Write the fix', 'in_progress'], ['Run the tests', 'pending']])))]], q.hive);
    assert.deepEqual(q.at(3).agents.filter(a => a.kind === 'task'), [first], 'the same item stays the same');
  }
  // the list of an agent is its own, and goes with it
  const list = (...l) => tool('TodoWrite', { todos: l.map(content => ({ content, status: 'pending', activeForm: content })) }), sub = { agent_id: 'a1', agent_type: 'worker' };
  const q = play('claude', [[0, claude('PreToolUse', list('Plan the release'))], [1, claude('SubagentStart', sub)], [2, claude('PreToolUse', { ...sub, ...list('Read the notes') })]]), [w] = subs(q.at(3));
  assert.deepEqual(q.at(3).agents.filter(a => a.kind === 'task').map(a => [a.title, a.parent]), [['Plan the release', null], ['Read the notes', w.id]]);
  play('claude', [[4, claude('SubagentStop', { ...sub, last_assistant_message: 'ok' })]], q.hive); assert.deepEqual(open(q.at(5)), ['Plan the release']);
});

test('Claude Code: which title belongs to whom is never guessed', () => {
  const start = (id, sec) => [sec, claude('SubagentStart', { agent_id: id, agent_type: 'general-purpose' })];
  const send = (sec, id, description) => [sec, claude('PreToolUse', tool('Agent', { description, subagent_type: 'general-purpose', prompt: 'x' }, { id }))];
  const p = play('claude', [send(1, 't1', 'Write the docs'), send(1.1, 't2', 'Measure the start time'), start('a1', 2), start('a2', 2.1)]);
  assert.deepEqual(subs(p.at(3)).map(a => a.title), ['General purpose', 'General purpose'], 'two at once: not known yet');
  play('claude', [[4, claude('PostToolUse', tool('Agent', {}, { id: 't2', tool_response: { status: 'async_launched', agentId: 'a1' } }))]], p.hive);
  assert.deepEqual(subs(p.at(5)).map(a => [a.title, a.role]), [['Measure the start time', 'tester'], ['Write the docs', 'builder']], 'one is certain, so the other is too');
  play('claude', [send(60, 't3', 'Look around'), start('a3', 61)], p.hive);
  assert.equal(subs(p.at(62)).at(-1).title, 'Look around', 'one at a time is certain at once');
  // the launch answer can arrive before the start
  const q = play('claude', [send(1, 't1', 'One'), send(1, 't2', 'Two'), [2, claude('PostToolUse', tool('Agent', {}, { id: 't1', tool_response: '{"agentId":"b1"}' }))], start('b1', 2.1)]);
  assert.equal(subs(q.at(3))[0].title, 'One');
});

test('Claude Code: failed, stopped, helpers of the tool itself', () => {
  const p = play('claude', [
    [1, claude('PreToolUse', tool('Agent', { description: 'Break something', subagent_type: 'worker' }, { id: 't1' }))], [2, claude('SubagentStart', { agent_id: 'a1', agent_type: 'worker' })],
    [3, claude('PostToolUseFailure', tool('Agent', { description: 'Break something' }, { id: 't1', error: 'Exit code 1\nsecret detail', is_interrupt: false }))],
    [4, claude('SubagentStart', { agent_id: 'a2', agent_type: 'worker' })], [5, claude('PostToolUse', tool('TaskStop', { task_id: 'a2' }))], [6, claude('SubagentStop', { agent_id: 'a2', agent_type: 'worker', last_assistant_message: 'half' })],
    [7, claude('SubagentStop', { agent_id: 'helper', agent_type: '', last_assistant_message: 'x' })], [7, claude('SubagentStop', { agent_id: 'helper2', agent_type: 'main-agent', last_assistant_message: 'x' })],
    [8, claude('PreToolUse', { agent_id: 'wf', agent_type: 'web-fetch', ...tool('WebFetch', { url: 'https://x.example' }) })],
    [9, claude('SubagentStart', { agent_id: 'a3', agent_type: 'worker' })], [10, claude('PreToolUse', { agent_id: 'a3', agent_type: 'worker', ...tool('SubagentHandback', { message: 'The **report** itself' }) })], [11, claude('SubagentStop', { agent_id: 'a3', agent_type: 'worker', last_assistant_message: 'Bye' })],
  ]);
  const s = p.at(12);
  assert.deepEqual(subs(s).map(a => [a.status, a.now, a.found]), [['failed', 'Stopped by an error', null], ['failed', 'Stopped before it finished', null], ['done', 'Finished', 'The report itself']]);
  assert.ok(s.events.some(e => e.type === 'failed' && e.text === 'Break something failed'));
});

test('agents that never report an end are not left working, and never become a success', () => {
  const sub = { agent_id: 'a1', agent_type: 'worker' }, begin = [[0, claude('SubagentStart', sub)], [1, claude('PreToolUse', { ...sub, ...tool('Read', { file_path: '/a/b.ts' }) })]];
  let p = play('claude', begin);
  assert.equal(p.at(LOST_MS / 1000).agents[0].status, 'quiet'); assert.deepEqual(pick(chat(p.at(2)), 'status', 'now', 'steps'), ['idle', null, null], 'nothing is claimed about a main agent nobody heard of');
  assert.deepEqual(pick(p.at(LOST_MS / 1000 + 2).agents[0], 'status', 'now', 'endedAt'), ['failed', 'No sign of life, it never reported an end', T0 + 1000]);
  play('claude', [[LOST_MS / 1000 + 60, claude('PreToolUse', { ...sub, ...tool('Read', {}) })]], p.hive);
  assert.equal(p.at(LOST_MS / 1000 + 61).agents[0].status, 'working', 'it was alive after all');
  // a long command is given more time
  p = play('claude', [...begin, [2, claude('PreToolUse', { ...sub, ...tool('Bash', { command: 'make' }) })]]);
  assert.equal(p.at(LOST_MS / 1000 + 60).agents[0].status, 'quiet');
  assert.equal(p.at(LOST_OPEN_MS / 1000 + 60).agents[0].status, 'failed');
  // the window was closed
  p = play('claude', [...begin, [5, claude('SessionEnd', { reason: 'other' })]]);
  assert.deepEqual(pick(p.at(6).agents[0], 'status', 'now'), ['failed', 'Its chat closed before it finished']);
  // the session finished its turn and says that nothing runs behind it any more
  p = play('claude', [...begin, [60, claude('Stop', { background_tasks: [{ id: 'x', type: 'subagent', status: 'running' }] })]]);
  assert.equal(p.at(61).agents[0].status, 'working');
  p = play('claude', [...begin, [60, claude('Stop', { background_tasks: [{ id: 'x', type: 'shell', status: 'running', command: 'tail -f x' }] })]]);
  assert.deepEqual(pick(p.at(61).agents[0], 'status', 'now'), ['failed', 'Ended without a report']);
  assert.equal(p.at((SHOW_MS + 5 * MIN) / 1000).agents.length, 0, 'old ones leave the page');
});

test('late and mixed-up reports do not wake an ended agent', () => {
  const sub = { agent_id: 'a1', agent_type: 'worker' };
  const p = play('claude', [[0, claude('SubagentStart', sub)], [10, claude('SubagentStop', { ...sub, last_assistant_message: 'ok' })], [9.5, claude('PreToolUse', { ...sub, ...tool('Read', {}) })], [11, claude('PostToolUse', { ...sub, ...tool('Bash', {}) })]]);
  assert.deepEqual(pick(p.at(12).agents[0], 'status', 'steps'), ['done', 1]);
});

test('Codex: session, agents, patches', () => {
  const sub = { agent_id: 'child-1', agent_type: 'explorer' };
  const p = play('codex', [
    [0, codex('SessionStart', { source: 'startup' })],
    [1, codex('PreToolUse', tool('apply_patch', { command: '*** Begin Patch\n*** Update File: src/app.rs\n-old\n+new\n*** End Patch' }))],
    [2, codex('PreToolUse', tool('spawn_agent', { task_name: 'map_the_routes', message: 'long prompt', agent_type: 'explorer' }))], [3, codex('SubagentStart', sub)],
    [4, codex('PreToolUse', { ...sub, ...tool('Bash', { command: 'rg route src' }) })], [5, codex('PostToolUse', { ...sub, ...tool('Bash', { command: 'rg route src' }, { tool_response: 'lots of output' }) })],
  ]);
  let s = p.at(6);
  assert.deepEqual(pick(chat(s), 'name', 'host', 'status', 'steps', 'now'), ['workspace', 'codex', 'working', 2, 'Sending out an agent']);
  assert.deepEqual(s.agents.map(a => pick(a, 'title', 'role', 'status', 'steps', 'now')), [['Map the routes', 'scout', 'working', 1, 'Searching the files']]);
  play('codex', [[8, codex('SubagentStop', { ...sub, last_assistant_message: null, agent_transcript_path: null, stop_hook_active: false })], [9, codex('Stop', { last_assistant_message: 'All routes are listed.', stop_hook_active: false })]], p.hive);
  s = p.at(10);
  assert.deepEqual([chat(s).status, s.agents[0].status, s.agents[0].found], ['idle', 'done', null]);
  assert.equal(fromHook('claude', codex('PreToolUse', tool('Bash', {}))).host, 'codex', 'Codex running the other hook file is still Codex');
  // stopped by its parent
  const q = play('codex', [[1, codex('SubagentStart', sub)], [2, codex('PostToolUse', tool('close_agent', { target: 'child-1' }, { tool_response: '{}' }))], [3, codex('SessionEnd', { reason: 'other' })]]);
  assert.equal(subs(q.at(4))[0].now, 'Stopped before it finished');
});

test('Antigravity: conversations below a conversation are agents', () => {
  const call = (name, args, more = {}) => ({ toolCall: { id: 'toolu_01', name, args }, stepIdx: 1, ...more }), child = { conversationId: 'child-1' };
  const p = play('antigravity', [
    [0, agy('SessionStart')], [1, agy('PreToolUse', call('run_command', { CommandLine: 'npm test', WaitMsBeforeAsync: 5000 }))], [2, agy('PostToolUse', call('run_command', { CommandLine: 'npm test' }, { result: 'output', error: '' }))],
    [3, agy('PreToolUse', call('invoke_subagent', { Subagents: [{ Prompt: 'long prompt', Role: 'Codebase researcher', TypeName: 'research' }] }))],
    [5, agy('PreToolUse', { ...child, ...call('read_file', { Path: '/workspace/project/README.md' }) })],
  ]);
  const s = p.at(6);
  assert.deepEqual(pick(chat(s), 'name', 'host', 'status', 'steps', 'now'), ['project', 'antigravity', 'working', 2, 'Sending out an agent']);
  assert.deepEqual(s.agents.map(a => pick(a, 'title', 'role', 'parent', 'status', 'steps', 'now')), [['Codebase researcher', 'scout', null, 'working', 1, 'Reading README.md']]);
  const stop = o => agy('Stop', { executionNum: 0, terminationReason: 'NO_TOOL_CALL', error: '', fullyIdle: true, continuationActive: false, ...o });
  play('antigravity', [[7, stop({ ...child })], [8, stop({ fullyIdle: false })]], p.hive);
  assert.deepEqual([pick(chat(p.at(9)), 'status', 'now'), pick(p.at(9).agents[0], 'status', 'now', 'found')], [['working', 'Waiting for background work'], ['done', 'Finished', null]]);
  play('antigravity', [[10, stop({})]], p.hive);
  assert.equal(chat(p.at(11)).status, 'idle');
  play('antigravity', [[20, agy('PreInvocation', { invocationNum: 0, initialNumSteps: 10 })]], p.hive);
  assert.deepEqual(pick(chat(p.at(21)), 'status', 'now'), ['working', 'Getting started'], 'the next message wakes it at once');
  for (const [reason, now] of [['ERROR', 'Stopped by an error, waiting for you'], ['USER_CANCELED', 'Stopped, waiting for you'], ['MAX_INVOCATIONS', 'Stopped at a limit, waiting for you']]) {
    const q = play('antigravity', [[1, agy('PreToolUse', call('edit_file', { Path: '/a/b.ts' }))], [2, stop({ terminationReason: reason })]]);
    assert.deepEqual(pick(chat(q.at(3)), 'status', 'now'), ['idle', now]);
    const c = play('antigravity', [[1, agy('PreToolUse', { ...child, ...call('edit_file', { Path: '/a/b.ts' }) })], [2, stop({ ...child, terminationReason: reason })]]);
    assert.equal(c.at(3).agents[0].status, 'failed', 'a sent-out agent that ends like this has failed');
  }
  const k = play('antigravity', [[1, agy('PreToolUse', { ...child, ...call('read_file', {}) })], [2, agy('PostToolUse', call('manage_subagents', { Action: 'kill', ConversationIds: ['child-1'] }, { error: '' }))]]);
  assert.equal(k.at(3).agents.find(a => a.now === 'Stopped before it finished')?.status, 'failed');
  const { rootConversationId, ...old } = agy('PreToolUse', call('read_file', {}));
  assert.equal(play('antigravity', [[1, old]]).at(2).chats.length, 1, 'older versions without the root id still show the chat');
});

test('any other tool, through the event command', () => {
  const hive = new Hive(), go = (sec, verb, o) => hive.apply({ v: 1, at: T0 + sec * 1000, ...fromCommand(verb, o) }, T0 + sec * 1000), at = sec => { const s = hive.build({ now: T0 + sec * 1000 }); assert.deepEqual(contractProblems(s), []); return s; };
  go(0, 'start', { id: 'a1', title: 'Docs', role: 'scout', tool: 'My tool' }); go(1, 'step', { id: 'a1', now: 'Reading Parser.ts', kind: 'read' });
  assert.deepEqual([at(2).chats.length, pick(chat(at(2)), 'name', 'host', 'tool', 'status', 'now'), pick(at(2).agents[0], 'title', 'role', 'status', 'now')], [1, ['My tool chat', 'other', 'My tool', 'idle', null], ['Docs', 'scout', 'working', 'Reading Parser.ts']]);
  go(2, 'chat', { id: 'c1', folder: '/x/my-app', tool: 'My tool' }); go(2.5, 'start', { id: 'a3', title: 'Third', chat: 'c1' }); go(2.6, 'start', { id: 'a4', title: 'Fourth', chat: 'c1', parent: 'a3' }); go(2.7, 'step', { id: 'a4' });
  let s = at(2.8); const c1 = chat(s), of = t => s.agents.find(a => a.title === t);
  assert.deepEqual([s.chats.length, pick(c1, 'name', 'status'), of('Third').chat, of('Third').parent, of('Fourth').parent, of('Fourth').steps], [2, ['my-app', 'working'], c1.id, null, of('Third').id, 1]);
  go(2.8, 'step', { id: 'c1', now: 'Reading a file' }); go(2.9, 'idle', { id: 'c1' }); assert.deepEqual(pick(chat(at(2.95)), 'status', 'steps'), ['idle', 1]);
  go(3, 'chat', { id: 'c1', title: 'Checkout page' }); assert.deepEqual(pick(chat(at(3.1)), 'name', 'status'), ['Checkout page', 'working']);
  go(3.2, 'done', { id: 'c1' }); s = at(3.3); assert.deepEqual([pick(chat(s), 'status', 'now'), of('Third').now], [['done', 'Closed'], 'Its chat closed before it finished']);
  go(4, 'done', { id: 'a1', summary: 'Nine pages checked', doc: '/x/REPORT.md' }); go(5, 'failed', { id: 'a2', title: 'Second', why: 'limit' });
  s = at(6); assert.deepEqual([of('Docs'), of('Second')].map(a => [a.status, a.found, a.doc]), [['done', 'Nine pages checked', 'REPORT.md'], ['failed', null, null]]);
  for (const [verb, o] of [['start', {}], ['start', { id: 'x', role: 'king' }], ['step', { id: 'x', kind: 'dance' }], ['start', { id: 'x', host: 'nobody' }], ['jump', { id: 'x' }]]) assert.throws(() => fromCommand(verb, o));
});

test('a role is chosen once and stays', () => {
  const sub = { agent_id: 'a1', agent_type: 'general-purpose' }, seen = [];
  const p = play('claude', [[0, claude('SubagentStart', sub)]]);
  for (let i = 1; i <= 40; i++) { play('claude', [[i, claude('PreToolUse', { ...sub, ...tool(i < 16 ? 'Read' : i % 2 ? 'Edit' : 'Bash', { file_path: '/a/b.ts', command: 'npm test' }) })]], p.hive); seen.push(p.at(i).agents[0].role); }
  assert.deepEqual([...new Set(seen)], ['worker', 'scout'], 'unknown first, then one decision');
  play('claude', [[41, claude('SubagentStop', { ...sub, last_assistant_message: 'ok' })], [50, claude('SubagentStart', sub)], [51, claude('PreToolUse', { ...sub, ...tool('Edit', {}) })]], p.hive);
  assert.equal(p.at(52).agents[0].role, 'scout');
});

test('the plan file: waiting jobs hatch into the agent that carries their name', () => {
  const plan = readPlan(JSON.stringify([{ label: 'docs', title: 'Write the docs', role: 'builder' }, { label: 'speed', title: 'Measure speed' }, { nonsense: 1 }, { label: 'docs', title: 'Twice' }]));
  assert.equal(plan.length, 2); assert.throws(() => readPlan('{"a":1}'));
  const p = play('claude', []), row = (s, t) => s.agents.filter(a => a.title === t);
  let s = p.at(0, { plan });
  assert.deepEqual(s.agents.map(a => pick(a, 'title', 'status', 'role', 'now', 'tokens')), [['Write the docs', 'waiting', 'builder', 'Not started yet', null], ['Measure speed', 'waiting', 'tester', 'Not started yet', null]]);
  assert.deepEqual(s.chats.map(c => pick(c, 'name', 'status', 'now')), [['Planned work', 'idle', null]]);
  const egg = s.agents[0].id, launch = (sec, id) => [[sec, claude('PreToolUse', tool('Agent', { description: 'Write the docs' }, { id }))], [sec + 1, claude('SubagentStart', { agent_id: 'a' + id, agent_type: 'worker' })]];
  play('claude', launch(1, 't1'), p.hive); play('claude', [[2.5, claude('UserPromptSubmit', { session_id: 'newer' })]], p.hive);
  s = p.at(3, { plan });
  assert.deepEqual(row(s, 'Write the docs').map(a => pick(a, 'id', 'status', 'role')), [[egg, 'working', 'builder']]);
  assert.deepEqual([row(s, 'Measure speed')[0].chat, s.chats.length], [row(s, 'Write the docs')[0].chat, 2], 'the rest waits in the chat that works on the plan');
  play('claude', [[4, claude('SubagentStop', { agent_id: 'at1', agent_type: 'worker' })], ...launch(200, 't2')], p.hive);
  assert.deepEqual(row(p.at(202, { plan }), 'Write the docs').map(a => a.status), ['working'], 'a second run takes the place of the first');
});

test('reading the same events again gives the same answer', () => {
  const list = [];
  for (let i = 0; i < 60; i++) { const sub = { agent_id: 'a' + i % 7, agent_type: ['Explore', 'worker'][i % 2] }; list.push([i, claude(i < 7 ? 'SubagentStart' : i % 13 === 0 ? 'SubagentStop' : 'PreToolUse', { ...sub, ...tool('Read', { file_path: '/a/f' + i + '.ts' }), last_assistant_message: 'n' + i })]); }
  assert.deepEqual(play('claude', list).at(90), play('claude', list).at(90));
});

test('several tools at once, and nonsense', () => {
  const p = play('claude', [[0, claude('PreToolUse', tool('Read', {}))]]);
  play('codex', [[1, codex('PreToolUse', tool('Bash', { command: 'ls' }))]], p.hive); play('antigravity', [[2, agy('PreToolUse', { toolCall: { name: 'read_file', args: {} } })]], p.hive);
  assert.deepEqual(p.at(3).chats.map(c => pick(c, 'host', 'status')), [['antigravity', 'working'], ['codex', 'working'], ['claude', 'working']]);
  for (const e of [null, 5, {}, { at: T0, ev: 'step' }, { at: 'x', host: 'claude', s: 's', ev: 'step' }, { at: T0 + 1e12, host: 'claude', s: 's', ev: 'step' }, { at: T0, host: 'constructor', s: 's', ev: 'step' }, { at: T0, host: 'claude', s: 's', ev: 'unheard' }]) p.hive.apply(e, T0);
  for (const m of [null, 'x', 5, [], {}, { hook_event_name: 'PreToolUse' }, { session_id: 5 }, claude('Unheard')]) for (const h of ['claude', 'codex', 'antigravity', 'nobody', undefined]) assert.equal(fromHook(h, m), null);
  p.at(4);
  const many = new Hive(); for (let i = 0; i < 500; i++) many.apply({ at: T0 + i, host: 'claude', s: 's', a: 'a' + i, ev: 'start' }, T0 + 1000);
  assert.equal(many.build({ now: T0 + 2000 }).agents.length, 400);
});
