// The real hook script as the tools start it: a new process per message, JSON on stdin.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { agy, claude, codex, envFor, folder, hook, journalLines, journalText, ROOT, run, serve, writeJournal } from './support.mjs';

const json = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

test('nothing private reaches the journal or the page', async t => {
  const home = folder(t), P = 'zebraprompt', C = 'zebracommand', F = 'zebracontent', D = 'zebrafolder', K = 'zebrakey9', dir = `/home/${D}/work`;
  const base = { cwd: dir, transcript_path: `${dir}/t.jsonl`, session_id: `${D}-session`, scratchpad_dir: dir };
  const sub = { ...base, agent_id: `${D}-agent`, agent_type: 'Explore' };
  const summary = `Fixed the parser in ${dir}/src/Parser.ts. password=${K} and api_key: ${K}, token is ${K}1. Ran \`${C} --all\`.\n\`\`\`\n${F}\n\`\`\`\nMail zebrakey9@mail.example or https://user:${K}@site.example/${D}?k=${K}. sk-${K}abcdefghijkl`;
  const T = (tool_name, tool_input, more) => ({ tool_name, tool_input, tool_use_id: `${D}-call`, ...more });
  const messages = [
    ['claude', claude('SessionStart', { ...base, source: 'startup' })],
    ['claude', claude('PreToolUse', { ...base, ...T('Agent', { prompt: `${P} do it`, description: 'Check the parser', subagent_type: 'Explore' }) })],
    ['claude', claude('SubagentStart', sub)],
    ['claude', claude('PreToolUse', { ...sub, ...T('Bash', { command: `${C} --password ${K} ${dir}/x > /dev/null`, description: `Run ${C} --password ${K}` }) })],
    ['claude', claude('PreToolUse', { ...sub, ...T('Bash', { command: `curl -H "Authorization: Bearer ${K}" https://${D}.example` }) })],
    ['claude', claude('PostToolUse', { ...sub, ...T('Bash', { command: C }, { tool_response: { stdout: F, stderr: K } }) })],
    ['claude', claude('PostToolUseFailure', { ...sub, ...T('Bash', { command: C }, { error: `Exit code 1\n${F}` }) })],
    ['claude', claude('PreToolUse', { ...sub, ...T('Write', { file_path: `${dir}/src/Parser.ts`, content: F }) })],
    ['claude', claude('PreToolUse', { ...sub, ...T('Edit', { file_path: `C:\\${D}\\src\\Other.ts`, old_string: F, new_string: F }) })],
    ['claude', claude('PreToolUse', { ...sub, ...T('Read', { file_path: `${dir}/.env.${K}` }) })],
    ['claude', claude('PreToolUse', { ...sub, ...T('Grep', { pattern: F, path: dir }) })],
    ['claude', claude('PreToolUse', { ...sub, ...T('WebFetch', { url: `https://x.example/${K}`, prompt: P }) })],
    ['claude', claude('PreToolUse', { ...sub, ...T(`mcp__${D}__do`, { text: F }) })],
    ['claude', claude('PreToolUse', { ...sub, ...T('AskUserQuestion', { questions: [{ question: P }] }) })],
    ['claude', claude('PreToolUse', { ...sub, ...T('SubagentHandback', { message: summary }) })],
    ['claude', claude('SubagentStop', { ...sub, agent_transcript_path: `${dir}/a.jsonl`, last_assistant_message: summary, background_tasks: [{ id: D, type: 'shell', command: C, description: P }], session_crons: [{ id: D, prompt: P }] })],
    ['claude', claude('UserPromptSubmit', { ...base, prompt: P })],
    ['claude', claude('Stop', { ...base, last_assistant_message: summary, background_tasks: [{ id: D, type: 'shell', command: C, description: P }], session_crons: [{ id: D, prompt: P }] })],
    ['codex', codex('PreToolUse', { ...base, ...T('apply_patch', { command: `*** Begin Patch\n*** Update File: ${dir}/src/app.rs\n-${F}\n+${F}` }) })],
    ['codex', codex('PreToolUse', { ...base, ...T('spawn_agent', { message: P, task_name: 'map_routes', agent_type: 'explorer' }) })],
    ['codex', codex('PreToolUse', { ...base, ...T('update_plan', { explanation: P, plan: [{ step: `Tidy ${dir}/src/Parser.ts with password ${K}`, status: 'pending' }, { step: `${C} --all && x`, status: 'pending' }] }) })],
    ['claude', claude('TaskCreated', { ...base, task_id: '1', task_subject: `Tidy ${dir}/src/Lexer.ts`, task_description: P })],
    ['codex', codex('UserPromptSubmit', { ...base, prompt: P })],
    ['antigravity', agy('PreInvocation', { cwd: dir, conversationId: D, rootConversationId: D, lastUserInput: P })],
    ['codex', codex('Stop', { ...base, last_assistant_message: summary })],
    ['antigravity', agy('PreToolUse', { cwd: dir, workspacePaths: [dir], transcriptPath: dir, artifactDirectoryPath: dir, conversationId: D, rootConversationId: D, lastUserInput: P, toolCall: { id: D, name: 'run_command', args: { CommandLine: `${C} ${K}` } } })],
    ['antigravity', agy('PreToolUse', { conversationId: D, rootConversationId: D, lastUserInput: P, toolCall: { id: D, name: 'invoke_subagent', args: { Subagents: [{ Prompt: P, Role: 'Researcher', TypeName: 'research' }] } } })],
    ['antigravity', agy('PostToolUse', { conversationId: D, rootConversationId: D, lastUserInput: P, toolCall: { id: D, name: 'run_command', args: { CommandLine: C } }, result: F, error: `${K} ${F}` })],
    ['antigravity', agy('Stop', { conversationId: D, rootConversationId: D, lastUserInput: P, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, error: '' })],
  ];
  // sent at once to save time, except the end of the helper: on a busy computer it could overtake its own steps
  const last = messages.findIndex(([, m]) => m.hook_event_name === 'SubagentStop'), sent = await Promise.all(messages.map(([host, m], i) => i === last ? null : hook(home, host, m)));
  const answers = sent.with(last, await hook(home, ...messages[last]));
  assert.ok(answers.every(a => a.code === 0 && a.err === ''), 'every hook ends well and quietly');
  for (const a of answers) assert.equal(a.out, '', 'silence is the only answer that can never hold up a tool');
  const lines = journalLines(home), text = journalText(home), allowed = new Set(['v', 'at', 'host', 's', 'a', 'type', 'ev', 'title', 'k', 'now', 'doc', 'open', 'spawn', 'call', 'child', 'stop', 'lost', 'why', 'found', 'jobs', 'folder', 'todo', 'task', 't', 'name', 'role', 'parent', 'ended', 'killed', 'by']);
  assert.ok(lines.length >= 24, `${lines.length} lines`);
  for (const l of lines) for (const k of Object.keys(l)) assert.ok(allowed.has(k), `unknown field ${k}`);
  assert.match(text, /Fixed the parser in Parser\.ts/); assert.match(text, /"title":"Tidy Lexer\.ts"/); assert.match(text, /"folder":"work"/); assert.match(text, /Writing Parser\.ts/); assert.match(text, /Editing app\.rs/);
  const server = await serve(t, home), page = JSON.stringify(await server.state());
  assert.match(page, /Fixed the parser/);
  for (const [name, where] of [['journal', text], ['page', page]]) for (const word of [P, C, F, D, K, 'Authorization', 'transcript', '/home', '"sk-', ' sk-', 'mail.example'])
    assert.ok(!where.includes(word), `${word} found in the ${name}: ${where.slice(Math.max(0, where.indexOf(word) - 60), where.indexOf(word) + 60)}`);
});

test('summaries can be switched off', async t => {
  const home = folder(t), sub = { agent_id: 'a1', agent_type: 'worker' };
  await hook(home, 'claude', claude('SubagentStart', sub), { AGENT_HIVE_SUMMARIES: 'off' });
  await hook(home, 'claude', claude('SubagentStop', { ...sub, last_assistant_message: 'Something written' }), { AGENT_HIVE_SUMMARIES: 'off' });
  assert.equal(journalLines(home).length, 2); assert.ok(!journalText(home).includes('Something'));
});

test('forty hooks at the same moment leave a clean journal, without a server', async t => {
  const home = folder(t), N = 40;
  const all = await Promise.all(Array.from({ length: N }, (_, i) => hook(home, 'claude', claude('SubagentStop', { agent_id: `a${i}`, agent_type: 'worker', last_assistant_message: `Report ${i} ` + 'long text '.repeat(40) }))));
  assert.ok(all.every(a => a.code === 0 && !a.out && !a.err));
  const lines = journalLines(home);
  assert.equal(lines.length, N); assert.equal(new Set(lines.map(l => l.a)).size, N);
  assert.deepEqual(lines.map(l => +/Report (\d+)/.exec(l.found)[1]).sort((a, b) => a - b), Array.from({ length: N }, (_, i) => i));
});

test('whatever comes in, the hook stays out of the way', async t => {
  const home = folder(t);
  const inputs = ['', 'not json', '{"half":', '[]', 'null', '{"session_id":{}}', Buffer.from([0xff, 0xfe, 0]), '\ufeff' + JSON.stringify(claude('SubagentStart', { agent_id: 'bom', agent_type: 'x' })), JSON.stringify(claude('PreToolUse', { tool_name: 'Write', tool_input: { file_path: '/a/b.ts', content: 'x'.repeat(6_000_000) } }))];
  const out = await Promise.all([...inputs.map(i => hook(home, 'claude', i)), hook(home, 'nobody', claude('Stop')), hook(home, 'antigravity', 'not json')]);
  assert.ok(out.every(a => a.code === 0 && a.err === ''), JSON.stringify(out.map(o => [o.code, o.err])));
  assert.equal(out.at(-1).out, ''); assert.equal(journalLines(home).length, 2);
  // a data folder that cannot be written
  const file = path.join(home, 'in-the-way'); fs.writeFileSync(file, 'x');
  assert.deepEqual(await hook(file, 'claude', claude('Stop')), { code: 0, out: '', err: '' });
  // a caller that never closes stdin
  const c = spawn(process.execPath, [path.join(ROOT, 'bin/emit.mjs'), '--host', 'claude'], { env: envFor(home), stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  assert.equal(await new Promise(r => c.on('exit', r)), 0);
});

test('old journals are deleted, other files are not', async t => {
  const home = folder(t), old = Date.now() - 9 * 86400000;
  writeJournal(home, { at: old, host: 'claude', s: 's', ev: 'session' });
  fs.writeFileSync(path.join(home, 'journal', 'notes.txt'), 'mine');
  await hook(home, 'claude', claude('SessionStart'));
  const left = fs.readdirSync(path.join(home, 'journal')).sort();
  assert.equal(left.length, 2); assert.ok(left.includes('notes.txt')); assert.ok(!left.some(n => n.startsWith(new Date(old).toISOString().slice(0, 10))));
});

const COMMANDS = {
  'hooks/hooks.json': 'node "${CLAUDE_PLUGIN_ROOT}/bin/emit.mjs" --host claude; exit 0',
  'hooks/codex.json': 'node "${PLUGIN_ROOT}/bin/emit.mjs" --host codex ; exit 0 # & exit 0',
  'hooks.json': 'node ./bin/emit.mjs --host antigravity --event PreInvocation || exit 0',
};
test('the hook files say exactly what each tool expects', () => {
  // Claude Code: hooks/hooks.json is loaded by itself, so the manifest must not name it
  assert.equal(json('.claude-plugin/plugin.json').hooks, undefined);
  const cc = json('hooks/hooks.json').hooks;
  assert.deepEqual(Object.keys(cc).sort(), ['Interrupt', 'PostToolUse', 'PostToolUseFailure', 'PreToolUse', 'SessionEnd', 'SessionStart', 'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop', 'TaskCompleted', 'TaskCreated'], 'nothing that would hand over the prompts of the person');
  // Codex: its manifest points to its own file, so it never reads the one for Claude Code
  assert.equal(json('.codex-plugin/plugin.json').hooks, './hooks/codex.json');
  const cx = json('hooks/codex.json').hooks;
  assert.deepEqual(Object.keys(cx).sort(), ['Interrupt', 'PostToolUse', 'PreToolUse', 'SessionEnd', 'SessionStart', 'Stop', 'SubagentStart', 'SubagentStop'], 'the same for Codex');
  for (const [f, hooks] of [['hooks/hooks.json', cc], ['hooks/codex.json', cx]]) for (const h of Object.values(hooks).flat().flatMap(g => g.hooks)) assert.deepEqual([h.type, h.command, h.args], ['command', COMMANDS[f], undefined]);
  for (const hooks of [cc, cx]) for (const e of ['PreToolUse', 'PostToolUse', 'SubagentStart']) assert.equal(hooks[e][0].hooks[0].async, true, `${e} never makes the agent wait`);
  // Antigravity: named groups in hooks.json at the root, flat lists for events without a matcher, relative paths
  const ag = json('hooks.json')['agent-hive'];
  assert.deepEqual(Object.keys(ag).sort(), ['PostToolUse', 'PreInvocation', 'PreToolUse', 'SessionStart', 'Stop']);
  for (const e of ['SessionStart', 'PreInvocation', 'Stop']) assert.equal(ag[e][0].command, COMMANDS['hooks.json'].replace('PreInvocation', e));
  for (const e of ['PreToolUse', 'PostToolUse']) assert.equal(ag[e][0].hooks[0].command, COMMANDS['hooks.json'].replace('PreInvocation', e));
  assert.ok(!fs.existsSync(path.join(ROOT, 'plugin.json')), 'a plugin.json at the root would mean something else to every tool');
  for (const f of ['.claude-plugin', '.codex-plugin', '.antigravity-plugin']) { const m = json(`${f}/plugin.json`); assert.deepEqual([m.name, m.version], ['agent-hive', json('package.json').version]); }
  for (const f of ['.claude-plugin/marketplace.json', '.agents/plugins/marketplace.json']) assert.deepEqual([json(f).name, json(f).plugins.map(p => p.name)], ['agent-hive', ['agent-hive']]);
  const skill = fs.readFileSync(path.join(ROOT, 'skills/hive/SKILL.md'), 'utf8');
  assert.match(skill, /^---\r?\nname: hive\r?\ndescription: .{20,1000}\r?\n---/);
});

test('every matcher that waits for an answer also gets one', async () => {
  const { fromHook } = await import('../server/adapters.mjs');
  const post = new RegExp(json('hooks/hooks.json').hooks.PostToolUse[0].matcher), ag = new RegExp(`^(?:${json('hooks.json')['agent-hive'].PostToolUse[0].matcher})$`);
  for (const n of ['Bash', 'PowerShell', 'Monitor', 'Agent', 'Task', 'Workflow', 'WebFetch', 'WebSearch', 'AskUserQuestion', 'ExitPlanMode', 'mcp__a__b', 'Read', 'Edit', 'Grep']) assert.equal(!!fromHook('claude', claude('PreToolUse', { tool_name: n, tool_input: {} })).open, post.test(n), n);
  const cx = new RegExp(json('hooks/codex.json').hooks.PostToolUse[0].matcher);
  for (const n of ['Bash', 'spawn_agent', 'wait', 'wait_agent', 'mcp__a__b', 'apply_patch', 'update_plan', 'view_image']) assert.equal(!!fromHook('codex', codex('PreToolUse', { tool_name: n, tool_input: {} })).open, cx.test(n), n);
  for (const n of ['run_command', 'search_web', 'invoke_subagent', 'manage_subagents', 'call_mcp_tool', 'mcp_a_b', 'ask_question', 'generate_image', 'read_file', 'edit_file']) assert.equal(!!fromHook('antigravity', agy('PreToolUse', { toolCall: { name: n, args: {} } })).open, ag.test(n), n);
});

test('the shell commands run in every shell a tool may use, and are silent without Node', async t => {
  const win = process.platform === 'win32', has = (f, a) => { const r = spawnSync(f, a, { windowsHide: true }); return !r.error && r.status === 0; };
  const gitBash = win && ['C:\\Program Files\\Git\\bin\\bash.exe', process.env.CLAUDE_CODE_GIT_BASH_PATH].find(f => f && fs.existsSync(f));
  const shells = {
    sh: win ? gitBash && [gitBash, c => ['-c', c]] : ['sh', c => ['-c', c]],
    powershell: win && has('powershell.exe', ['-NoProfile', '-Command', 'exit 0']) && ['powershell.exe', c => ['-NoProfile', '-Command', c]],
    cmd: win && ['cmd.exe', c => ['/d', '/s', '/c', `"${c}"`], { windowsVerbatimArguments: true }],
  };
  // which shell each tool may pick, from its documentation (and for Codex from its source)
  const uses = { 'hooks/hooks.json': ['sh', 'powershell'], 'hooks/codex.json': ['sh', 'powershell', 'cmd'], 'hooks.json': ['sh', 'cmd'] };
  const message = { 'hooks/hooks.json': claude('SubagentStart', { agent_id: 'c', agent_type: 'worker' }), 'hooks/codex.json': codex('SubagentStart', { agent_id: 'c', agent_type: 'worker' }), 'hooks.json': agy('PreInvocation') };
  const jobs = [];
  for (const [f, names] of Object.entries(uses)) for (const n of names) if (shells[n]) for (const node of [true, false]) jobs.push((async () => {
    const home = folder(t), [exe, args, opt] = shells[n];
    const cmd = (node ? COMMANDS[f] : COMMANDS[f].replace(/^node/, 'no-such-program')).replace(/\$\{(?:CLAUDE_)?PLUGIN_ROOT\}/, path.resolve(ROOT));
    const r = await new Promise(ok => { const p = spawn(exe, args(cmd), { cwd: ROOT, env: envFor(home), windowsHide: true, ...opt }); let out = ''; p.stdout.on('data', x => { out += x; }); p.on('close', code => ok([code, out.trim()])); p.stdin.on('error', () => {}); p.stdin.end(JSON.stringify(message[f])); });
    assert.deepEqual([r, journalLines(home).length], [[0, ''], node ? 1 : 0], `${f} in ${n}, Node ${node ? 'present' : 'missing'}`);
  })());
  await Promise.all(jobs); assert.ok(jobs.length >= 6);
});

test('no other data than its own folder is touched', async t => {
  const home = folder(t), before = fs.readdirSync(ROOT).sort();
  const r = await run('bin/emit.mjs', ['--host', 'claude'], { env: envFor(home), input: claude('SubagentStart', { agent_id: 'a', agent_type: 'b' }), cwd: home });
  assert.equal(r.code, 0); assert.deepEqual(fs.readdirSync(home), ['journal']); assert.deepEqual(fs.readdirSync(ROOT).sort(), before);
});
