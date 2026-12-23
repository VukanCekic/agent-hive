// The hive's memory: takes neutral events, keeps one record per chat and per agent, and builds the state the page shows.
// Built only from events, so reading the same journal again gives the same answer.
import { createHash } from 'node:crypto';
import { cleanText, cut, prettyName, roleFromTools, roleFromWords, ROLES, slug } from './words.mjs';

const MIN = 60000, DAY = 24 * 60 * MIN;
const minutes = (name, d) => { const n = Number(process.env[name]); return (n > 0 ? n : d) * MIN; };
export const QUIET_MS = 2 * MIN;
// No event for this long and no end either: the agent counts as gone, and gone is never shown as a success.
export const LOST_MS = minutes('AGENT_HIVE_LOST_MINUTES', 30);
export const LOST_OPEN_MS = Math.max(LOST_MS, minutes('AGENT_HIVE_LOST_OPEN_MINUTES', 120));   // while a slow tool call is still open
export const ASLEEP_MS = minutes('AGENT_HIVE_CHAT_HOURS', 4) * 60;                             // a chat that waits for its person this long counts as closed
export const SHOW_MS = Math.min(DAY, minutes('AGENT_HIVE_SHOW_HOURS', 12) * 60);               // how long ended agents stay on the page
const LATE_MS = 3000;            // background hooks may report a little late; that does not wake an ended agent
const MAX_CHATS = 12, MAX_AGENTS = 400, MAX_TASKS = 40, MAX_EVENTS = 60;

const NAMES = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', other: null };
const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 12);
const clock = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}`; };

export class Hive {
  constructor() { this.clear(); }
  clear() { this.agents = new Map(); this.chats = new Map(); this.links = new Map(); }

  // ---------- taking events in ----------

  apply(e, now = Date.now()) {
    if (!e || typeof e !== 'object' || !Object.hasOwn(NAMES, e.host) || !Number.isFinite(e.at) || e.at > now + MIN || typeof e.s !== 'string' || typeof e.ev !== 'string') return;
    // The event command names a chat by its own id, like an agent.
    if (e.a && e.host === 'other' && this.chats.get(e.a)?.main) e = { ...e, s: e.a, a: undefined, ev: e.ev === 'done' ? 'close' : e.ev, name: e.title };
    else if (e.a && e.host === 'other' && this.agents.has(e.a)) e = { ...e, s: this.agents.get(e.a).chatId };                 // and need not repeat the chat of an agent
    const c = this.chat(e);
    if (e.ev === 'close') return this.close(c, e.at);
    if (c.closed !== null && e.at > c.closed + LATE_MS) c.closed = null;
    for (const id of Array.isArray(e.ended) ? e.ended : []) { const x = this.agents.get(id); if (x && !x.end && !x.handed) { x.handed = true; this.end(x, 'done', null, Math.max(x.lastAt, x.firstAt)); x.found = x.report; } }
    for (const id of Array.isArray(e.killed) ? e.killed : []) { const x = this.agents.get(id); if (x) this.sentHome(x, e.at); }
    if (e.ev === 'task') return this.task(c, e.t, e.open, e.title, e.at, e.by);

    const r = e.a ? this.agent(e, c) : (c.main ??= this.record(e, { id: c.id, chatId: c.id, main: true }));
    if (!r) return;
    if (r.main) this.nameChat(c, e);
    else {
      if (e.name && e.host !== 'other') c.name = e.name;                                    // a chat may be heard of through its helpers first
      c.hint ??= e.folder ?? null;
      if (e.type && !r.type) r.type = e.type;
      if (e.title && e.ev !== 'back') r.title = e.title;
      if (e.parent) r.parentId = e.parent;
      if (ROLES.includes(e.role) && !r.role) r.role = e.role;
    }

    switch (e.ev) {
      case 'session':                                            // opened, the person has not said anything yet
        if (r.fresh || (r.end && e.at > r.end.at)) { r.end = null; r.idle = { at: e.at, why: null, opened: true }; }
        r.lastAt = Math.max(r.lastAt, e.at);
        break;
      case 'start': case 'turn': {
        const rest = r.end ?? r.idle;
        if (rest && (rest.opened || e.at > rest.at)) { this.wake(r); if (r.main) { r.now = null; r.nowAt = e.at; } }
        r.turns++; r.firstAt = Math.min(r.firstAt, e.at); r.lastAt = Math.max(r.lastAt, e.at);
        break;
      }
      case 'step':
        this.alive(r, e.at); r.steps++;
        if (e.at >= r.nowAt) { r.nowAt = e.at; r.now = e.now; r.open = e.open === true; r.k = e.k; }
        if (e.doc) r.doc = e.doc;
        { const k = e.k === 'edit' && e.doc ? 'doc' : e.k; r.kinds[k] = (r.kinds[k] || 0) + 1; }
        for (const x of e.spawn || []) c.spawns.push({ ...x, by: e.a, at: e.at });
        if (c.spawns.length > 200) c.spawns.splice(0, 100);
        if (e.todo) { for (const [t, x] of c.tasks) if (x.listed && x.by === (e.a ?? null)) c.tasks.delete(t); for (const x of e.todo) { this.task(c, x.t, true, x.title, e.at, e.a); const had = c.tasks.get(x.t); if (had) had.listed = true; } }
        if (e.task) this.task(c, e.task.t, e.task.open, null, e.at);
        break;
      case 'back':
        this.alive(r, e.at); r.open = false;
        if (e.child) this.link(c, e);
        if (e.lost) this.spawnFailed(c, e);
        if (e.stop === 'all') { for (const x of this.team(c)) this.sentHome(x, e.at); }
        else for (const id of e.stop || []) { const x = this.agents.get(id); if (x) this.sentHome(x, e.at); }
        break;
      case 'report': this.alive(r, e.at); r.report = e.found ?? r.report; r.handedAt = e.at; r.now = 'Handing in the result'; r.nowAt = e.at; r.open = false; break;
      case 'rest': this.alive(r, e.at); r.now = 'Waiting for background work'; r.nowAt = e.at; r.open = true; break;
      case 'done': case 'failed':
        if (r.main) this.turnEnds(r, e); else this.finish(r, e);
        if (r.main && e.jobs === 0) for (const x of this.team(c)) if (x.lastAt < e.at - 5000) this.end(x, 'failed', 'left', e.at);
        break;
    }
    r.fresh = false;
    if (r.main && Array.isArray(e.crew)) this.crew(c, e);
    this.settle(c);
    if (!r.main && !r.role) r.role = roleFromWords(r.type) ?? roleFromWords(r.title) ?? roleFromTools(r.kinds, !!r.end);
  }

  chat(e) {
    let c = this.chats.get(e.s);
    if (!c) this.chats.set(e.s, c = { id: e.s, host: e.host, tool: null, firstAt: e.at, at: e.at, closed: null, name: null, folder: null, mark: null, main: null, spawns: [], tasks: new Map() });
    c.at = Math.max(c.at, e.at); c.firstAt = Math.min(c.firstAt, e.at); c.tool = e.tool ?? c.tool;
    return c;
  }
  // A folder is used by many chats. A second one from the same folder also carries the time it began.
  nameChat(c, e) {
    if (e.name) c.name = e.name;
    if (c.mark !== null && !(e.folder && !c.folder)) return;
    c.folder ??= e.folder ?? null;
    c.mark = [...this.chats.values()].some(o => o !== c && o.main && o.host === c.host && o.folder === c.folder && e.at - o.at < DAY) ? clock(c.firstAt) : '';
  }
  record(e, more) {
    return { host: e.host, main: false, fresh: true, type: null, title: null, role: null, call: null, parentId: null, firstAt: e.at, lastAt: e.at, nowAt: 0, steps: 0, turns: 0, now: null, k: null,
      open: false, kinds: {}, idle: null, end: null, handed: false, handedAt: null, found: null, report: null, doc: null, ...more };
  }
  agent(e, c) {
    let r = this.agents.get(e.a);
    if (!r) {
      // An end alone is not enough to show somebody: some tools also report the end of their own small helpers.
      if ((e.ev === 'done' || e.ev === 'failed') && e.host !== 'other') return null;
      this.agents.set(e.a, r = this.record(e, { id: e.a, chatId: c.id }));
      const l = this.links.get(e.a);
      if (l) { r.title = l.title ?? null; r.call = l.call ?? null; r.parentId = l.by ?? null; this.links.delete(e.a); }
    }
    return r;
  }
  task(c, t, open, title, at, by) {
    if (typeof t !== 'string') return;
    const x = c.tasks.get(t);
    if (x) { x.open = open; x.title = title ?? x.title; }
    else if (open && title !== null && c.tasks.size < 500) c.tasks.set(t, { open: true, title: title ?? 'To-do item', at, by: by ?? null, listed: false });
  }
  wake(r) { r.end = null; r.idle = null; r.found = null; r.report = null; r.handedAt = null; r.open = false; }
  alive(r, at) {
    const rest = r.end ?? r.idle;
    if (rest && (rest.opened || at > rest.at + LATE_MS)) this.wake(r);
    r.firstAt = Math.min(r.firstAt, at); r.lastAt = Math.max(r.lastAt, at);
    if (r.handedAt !== null && at > r.handedAt) r.handedAt = null;
  }
  end(r, kind, why, at) { if (!r.end) r.end = { kind, why, at }; r.open = false; }
  // Stopped by the one who sent it. Somebody who had handed in, or only waited for more work, is dismissed; the others are cut short.
  sentHome(r, at) {
    if (r.end) return;
    const free = r.handedAt !== null || (r.host === 'antigravity' && r.k === 'wait');
    this.end(r, free ? 'done' : 'failed', free ? 'dismissed' : 'stopped', at); if (free) r.found = r.report;
  }
  finish(r, e) {
    if (r.lastAt > e.at + LATE_MS) return;                                 // already busy again
    if (r.end?.kind === 'failed' && e.ev === 'done' && !['closed', 'left'].includes(r.end.why)) return;   // stopped stays stopped
    r.end = { kind: e.ev, why: e.why ?? null, at: e.at }; r.open = false;
    r.lastAt = Math.max(r.lastAt, e.at);
    if (e.ev === 'done') { r.found = r.report ?? e.found ?? null; if (e.doc) r.doc = e.doc; }
  }
  // A chat never "finishes" with its turn: it waits for the person. Only closing ends it.
  turnEnds(r, e) {
    if (r.lastAt > e.at + LATE_MS) return;
    r.end = null; r.idle = { at: e.at, why: e.ev === 'failed' ? e.why ?? 'error' : null }; r.open = false; r.turns ||= 1;    // Claude Code and Codex: nobody reports the beginning of a turn
    r.lastAt = Math.max(r.lastAt, e.at);
  }
  // Workers that report nothing themselves: the main agent's messages carry what their files say.
  crew(c, e) {
    for (const w of e.crew) {
      if (typeof w?.a !== 'string' || !Number.isFinite(w.at) || !Number.isFinite(w.last)) continue;
      let x = this.agents.get(w.a); const hooked = x && !x.crew; if (hooked) continue;           // this one does report itself
      if (!x) { this.agents.set(w.a, x = this.record({ host: e.host, at: w.at }, { id: w.a, chatId: c.id, crew: true, type: w.type ?? null, title: w.title ?? null, now: 'Working on its part' })); x.role = roleFromWords(w.title); }
      if (x.end?.why === 'stopped' || x.end?.why === 'dismissed') continue;
      const last = Math.min(w.last, e.at); if (x.end && !w.done && last > x.end.at + LATE_MS) this.wake(x);
      x.lastAt = Math.max(x.lastAt, last); x.steps = Math.max(x.steps, w.n || 0); x.open = !x.end;
      if (w.done && x.end?.why === 'left') x.end = null;                                        // its report came in late after all
      if (w.done && !x.end) { this.end(x, 'done', null, Math.min(w.done, e.at)); x.found = w.found ?? null; }
      else if (e.ev === 'done' && !x.end && last < e.at - 5000) this.end(x, 'failed', 'left', last);  // nothing runs any more and it never said that it was done
    }
  }
  *team(c) { for (const r of this.agents.values()) if (r.chatId === c.id && !r.end) yield r; }
  close(c, at) {
    for (const r of this.team(c)) if (r.lastAt <= at + LATE_MS) this.end(r, 'failed', 'closed', at);
    if (c.main && c.main.lastAt <= at + LATE_MS) this.end(c.main, 'done', 'closed', at);
    c.spawns = []; c.tasks.clear(); c.closed = at;
  }

  // ---------- which job title belongs to which agent ----------
  // Usually the tool's own files say it (names.mjs). Without them, "a job called X" and "agent 7 began" arrive
  // separately, and only a certain match counts.

  link(c, e) {
    const at = c.spawns.findIndex(x => x.call && x.call === e.call), job = at >= 0 ? c.spawns.splice(at, 1)[0] : null;
    const title = job?.title ?? e.title ?? null, by = e.a ?? null, r = this.agents.get(e.child);
    if (r) { r.title ??= title; r.call = e.call; r.parentId ??= by; } else { this.links.set(e.child, { title, call: e.call, by }); if (this.links.size > 500) this.links.delete(this.links.keys().next().value); }
    if (r && !r.role) r.role = roleFromWords(r.title);
  }
  spawnFailed(c, e) {
    c.spawns = c.spawns.filter(x => x.call !== e.call);
    for (const r of this.agents.values()) if (r.call && r.call === e.call) { r.end = null; this.end(r, 'failed', e.lost, e.at); }
  }
  settle(c) {
    c.spawns = c.spawns.filter(x => c.at - x.at < 10 * MIN);
    if (!c.spawns.length) return;
    const nameless = [...this.agents.values()].filter(r => r.chatId === c.id && !r.title && !r.call);
    const could = (x, r) => (!x.type || !r.type || x.type === r.type) && x.at <= r.firstAt + 1000 && x.by !== r.id;
    for (const r of nameless) {
      const jobs = c.spawns.filter(x => could(x, r)), rivals = nameless.filter(o => !o.call && jobs.some(x => could(x, o)));
      if (!jobs.length || !(jobs.length === 1 && rivals.length === 1 || jobs[0].title && jobs.every(x => x.title === jobs[0].title && x.by === jobs[0].by))) continue;
      r.title = jobs[0].title ?? null; r.call = jobs[0].call ?? 'known'; r.parentId ??= jobs[0].by ?? null;
      r.role ??= roleFromWords(r.title);
      c.spawns.splice(c.spawns.indexOf(jobs[0]), 1);
    }
  }

  // ---------- the state the page shows ----------

  /** `logs` = { chat, agents } from the optional log source, `plan` = jobs from the optional plan file. */
  build({ now = Date.now(), pcLoad = null, stale = false, plan = [], logs = null } = {}) {
    const list = [...(logs?.agents ?? [])], logged = new Set(list.map(r => r.id));
    for (const [id, r] of this.agents) {
      const e = this.ending(r, now);
      if (e && e.at < now - DAY) this.agents.delete(id); else if (!logged.has(id)) list.push(r);
    }
    const team = new Map();
    for (const r of list.sort((a, b) => a.firstAt - b.firstAt || (a.id < b.id ? -1 : 1))) { const e = this.ending(r, now); if (!e || e.at >= now - SHOW_MS) team.set(r.chatId, [...(team.get(r.chatId) ?? []), r]); }

    let chats = [];
    for (const [id, c] of this.chats) {
      if (now - c.at > DAY) { this.chats.delete(id); continue; }
      const e = c.main && this.ending(c.main, now);
      if (team.has(id) || (c.main && !(e && !c.main.steps && !c.main.turns)) || (c.tasks.size && c.closed === null)) chats.push(this.chatRow(c, now, team.get(id)));      // not: closed before anything was said
    }
    if (logs && team.has(logs.chat.id)) {
      const had = chats.find(c => c.id === logs.chat.id), mine = team.get(logs.chat.id);
      if (had) had.name = logs.chat.name ?? had.name;
      else chats.push(this.chatRow({ id: logs.chat.id, host: 'claude', name: logs.chat.name, firstAt: mine[0].firstAt, at: Math.max(...mine.map(r => r.lastAt)), closed: null, main: null }, now, mine));
    }
    chats = chats.filter(c => now - c.lastActivityAt <= DAY).sort((a, b) => b.lastActivityAt - a.lastActivityAt || (a.id < b.id ? -1 : 1)).slice(0, MAX_CHATS);

    // a job from the plan hatches into the newest agent that carries its label or title
    const jobs = plan.map(p => ({ ...p, names: new Set([slug(p.label), slug(p.title)].filter(Boolean)), run: null })), hidden = new Set();
    for (const c of chats) for (const r of team.get(c.id) ?? []) {
      const j = jobs.find(x => [r.label, r.title].some(n => n && x.names.has(slug(n))));
      if (!j) continue;
      if (j.run && j.run.firstAt > r.firstAt) { hidden.add(r); continue; }
      if (j.run) hidden.add(j.run);
      j.run = r;
    }
    const of = new Map(jobs.filter(j => j.run).map(j => [j.run, j])), left = jobs.filter(j => !j.run);
    // The jobs that have not begun stand in the chat that already works on this plan, else in the one opened last.
    let home = null;
    if (left.length) {
      const votes = new Map(); for (const j of jobs) if (j.run) votes.set(j.run.chatId, (votes.get(j.run.chatId) ?? 0) + 1);
      home = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? chats.filter(c => c.status !== 'done').sort((a, b) => b.startedAt - a.startedAt)[0]?.id;
      if (!home) chats = chats.slice(0, MAX_CHATS - 1).concat({ id: home = 'plan', name: 'Planned work', host: 'other', tool: null, status: 'idle', startedAt: null, lastActivityAt: null, steps: null, tokens: null, now: null });
    }

    let rows = [];
    for (const c of chats) {
      const crew = (team.get(c.id) ?? []).filter(r => !hidden.has(r)), shown = new Set(crew.map(r => r.id)), idOf = id => { const r = crew.find(x => x.id === id); return of.has(r) ? `plan-${hash(slug(of.get(r).label))}` : id; };
      rows.push(...crew.map(r => this.row(r, of.get(r), now, r.parentId && r.parentId !== r.id && shown.has(r.parentId) ? idOf(r.parentId) : null)));
      if (c.id === home) rows.push(...left.map(j => this.waiting(j, `plan-${hash(slug(j.label))}`, home, null)));
      if (c.status !== 'done') rows.push(...this.tasks(this.chats.get(c.id), crew, now, idOf));
    }
    if (rows.length > MAX_AGENTS) {
      const extra = rows.filter(r => r.agent.endedAt !== null).sort((a, b) => a.agent.endedAt - b.agent.endedAt).slice(0, rows.length - MAX_AGENTS);
      const drop = new Set(extra); rows = rows.filter(r => !drop.has(r)).slice(0, MAX_AGENTS);
      const ids = new Set(rows.map(r => r.agent.id)); for (const { agent: a } of rows) if (!ids.has(a.parent)) a.parent = null;
    }
    const rank = e => e.type === 'hatched' ? 0 : 1;
    const events = rows.flatMap(r => r.events).sort((a, b) => b.at - a.at || rank(b) - rank(a) || (a.id < b.id ? -1 : 1)).slice(0, MAX_EVENTS);
    return { v: 3, generatedAt: now, stale, pcLoad, chats, agents: rows.map(r => r.agent), events };
  }

  /** How it ended, also when nobody said so: silence for too long counts as an end, never as a success. */
  ending(r, now) {
    if (r.end) return r.end;
    if (r.main && r.idle) return now - r.lastAt > ASLEEP_MS ? { kind: 'done', why: 'silent', at: r.lastAt } : null;
    if (r.handedAt && now - r.handedAt > QUIET_MS) return { kind: 'done', why: null, at: r.handedAt };    // its report is in and nothing came after it
    if (now - r.lastAt <= (r.open ? LOST_OPEN_MS : LOST_MS)) return null;
    return { kind: r.main ? 'done' : 'failed', why: 'silent', at: r.lastAt };
  }

  /** The main agent of a chat. When only its helpers were heard of, nothing is claimed about what it does. */
  chatRow(c, now, team = []) {
    const r = c.main, tool = c.host === 'other' ? c.tool : NAMES[c.host], busy = team.some(x => !this.ending(x, now));
    let e = r && this.ending(r, now); if (e?.why === 'silent' && busy) e = null;                 // silent, but its agents are not: it waits for them
    const helped = c.host !== 'other' && !!r?.idle && !r.idle.why && !r.idle.opened && busy;                              // its turn is over, but it goes on when its helpers are ready
    const status = r ? (e ? 'done' : helped ? 'working' : r.idle ? 'idle' : now - r.lastAt > QUIET_MS ? 'quiet' : 'working') : c.closed !== null || (!busy && now - c.at > ASLEEP_MS) ? 'done' : 'idle';
    const WHY = { stopped: 'Stopped, waiting for you', error: 'Stopped by an error, waiting for you', limit: 'Stopped at a limit, waiting for you' };
    const name = c.name ?? `${c.folder ?? c.hint ?? (tool ? `${tool} chat` : 'Chat')}${c.mark ? ` ${c.mark}` : ''}`;
    return { id: c.id, name: cut(name, 60), host: c.host, tool: tool ?? null, status, startedAt: c.firstAt, lastActivityAt: Math.max(c.at, ...team.map(x => x.lastAt)), steps: r ? r.steps : null, tokens: null,
      now: !r ? null : status === 'done' ? (e.why === 'silent' ? 'No sign of life for a long time' : 'Closed') : helped ? 'Waiting for its helpers' : status === 'idle' ? WHY[r.idle?.why] ?? 'Waiting for you' : r.now || 'Getting started' };
  }

  /** Open to-do items of a chat. Those of an agent go with that agent. */
  *tasks(c, crew, now, idOf) {
    let n = 0;
    for (const [t, x] of c?.tasks ?? []) {
      const by = x.by && crew.find(r => r.id === x.by);
      if (x.open && !(x.by && (!by || this.ending(by, now))) && n++ < MAX_TASKS) yield this.waiting({ title: x.title }, `task-${t}`, c.id, by ? idOf(by.id) : null);
    }
  }
  waiting(job, id, chat, parent) {
    return { events: [], agent: { id, chat, parent, title: job.title, kind: 'task', role: job.role ?? roleFromWords(job.title) ?? roleFromWords(job.label) ?? 'worker', status: 'waiting',
      startedAt: null, endedAt: null, lastActivityAt: null, steps: 0, tokens: null, now: 'Not started yet', found: null, doc: null } };
  }

  row(r, job, now, parent) {
    const id = job ? `plan-${hash(slug(job.label))}` : r.id, title = job?.title || r.title || r.type || prettyName(r.label) || (NAMES[r.host] ? `${NAMES[r.host]} agent` : 'Agent');
    const e = this.ending(r, now), status = e ? e.kind : now - r.lastAt > QUIET_MS ? 'quiet' : 'working';
    if (e && !r.role) r.role = roleFromTools(r.kinds, true);
    const WHY = { stopped: 'Stopped before it finished', error: 'Stopped by an error', limit: 'Stopped at a limit', closed: 'Its chat closed before it finished', left: 'Ended without a report', dismissed: 'Dismissed, no more work for it', silent: 'No sign of life, it never reported an end' };
    const SAY = { stopped: 'was stopped', limit: 'stopped at a limit', closed: 'was cut off when its chat closed', left: 'ended without a report', silent: 'went silent', dismissed: 'was dismissed' };
    const chat = r.chatId, events = [{ at: r.startedAt ?? r.firstAt, chat, id, type: 'hatched', text: `${title} hatched` }];
    if (e) events.push({ at: e.at, chat, id, type: e.kind === 'done' ? 'finished' : 'failed',
      text: e.why || e.kind === 'failed' ? `${title} ${SAY[e.why] ?? 'failed'}` : r.doc ? `${title} finished and wrote ${r.doc}` : `${title} finished` });
    return { events, agent: {
      id, chat, parent, title, kind: 'helper', role: job?.role ?? r.role ?? 'worker', status,
      startedAt: r.startedAt ?? r.firstAt, endedAt: e ? e.at : null, lastActivityAt: r.lastAt, steps: r.steps, tokens: r.tokens ?? null,
      now: e ? WHY[e.why] ?? (e.kind === 'done' ? 'Finished' : 'Failed') : r.now || 'Getting started',
      found: status === 'done' ? r.found ?? (r.handedAt ? r.report : null) ?? null : null, doc: r.doc ?? null } };
  }
}

/** The optional plan file: [{ label, title, role }]. */
export function readPlan(text) {
  const list = JSON.parse(text.replace(/^\ufeff/, ''));
  if (!Array.isArray(list)) throw new Error('the plan must be a list');
  const seen = new Set();
  return list.filter(p => p && typeof p === 'object').map(p => {
    const label = cleanText(p.label ?? p.title, 40), title = cleanText(p.title, 60) ?? prettyName(label);
    return { label, title, ...(ROLES.includes(p.role) ? { role: p.role } : {}) };
  }).filter(p => p.label && p.title && slug(p.label) && !seen.has(slug(p.label)) && seen.add(slug(p.label))).slice(0, 100);
}
