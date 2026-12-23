// Optional extra source, off unless AGENT_HIVE_CLAUDE_LOGS names a folder: Claude Code's own workflow logs.
// Reads <folder>/wf_*/journal.jsonl and agent-<id>.jsonl, never writes there. It adds real token counts and
// shows a run that began before the plugin was installed. The log layout is Claude Code's own and may change.
import fs from 'node:fs';
import path from 'node:path';
import { Tail } from './tail.mjs';
import { shortId } from './journal.mjs';
import { claudeTitle } from './names.mjs';
import { cleanText, describeTool, pickDoc, pickFound, prettyName, readable, roleFromTools, roleFromWords } from './words.mjs';

const NOT_ASSISTANT = /"type":"(?:user|attachment|system|api-request[a-z-]*|data-flow-records|progress|summary|file-history-snapshot|queue-operation)"/;
const TS_KEY = Buffer.from('"timestamp":"');
const INTERRUPTED = '[Request interrupted by user';
let order = 0;

/** One agent's transcript, in the same record shape the hive uses. */
class Run {
  constructor(flow, agentId) {
    this.flow = flow; this.agentId = agentId; this.id = shortId('claude', agentId); this.chatId = flow.chatId;
    this.name = agentId; this.phase = null; this.order = 0; this.result = null; this.settled = 0; this.type = null;
    this.tail = new Tail(path.join(flow.dir, `agent-${agentId}.jsonl`), l => this.line(l), () => this.clear());
    this.clear();
  }
  clear() { this.beganAt = null; this.seenAt = null; this.busyAt = null; this.calls = new Set(); this.usage = new Map(); this.tokens = 0; this.now = null; this.open = false; this.kinds = {}; this.interrupted = false; this.role = null; }
  get firstAt() { return this.beganAt ?? this.flow.born; }
  get startedAt() { return this.firstAt; }
  get lastAt() { return Math.max(this.busyAt ?? 0, this.firstAt); }
  get steps() { return this.calls.size; }
  get title() { return readable(this.name.split(/[-_:/.\s]+/).join(' '), 60, false) ?? prettyName(this.name) ?? 'Agent'; }
  get label() { return this.name; }
  get parentId() { return null; }
  get end() { return this.result ? { ...this.result, at: this.lastAt } : this.interrupted ? { kind: 'failed', why: 'stopped', at: this.lastAt } : null; }
  get found() { return this.result?.found ?? null; }
  get doc() { return this.result?.doc ?? null; }
  stamp(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t) || t > Date.now() + 60000) return;
    if (this.seenAt === null || t > this.seenAt) this.seenAt = t;
    if (this.beganAt !== null) this.busyAt = this.seenAt;
  }
  // A transcript opens with copied background lines that carry older times. The start is the
  // latest time written before the agent's first request, not the time of the first line.
  begin() { if (this.beganAt === null && this.seenAt !== null) this.beganAt = this.busyAt = this.seenAt; }
  line(buf) {
    // Most of the bytes are tool output and pictures. Only the agent's own lines are parsed.
    const head = buf.toString('latin1', 0, 420), cutAt = head.indexOf('"message":');
    const kind = NOT_ASSISTANT.exec(cutAt < 0 ? head : head.slice(0, cutAt));
    if (kind) {
      if (kind[0].includes('api-request')) this.begin();
      if (kind[0].includes('api-request-blob')) return;
      const i = buf.indexOf(TS_KEY);
      if (i >= 0) this.stamp(buf.toString('latin1', i + 13, i + 37));
      if (kind[0] !== '"type":"user"') return;
      this.open = false;
      if (buf.length < 6000 && buf.includes(INTERRUPTED)) {
        const c = JSON.parse(buf.toString('utf8')).message?.content;
        const text = typeof c === 'string' ? c : Array.isArray(c) ? c.find(x => x?.type === 'text')?.text : null;
        if (typeof text === 'string' && text.startsWith(INTERRUPTED)) this.interrupted = true;
      }
      return;
    }
    const o = JSON.parse(buf.toString('utf8'));
    if (o.type === 'assistant') this.begin();
    if (o.timestamp) this.stamp(o.timestamp);
    if (o.type !== 'assistant' || !o.message) return;
    this.begin();
    this.interrupted = false;
    const m = o.message, out = Number(m.usage?.output_tokens);
    if (m.id && Number.isFinite(out)) {           // the same message is logged once per block: count it once
      const had = this.usage.get(m.id) || 0;
      if (out > had) { this.tokens += out - had; this.usage.set(m.id, out); }
    }
    if (Array.isArray(m.content)) for (const b of m.content) {
      if (b?.type !== 'tool_use') continue;
      const id = b.id || `${o.uuid}:${this.calls.size}`;
      if (this.calls.has(id)) continue;
      this.calls.add(id);
      const d = describeTool(b.name, b.input), k = d.k === 'edit' && d.doc ? 'doc' : d.k;
      this.now = d.now; this.open = true; this.kinds[k] = (this.kinds[k] || 0) + 1;
      this.role ??= roleFromTools(this.kinds, false);
    }
  }
  poll() {
    // a finished run is looked at only now and then
    if (this.result && this.settled > 3 && this.settled++ % 30) return;
    const s = this.tail.poll();
    if (this.result) this.settled = s === 'same' || s === 'gone' ? this.settled + 1 : 1;
  }
  began(name, phase) { this.name = name; this.phase = phase; this.order = ++order; this.result = null; this.settled = 0; this.role = roleFromWords(name) ?? roleFromWords(phase); }
  finish(kind, value) { this.result = { kind, why: kind === 'done' ? null : 'error', found: kind === 'done' ? pickFound(value) : null, doc: kind === 'done' ? pickDoc(value) : null }; this.open = false; this.settled = 0; }
}

class Flow {
  constructor(dir, chatId) {
    this.dir = dir; this.chatId = chatId; this.runs = new Map();
    try { this.born = Math.round(fs.statSync(dir).birthtimeMs); } catch { this.born = Date.now(); }
    this.journal = new Tail(path.join(dir, 'journal.jsonl'), l => this.line(l), () => this.runs.clear());
  }
  run(id) { let r = this.runs.get(id); if (!r) this.runs.set(id, r = new Run(this, id)); return r; }
  line(buf) {
    const o = JSON.parse(buf.toString('utf8'));
    if (typeof o.agentId !== 'string' || !/^[\w-]{1,80}$/.test(o.agentId)) return;
    if (o.type === 'started') this.run(o.agentId).began(cleanText(o.label, 40) || `agent-${shortId('claude', o.agentId).slice(0, 4)}`, cleanText(o.phase, 40));
    else if (o.type === 'result') { const ok = o.result !== null && o.result !== undefined && !o.error; this.run(o.agentId).finish(ok ? 'done' : 'failed', o.result); }
    else if (/^(?:failed|error|errored|cancell?ed|stopped|aborted|skipped)$/.test(o.type)) this.run(o.agentId).finish('failed');
  }
  poll() { this.journal.poll(); for (const r of this.runs.values()) r.poll(); }
}

export class ClaudeLogs {
  constructor(root) {
    this.root = root; this.flows = new Map(); this.worked = false; this.stale = false;
    // The usual place is <project>/<chat>/subagents/workflows. Then the runs belong to that chat, else to one of their own.
    const m = /^(.*[\\/]([\w-]{8,100}))[\\/]subagents[\\/]workflows[\\/]*$/.exec(path.resolve(root)); this.transcript = m ? `${m[1]}.jsonl` : null;
    this.chat = { id: shortId('claude', m ? m[2] : `logs ${path.resolve(root)}`), name: null }; this.looked = 0;
  }
  poll() {
    let names;
    if (this.transcript && Date.now() - this.looked > 30000) { this.looked = Date.now(); this.chat.name = readable(claudeTitle(this.transcript), 60, false) ?? this.chat.name; }
    try { names = fs.readdirSync(this.root); this.worked = true; this.stale = false; } catch { this.stale = this.worked; return; }
    const seen = new Set(names.filter(n => /^wf_[\w-]+$/.test(n)));
    for (const n of seen) if (!this.flows.has(n)) this.flows.set(n, new Flow(path.join(this.root, n), this.chat.id));
    for (const [n, f] of this.flows) { if (seen.has(n)) f.poll(); else this.flows.delete(n); }
  }
  /** One record per job label: a job that was started again replaces its earlier run. */
  records() {
    const newest = new Map();
    // Same workflow: the later "started" line wins. Different workflows: the later start time wins.
    const newer = (a, b) => a.flow === b.flow ? a.order > b.order : a.firstAt > b.firstAt;
    for (const f of this.flows.values()) for (const r of f.runs.values()) {
      if (!r.order) continue;                              // a result without a start is not enough to show
      const had = newest.get(r.name);
      if (!had || newer(r, had)) newest.set(r.name, r);
    }
    return [...newest.values()];
  }
}
