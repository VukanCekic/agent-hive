// Names the tools keep for themselves: the title of a chat, the job of an agent, who sent it, and which jobs
// have handed in a result. The hooks do not carry these, but each tool stores them in small files next to
// the transcript whose path it gives to the hook. Read only, the parts that can hold them (usually a few kilobytes, at most 8 MB), and nothing else is taken from there:
//   Claude Code   <chat>.jsonl                                     lines "custom-title" and "ai-title"
//                 <chat>/subagents/agent-<id>.meta.json            description, agentType, parentAgentId
//                 <chat>/subagents/workflows/wf_*/agent-<id>.meta.json      the same and workflowPhase
//                 <chat>/subagents/workflows/wf_*/journal.jsonl    which agents of a workflow have a result
//   Codex         session_index.jsonl                              thread_name
//                 the first line of an agent's own session file    agent_path, agent_nickname, parent_thread_id
//   Antigravity   annotations/<chat>.pbtxt                         title
//                 brain/<chat>/.system_generated/subagents/<id>.json        role, typeName, state
//                 brain/<worker>/.system_generated/steps                    how many steps, and when the last one was
//                 brain/<chat>/.system_generated/swarm/board.jsonl          a worker's own post marked [done]
// These layouts belong to the tools and may change. When something is missing, the hive simply knows less.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isOff } from './words.mjs';

const ID = /^[\w-]{1,100}$/;
const text = v => typeof v === 'string' && v.trim() ? v : undefined;
const json = s => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : null; } catch { return null; } };
const readJson = f => { try { return fs.statSync(f).size < 1 << 18 ? json(fs.readFileSync(f, 'utf8')) : null; } catch { return null; } };
const list = d => { try { return fs.readdirSync(d); } catch { return []; } };
const changed = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const real = p => typeof p === 'string' && p ? p.replace(/^~(?=[\\/])/, () => os.homedir()) : null;
const titles = () => !isOff('AGENT_HIVE_TITLES');

/** Up to `max` bytes from the start or the end of a file. */
function part(file, max, end) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size, n = Math.min(size, max), b = Buffer.alloc(n);
    return b.toString('utf8', 0, fs.readSync(fd, b, 0, n, end ? size - n : 0));
  } catch { return ''; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* closed already */ } }
}
const lastLine = (s, test) => { const l = s.split('\n'); for (let i = l.length - 1; i >= 0; i--) if (test(l[i])) { const o = json(l[i]); if (o) return o; } return null; };

// ---------- Claude Code ----------

/** The title a person gave the chat, else the one the tool made up for it. */
export function claudeTitle(transcript) {
  const s = part(transcript, 1 << 17, true);
  return text(lastLine(s, l => l.startsWith('{"type":"custom-title"'))?.customTitle) ?? text(lastLine(s, l => l.startsWith('{"type":"ai-title"'))?.aiTitle);
}
const runs = dir => list(dir).filter(n => /^wf_[\w-]+$/.test(n)).map(n => path.join(dir, n));
/** The agents of one workflow run that have handed in a result. */
function results(run) {
  const file = path.join(run, 'journal.jsonl');
  return part(file, 1 << 23, false).split('\n').filter(l => l.startsWith('{"type":"result"') && l.endsWith('}') && !l.includes('"result":null')).map(l => /"agentId":"([\w-]{1,100})"/.exec(l.slice(0, 600))?.[1]).filter(Boolean).slice(-400);
}
function claude(p) {
  const transcript = real(p.transcript_path); if (!transcript?.endsWith('.jsonl')) return {};
  const subs = path.join(transcript.slice(0, -6), 'subagents'), flows = path.join(subs, 'workflows'), now = Date.now();
  if (!p.agent_id) {
    const done = ['Stop', 'UserPromptSubmit'].includes(p.hook_event_name) ? runs(flows).filter(r => now - changed(path.join(r, 'journal.jsonl')) < 6 * 3600e3).flatMap(results) : [];
    return { chat: titles() ? text(p.session_title) ?? claudeTitle(transcript) : undefined, ended: done };
  }
  if (!ID.test(p.agent_id)) return {};
  const chat = titles() ? text(p.session_title) ?? claudeTitle(transcript) : undefined, name = `agent-${p.agent_id}.meta.json`;
  let m = readJson(path.join(subs, name)), run = null;
  if (!m) for (const r of runs(flows)) if ((m = readJson(path.join(r, name)))) { run = r; break; }
  if (!m) return { chat };
  // while a workflow runs, its journal says who is ready; looked at only when it has just changed
  const ended = run && now - changed(path.join(run, 'journal.jsonl')) < 15000 ? results(run).filter(id => id !== p.agent_id) : [];
  return { chat, agent: { title: text(m.description), phase: text(m.workflowPhase), type: text(m.agentType), parent: text(m.parentAgentId) }, ended };
}

// ---------- Codex ----------

function codex(p) {
  const file = real(p.agent_transcript_path ?? p.transcript_path);
  if (!p.agent_id) {
    const at = file ? file.search(/[\\/](?:archived_)?sessions[\\/]/) : -1, home = at > 0 ? file.slice(0, at) : process.env.CODEX_HOME;
    if (!home || !titles()) return {};
    return { chat: text(lastLine(part(path.join(home, 'session_index.jsonl'), 1 << 19, true), l => l.includes(`"${p.session_id}"`))?.thread_name) };
  }
  if (!file) return {};
  const s = part(file, 1 << 20, false), m = json(s.slice(0, s.indexOf('\n')))?.payload, spawn = m?.source?.subagent?.thread_spawn;
  if (!spawn || m.id !== p.agent_id) return {};
  return { agent: { title: text(String(spawn.agent_path ?? '').split('/').pop()), nick: text(spawn.agent_nickname), type: text(spawn.agent_role), parent: spawn.parent_thread_id === p.session_id ? undefined : text(spawn.parent_thread_id) } };
}

// ---------- Antigravity ----------

/** The title in a small protobuf text file: title:"...", with octal bytes for everything beyond ASCII. */
export function pbTitle(s) {
  const m = /(?:^|[\s{])title\s*:\s*"((?:\\.|[^"\\])*)"/.exec(s); if (!m) return undefined;
  const PLAIN = { n: '\n', t: '\t', r: '\r' }, bytes = [];
  for (const x of m[1].matchAll(/\\([0-7]{1,3})|\\(.)|([^\\]+)/gs)) bytes.push(x[1] ? Buffer.from([parseInt(x[1], 8) & 255]) : Buffer.from(x[2] ? PLAIN[x[2]] ?? x[2] : x[3]));
  return text(Buffer.concat(bytes).toString('utf8'));
}
const WORKER = /^Swarm Worker \((.+)\)$/i;
/** The workers of a swarm. They do not run plugin hooks, so what they do is read from the files beside their main agent. */
function swarm(app, root, now, all) {
  const dir = path.join(app, 'brain', root, '.system_generated'), at = f => { try { return fs.statSync(f); } catch { return null; } }, team = [];
  for (const f of list(path.join(dir, 'subagents')).filter(f => f.endsWith('.json')).slice(0, 200)) {
    const file = path.join(dir, 'subagents', f), id = f.slice(0, -5), st = at(file); if (!st || !ID.test(id)) continue;
    const steps = path.join(app, 'brain', id, '.system_generated', 'steps'), last = Math.max(st.mtimeMs, at(steps)?.mtimeMs ?? 0);
    if (now - last > (all ? 6 * 3600e3 : 10 * 60e3)) continue;
    const m = readJson(file)?.subagentDescriptor, name = WORKER.exec(m?.role || '')?.[1]; if (!name) continue;
    team.push({ id, name, type: text(m.typeName), at: Math.round(Math.min(st.birthtimeMs || st.mtimeMs, st.mtimeMs)), last: Math.round(last), steps: list(steps).length });
  }
  if (!team.length) return undefined;
  const said = new Map();                                     // the last word on each worker: a new job for it, or its own "done"
  for (const l of part(path.join(dir, 'swarm', 'board.jsonl'), 1 << 18, true).split('\n')) {
    const o = l.startsWith('{') ? json(l) : null; if (typeof o?.text !== 'string' || typeof o.agent !== 'string') continue;
    const to = o.kind === 'brief' ? /^\s*@([\w-]+)/.exec(o.text)?.[1] : null;
    if (to) said.set(to, null); else if (/\[done\]/i.test(o.text)) said.set(o.agent, { at: Date.parse(String(o.time).replace(' ', 'T')) || null, text: o.text.replace(/^\s*(?:@[\w-]+\s*)+/, '').replace(/\[done\]\s*/ig, '') });
  }
  return team.map(w => ({ ...w, done: said.get(w.name) ?? undefined }));
}
function antigravity(p) {
  const at = /^(.*)[\\/]brain[\\/]/.exec(real(p.transcriptPath) || ''), own = p.conversationId, root = p.rootConversationId || own;
  if (!at || !ID.test(own) || !ID.test(root)) return {};
  const app = at[1], subs = id => path.join(app, 'brain', id, '.system_generated', 'subagents');
  if (own === root) {
    // sent home by the main agent a moment ago
    const now = Date.now(), kids = list(subs(root)).filter(f => f.endsWith('.json')).slice(0, 200);
    const killed = kids.filter(f => now - changed(path.join(subs(root), f)) < 60000 && /KILLED/.test(readJson(path.join(subs(root), f))?.state || '')).map(f => f.slice(0, -5));
    return { chat: titles() ? pbTitle(part(path.join(app, 'annotations', `${root}.pbtxt`), 1 << 14, false)) : undefined, killed, crew: p.hookEventName === 'PreToolUse' ? undefined : swarm(app, root, now, p.hookEventName === 'Stop') };
  }
  const queue = [root]; let looked = 0;
  for (let id; (id = queue.shift()) && looked++ < 100;) {
    const m = readJson(path.join(subs(id), `${own}.json`))?.subagentDescriptor;
    if (m) return { agent: { title: text(WORKER.exec(m.role || '')?.[1]) ?? text(m.role), type: text(m.typeName), parent: id === root ? undefined : id } };
    queue.push(...list(subs(id)).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).slice(0, 50));
  }
  return {};
}

/** The main agent above this one, from the files that every agent keeps about those it sent out. */
function rootOf(p) {
  const at = /^(.*)[\\/]brain[\\/]/.exec(real(p.transcriptPath) || ''); let id = p.conversationId; if (!at || !ID.test(id)) return undefined;
  const brain = path.join(at[1], 'brain'), all = list(brain).filter(x => ID.test(x)).slice(0, 2000);
  for (let i = 0; i < 5; i++) { const up = all.find(x => x !== id && fs.existsSync(path.join(brain, x, '.system_generated', 'subagents', `${id}.json`))); if (!up) break; id = up; }
  return id;
}
/** Older versions of Antigravity say neither which event it is nor which chat a sub-agent belongs to. */
export function fill(host, p, event) {
  if (host !== 'antigravity' || !p || typeof p !== 'object') return p;
  try { return { ...p, hookEventName: p.hookEventName ?? event, rootConversationId: p.rootConversationId ?? rootOf(p) }; } catch { return p; }
}

/** { chat?: title, agent?: { title, phase, nick, type, parent }, ended?: [ids], killed?: [ids] }, all still raw. */
export function look(host, p) {
  try {
    if (!p || typeof p !== 'object') return {};
    if (host === 'antigravity') return antigravity(p);
    return typeof p.turn_id === 'string' || host === 'codex' ? codex(p) : host === 'claude' ? claude(p) : {};
  } catch { return {}; }
}
