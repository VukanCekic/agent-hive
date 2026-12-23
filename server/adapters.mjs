// One small, neutral event out of each tool's own hook message. Whatever is not named here is dropped.
//
// Neutral events (journal lines). `s` = chat, `a` = agent the chat sent out (absent: the chat itself).
// Every event of the chat itself may carry { name?, folder? }, every event of an agent { type?, title?, role?, parent?, name?, folder? }.
// name and folder are always those of the chat. Events of the command line also carry { tool? }, the name of that tool.
//   session  a chat was opened
//   turn     the person wrote something                                 only the fact, never the text
//   start    a sent-out agent began
//   step     a tool call began              { k, now, doc?, open?, spawn?: [{ call?, title?, type? }], todo?: [{ t, title }], task? }
//   back     a tool call came back          { child?, call?, title?, stop?, lost? }
//   report   an agent handed in its report  { found }
//   done     an agent finished { found?, doc? }; a chat ended its turn { jobs? }: jobs = agents still running behind it
//   failed   the same, but without finishing            { why: stopped | error | limit }
//   rest     its turn ended, background work goes on
//   task     a to-do item was noted or is off the list  { t, title?, open, by? }
//   close    the chat was closed
// Any event may bring news about others: { ended?: [a] } a workflow has their result, { killed?: [a] } they were sent home.
// The main agent of a swarm also brings its workers, who report nothing themselves: { crew: [{ a, title, type, at, last, n, done?, found? }] }
import { shortId } from './journal.mjs';
import { isOff, cleanText, describeTool, docName, folderName, pickFound, prettyName, readable, roleFromWords, ROLES } from './words.mjs';

const SUMMARY = 280;
const summaries = () => !isOff('AGENT_HIVE_SUMMARIES');
const found = t => summaries() ? cleanText(t, SUMMARY) ?? undefined : undefined;
const title = t => readable(t, 60, false) ?? undefined;
const typeName = t => typeof t === 'string' && t ? prettyName(t) ?? undefined : undefined;
const folder = p => folderName(p) ?? undefined;
/** The tool's own names from names.mjs, cleaned like everything else. */
function named(e, side, id) {
  const some = l => l?.length ? l.slice(0, 400).map(id) : undefined, a = side.agent;
  if (!e.a) return { ...e, name: title(side.chat), ended: some(side.ended), killed: some(side.killed), crew: side.crew?.map(w => ({ a: id(w.id), title: typeName(w.name), type: typeName(w.type), at: w.at, last: w.last, n: w.steps, ...(w.done ? { done: w.done.at ?? w.last, found: found(w.done.text) } : {}) })) };
  if (!a) return { ...e, name: title(side.chat) };
  const words = title(a.title) ?? title(a.phase), type = e.type ?? typeName(a.type);
  return { ...e, type, name: title(side.chat), title: (words && /[-_]/.test(words) && !/\s/.test(words) ? typeName(words) : words) ?? typeName(a.nick), parent: a.parent ? id(a.parent) : undefined, ended: some(side.ended),
    role: roleFromWords(type) ?? roleFromWords(words) ?? roleFromWords(title(a.phase)) ?? undefined };
}
const un = v => { if (typeof v !== 'string' || !/^\s*["[{]/.test(v)) return v; try { return JSON.parse(v); } catch { return v; } };   // some arguments arrive as JSON inside a string
const parse = v => { if (typeof v !== 'string') return v && typeof v === 'object' ? v : {}; try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };

// These come back with a second event, so a long silence in between is known to be work.
const SLOW = /^(?:Bash|PowerShell|Monitor|Agent|Task|Workflow|WebFetch|WebSearch|AskUserQuestion|ExitPlanMode|spawn_agent|wait|wait_agent|run_command|search_web|swarm_wait|invoke_subagent|call_mcp_tool|manage_subagents|ask_question|generate_image|mcp_.*)$/;
const SPAWN = /^(?:Agent|Task|spawn_agent)$/;
const STOP = /^(?:TaskStop|KillShell|close_agent|interrupt_agent)$/;

/** Claude Code and Codex send the same family of messages. */
function claudeLike(p, host, side) {
  if (host === 'claude' && typeof p.turn_id === 'string') host = 'codex';            // Codex can load hooks written for Claude Code
  if (typeof p.session_id !== 'string' || !p.session_id) return null;
  if (p.agent_type === 'web-fetch') return null;                                     // a helper inside one tool call, without a start or an end
  const id = raw => shortId(host, raw), call = p.tool_use_id ? id(p.tool_use_id) : undefined, todoId = raw => id(`${p.session_id}\nto-do\n${raw}`);
  const e = named({ host, s: id(p.session_id), ...(p.agent_id ? { a: id(p.agent_id), type: typeName(p.agent_type) } : {}) }, side, id), here = { folder: folder(p.cwd) };
  const i = p.tool_input && typeof p.tool_input === 'object' ? p.tool_input : {}, tool = String(p.tool_name || '').replace(/^collaboration[._:/-]*(?=[a-z])/, '');       // Codex puts the group of a tool in front of its name
  switch (p.hook_event_name) {
    case 'SessionStart': return e.a ? null : { ...e, ev: 'session', ...here };
    case 'UserPromptSubmit': return e.a ? null : { ...e, ev: 'turn', ...here };
    case 'SessionEnd': return { ...e, ev: 'close' };
    case 'SubagentStart': return e.a ? { ...e, ev: 'start', ...here } : null;
    case 'SubagentStop': return e.a && p.agent_type !== '' ? { ...e, ev: 'done', found: found(p.last_assistant_message) } : null;   // an empty type is a helper of the tool itself
    case 'Stop': return { ...e, ev: 'done', jobs: jobs(p.background_tasks) };
    case 'StopFailure': return { ...e, ev: 'failed', why: 'error' };
    case 'Interrupt': return { ...e, ev: 'failed', why: 'stopped' };
    case 'TaskCreated': return p.task_id ? { host, s: e.s, by: e.a, ev: 'task', t: todoId(p.task_id), title: title(p.task_subject), open: true } : null;
    case 'TaskCompleted': return p.task_id ? { host, s: e.s, by: e.a, ev: 'task', t: todoId(p.task_id), open: false } : null;
    case 'PreToolUse': {
      if (tool === 'SubagentHandback' || tool === 'StructuredOutput') return e.a ? { ...e, ev: 'report', found: summaries() ? pickFound(i.message ?? i) ?? undefined : undefined } : null;
      const step = { ...e, ev: 'step', ...here, ...describeTool(tool, i), open: SLOW.test(tool) || undefined };
      if (SPAWN.test(tool)) step.spawn = [{ call, title: title(i.description) ?? typeName(i.task_name), type: typeName(i.subagent_type ?? i.agent_type) }];
      // the two tools that send their whole list each time, and the one that changes a single item
      const list = tool === 'TodoWrite' ? i.todos : tool === 'update_plan' ? i.plan : null;
      if (Array.isArray(list)) step.todo = todos(list, todoId);
      if (tool === 'TaskUpdate' && i.taskId && typeof i.status === 'string') step.task = { t: todoId(i.taskId), open: i.status === 'pending' };
      return step;
    }
    case 'PostToolUse': {
      const back = { ...e, ev: 'back' };
      if (SPAWN.test(tool)) { const r = parse(p.tool_response), child = r.agentId ?? r.agent_id; return { ...back, call, child: typeof child === 'string' ? id(child) : undefined, title: title(i.description) ?? typeName(i.task_name) }; }
      if (STOP.test(tool)) { const t = i.task_id ?? i.shell_id ?? i.target ?? i.id; if (typeof t === 'string') back.stop = [id(t)]; }
      return back;
    }
    case 'PostToolUseFailure': return { ...e, ev: 'back', ...(SPAWN.test(tool) ? { call, lost: p.is_interrupt === true ? 'stopped' : 'error' } : {}) };
  }
  return null;
}
// The open items of a to-do list. Their words become titles, so they pass the same cleaning.
const todos = (list, id) => list.slice(0, 60).filter(x => x?.status === 'pending').map(x => x.content ?? x.step ?? x.title).filter(x => typeof x === 'string').slice(0, 30).map(x => ({ t: id(x), title: readable(x, 60, false) ?? undefined }));
// How many agents still run behind the chat. Shells and monitors are not agents.
const jobs = list => Array.isArray(list) ? list.filter(t => !/^(?:shell|monitor|mcp task|cloud session)$/i.test(t?.type || '')).length : undefined;

const LIMIT = /^MAX_/;
function antigravity(p, side) {
  const host = 'antigravity', id = raw => shortId(host, raw), own = p.conversationId;
  if (typeof own !== 'string' || !own) return null;
  const root = typeof p.rootConversationId === 'string' && p.rootConversationId ? p.rootConversationId : own;
  const e = named({ host, s: id(root), ...(root !== own ? { a: id(own) } : {}) }, side, id), here = e.a ? {} : { folder: folder(p.cwd || p.workspacePaths?.[0]) };
  const call = p.toolCall && typeof p.toolCall === 'object' ? p.toolCall : {}, args = call.args && typeof call.args === 'object' ? call.args : {}, tool = String(call.name || '');
  switch (p.hookEventName) {
    case 'SessionStart': return e.a ? { ...e, ev: 'start' } : { ...e, ev: 'session', ...here };
    case 'PreInvocation': return e.a ? { ...e, ev: 'start' } : { ...e, ev: 'turn', ...here };        // the model is asked: something is going on
    case 'PreToolUse': {
      const step = { ...e, ev: 'step', ...here, ...describeTool(tool, args), open: SLOW.test(tool) || undefined };
      const subs = un(args.Subagents), steps = un(args.steps);
      if (tool === 'invoke_subagent') step.spawn = (Array.isArray(subs) ? subs : [args]).slice(0, 32).map(x => ({ title: title(x?.Role) ?? typeName(x?.TypeName) }));
      if (tool === 'swarm' && un(args.action) === 'add') step.spawn = [{ title: typeName(un(args.name)) }];
      if (tool === 'update_steps' && Array.isArray(steps)) step.todo = todos(steps, x => id(`${root}\nto-do\n${x}`));
      return step;
    }
    case 'PostToolUse': {
      const back = { ...e, ev: 'back' };
      if (tool === 'manage_subagents' && !p.error) {
        if (args.Action === 'kill' && Array.isArray(args.ConversationIds)) back.stop = args.ConversationIds.slice(0, 32).filter(x => typeof x === 'string').map(id);
        if (args.Action === 'kill_all') back.stop = 'all';
      }
      return back;
    }
    case 'Stop': {
      const why = String(p.terminationReason || '');
      if (why === 'ERROR' || p.error) return { ...e, ev: 'failed', why: 'error' };
      if (why === 'USER_CANCELED') return { ...e, ev: 'failed', why: 'stopped' };
      if (LIMIT.test(why)) return { ...e, ev: 'failed', why: 'limit' };
      return { ...e, ev: p.fullyIdle === false ? 'rest' : 'done' };
    }
  }
  return null;
}

/** A hook message from one of the known tools as a neutral event, or null when there is nothing to note. */
export function fromHook(host, payload, side = {}) {
  if (!payload || typeof payload !== 'object') return null;
  if (host === 'antigravity') return antigravity(payload, side);
  return host === 'claude' || host === 'codex' ? claudeLike(payload, host, side) : null;
}

const KINDS = { read: 'Reading', search: 'Searching the files', edit: 'Editing a file', run: 'Running a command', test: 'Running a check', web: 'Searching the web', plan: 'Working on the plan', wait: 'Waiting for something to finish', other: 'Working' };
export const HOSTS = ['claude', 'codex', 'antigravity', 'other'];

/** `agent-hive event ...`: the way in for every other tool. Throws a plain sentence when something is missing. */
export function fromCommand(verb, o) {
  const host = o.host ?? 'other';
  if (!HOSTS.includes(host)) throw new Error(`--host must be one of: ${HOSTS.join(', ')}`);
  if (!o.id) throw new Error('--id is needed: any text that is the same for every event of one agent');
  if (o.role && !ROLES.includes(o.role)) throw new Error(`--role must be one of: ${ROLES.join(', ')}`);
  if (o.kind && !Object.hasOwn(KINDS, o.kind)) throw new Error(`--kind must be one of: ${Object.keys(KINDS).join(', ')}`);
  const id = raw => shortId(host, raw), chat = { host, tool: readable(o.tool, 30) ?? undefined, s: id(o.id) };
  const e = { ...chat, s: id(o.chat ?? `no chat ${o.tool ?? ''}`), a: id(o.id), parent: o.parent ? id(o.parent) : undefined };
  const known = { title: title(o.title), role: o.role };
  switch (verb) {
    case 'chat': return { ...chat, ev: 'turn', name: known.title, folder: folder(o.folder) };
    case 'idle': return { ...chat, ev: 'done', name: known.title, folder: folder(o.folder) };
    case 'start': return { ...e, ev: 'start', ...known };
    case 'step': return { ...e, ev: 'step', ...known, k: o.kind ?? 'other', now: readable(o.now) ?? KINDS[o.kind ?? 'other'], doc: docName(o.doc) ?? undefined };
    case 'done': return { ...e, ev: 'done', ...known, found: found(o.summary), doc: docName(o.doc) ?? undefined };
    case 'failed': return { ...e, ev: 'failed', ...known, why: ['stopped', 'error', 'limit'].includes(o.why) ? o.why : 'error' };
  }
  throw new Error('event needs one of: chat, idle, start, step, done, failed');
}
