// Live state: Server-Sent Events first, plain polling as a fallback, reconnects by itself. ?mock=1 plays a made-up run.
const num = (v, d = null) => Number.isFinite(v) ? v : d;
const STAT = new Set(['waiting', 'working', 'quiet', 'done', 'failed']), ROLES = new Set(['scout', 'builder', 'tester', 'reviewer', 'planner', 'worker']);
export const HOSTS = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' };
const MAIN = new Set(['working', 'quiet', 'idle', 'done']);
export function clean(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.chats) || !Array.isArray(s.agents)) return null; const text = v => v ? String(v) : null, uniq = () => { const seen = new Set(); return k => { k = String(k); while (seen.has(k)) k += '+'; seen.add(k); return k; }; }, u1 = uniq(), u2 = uniq();
  const chats = s.chats.filter(c => c && c.id).map(c => ({ key: u1(c.id), name: String(c.name || 'Unnamed chat'), host: String(c.host || 'other'), tool: text(c.tool) || HOSTS[c.host] || 'Another tool', status: MAIN.has(c.status) ? c.status : 'done', startedAt: num(c.startedAt), lastActivityAt: num(c.lastActivityAt), steps: num(c.steps), tokens: num(c.tokens), now: text(c.now) }));
  const agents = s.agents.filter(a => a && a.id).map(a => ({ key: u2(a.id), chat: text(a.chat), parent: text(a.parent), title: String(a.title || 'Unnamed helper'), kind: a.kind === 'task' ? 'task' : 'helper', track: ROLES.has(a.role) ? a.role : 'worker', status: STAT.has(a.status) ? a.status : 'waiting', startedAt: num(a.startedAt), endedAt: num(a.endedAt), lastActivityAt: num(a.lastActivityAt), steps: num(a.steps), tokens: num(a.tokens), now: text(a.now), found: text(a.found), doc: text(a.doc) }));
  return { at: num(s.generatedAt, Date.now()), stale: !!s.stale, load: num(s.pcLoad), chats, agents, events: Array.isArray(s.events) ? s.events.slice(0, 60) : [] };
}
/** What the page shows: one chat and everything it sent out. It stays on that chat until the person moves on; only when
 *  that chat is over and another one works does it follow, unless the person opened the finished chat (held). */
export function viewOf(s, want, held = false) {
  let chat = s.chats.find(c => c.key === want); const busy = s.chats.find(c => c.status === 'working'); if (!chat || (chat.status === 'done' && !held && busy && !s.agents.some(a => a.chat === chat.key && (a.status === 'working' || a.status === 'quiet')))) chat = busy || chat || s.chats[0] || null;
  return { at: s.at, stale: s.stale, load: s.load, chats: s.chats, chat, i: chat ? s.chats.indexOf(chat) : -1, agents: chat ? s.agents.filter(a => a.chat === chat.key) : [], events: chat ? s.events.filter(e => e.chat === chat.key) : [] };
}
/** The chats in the order they began: this order stays the same while they work. */
export const inOrder = l => [...l].sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0) || (a.key < b.key ? -1 : 1));
export class Live {
  constructor(onState, onLink) { this.onState = onState; this.onLink = onLink; this.last = 0; this.ok = false; this.es = null; this.wait = 1500; this.offset = 0; this.fails = 0; this.heard = 0; }
  start() { this.open(); this.poll(); this.dog = setInterval(() => this.check(), 4000); document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(this.idle); this.idle = setTimeout(() => this.close(), 45000); } else { clearTimeout(this.idle); if (!this.es) this.open(); this.poll(); } }); addEventListener('online', () => { this.open(); this.poll(); }); }
  close() { this.es?.close(); this.es = null; }
  open() { this.close(); clearTimeout(this.re); this.heard = Date.now(); const hear = () => { this.heard = Date.now(); }; try { const es = this.es = new EventSource('api/live'); es.addEventListener('state', e => { hear(); this.take(e.data); }); es.addEventListener('ping', () => { hear(); this.beat(); }); es.onopen = hear; es.onerror = () => { this.soon(); if (es.readyState === 2 && this.es === es) { this.es = null; clearTimeout(this.re); this.re = setTimeout(() => { if (!document.hidden) this.open(); }, this.wait); this.wait = Math.min(20000, this.wait * 1.7); } }; } catch { /* polling carries on */ } }
  async poll() { try { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000); const r = await fetch('api/state', { cache: 'no-store', signal: c.signal }); const txt = await r.text(); clearTimeout(t); if (!r.ok || !this.take(txt)) throw 0; } catch { this.fails++; if (this.fails > 1 && Date.now() - this.last > 5000) this.lose(); else this.soon(); } }
  /** the stream broke: ask once more shortly, and say so when that fails twice */
  soon() { if (document.hidden) return; clearTimeout(this.ask); this.ask = setTimeout(() => this.poll(), 2500); }
  lose() { if (this.ok || !this.last) { this.ok = false; this.onLink(false, this.last); } }
  beat() { this.last = Date.now(); this.wait = 1500; this.fails = 0; if (!this.ok) { this.ok = true; this.onLink(true, this.last); } }
  take(txt) { let s; try { s = clean(JSON.parse(txt)); } catch { return; } if (!s) return false; if (s.at < (this.newest || 0) - 60000) this.newest = 0; if (s.at < (this.newest || 0)) { this.beat(); return true; } this.newest = s.at; this.offset = s.at - Date.now(); this.beat(); this.onState(s); return true; }
  check() { if (document.hidden) return; const n = Date.now(), age = n - this.last; if (age > 38000) this.lose(); if (this.es && n - this.heard > 36000) this.open(); /* a phone that slept can keep a dead stream without an error */ if (!this.ok || age > 20000) this.poll(); }
  /** server time; stands still while the connection is gone, so no duration grows on its own */
  now() { return (this.ok || !this.last ? Date.now() : this.last) + this.offset; }
}

// ---------- made-up run for ?mock=1 ----------
const CHATS = [['c1', 'Rebuild the web shop', 'claude', 0], ['c2', 'Login and accounts', 'codex', 2], ['c3', 'Landing page wording', 'antigravity', 5]];
const PLAN = `h1|Find the checkout code|helper|claude|scout|c1|1|9
h2|Map the payment flow|helper|claude|scout|c1|1|22
h3|Compare date libraries|helper|claude|scout|c1|4|15
h4|Cart page|helper|claude|builder|c1|10|36
h5|Coupon field|helper|claude|builder|c1|12|44
h6|Order emails|helper|claude|builder|c1|16|30
h7|Checkout tests|helper|claude|tester|c1|24|70
h8|Speed test|helper|codex|tester|c2|20|29
h9|Phone layout check|helper|claude|tester|c1|31|62
h10|Security review|helper|codex|reviewer|c2|27|58
h11|Second opinion on prices|helper|claude|reviewer|c1|34|41|x
h12|Plan the login rework|helper|codex|planner|c2|6|18
h13|Database plan|helper|codex|planner|c2|19|52
h14|Login endpoint|helper|codex|builder|c2|21|64
h15|Read the old docs|helper|codex|scout|c2|3|11
h18|Rename the settings|helper|claude|worker|c1|28|75
t1|Write the changelog|task|claude|worker|c1|68|80
t2|Test on a slow phone|task|claude|tester|c1|72|90
t3|Review the login change|task|codex|reviewer|c2|74|88
t4|Add a dark theme|task|claude|builder|c1|78|95
t5|Check empty baskets|task|claude|tester|c1|82|96
t6|Plan the next release|task|codex|planner|c2|85|98
t7|Find unused files|task|codex|scout|c2|60|71
t8|Refund button|task|claude|builder|c1|66|84
t9|Translate the menu|task|claude|worker|c1|88|99`.split('\n')
  .map(l => { const [id, title, kind, , role, parent, a, b, x] = l.split('|'); return { id, title, kind, role, parent, a: +a, b: +b, fail: !!x }; });
const NOW = { scout: ['Searching the code', 'Reading Checkout.ts', 'Reading a web page', 'Looking through files'], builder: ['Editing Cart.tsx', 'Writing coupon.ts', 'Editing styles.css', 'Saving work in git'], tester: ['Running a check', 'Building', 'Reading the test log', 'Running a check'], reviewer: ['Reading Login.ts', 'Comparing two files', 'Looking at the code history'], planner: ['Reading the notes', 'Writing plan.md', 'Listing the steps'], worker: ['Editing settings.json', 'Running a command', 'Searching the code'] };
const FOUND = { scout: 'The payment flow runs through three files. The price is calculated twice, once on the page and once on the server.', builder: 'The page works with an empty basket, one item and many items. Prices update without a reload.', tester: 'All checks pass. The slowest page takes 1.4 seconds on a slow phone.', reviewer: 'Two problems: the session never expires, and one address field is not checked.', planner: 'Four steps: database first, then the login page, then the old links, then clean-up.', worker: 'Done as asked. Nothing else needed changing.' };
const rnd = n => { const s = Math.sin(n * 91.17) * 43758.5; return s - Math.floor(s); };
export class Mock {
  constructor(onState, onLink, q) { this.onState = onState; this.onLink = onLink; this.speed = +(q.get('speed') ?? 10); this.T0 = { start: 0, early: 6, mid: 32, late: 62, end: 100 }[q.get('stage')] ?? +(q.get('t') ?? 32); this.crowd = +(q.get('crowd') || 0); this.base = Date.now(); this.freeze = q.has('freeze'); }
  start() { this.onLink(true, Date.now()); this.tick(); this.t = setInterval(() => { if (!document.hidden) this.tick(); }, 900); }
  now() { return this.simNow || Date.now(); }
  tick() {
    const T = this.T0 + (this.freeze ? 0 : (Date.now() - this.base) / 60000 * this.speed), day = this.base - this.T0 * 60000, now = this.simNow = day + T * 60000, ms = m => Math.round(day + m * 60000), ev = []; const list = this.crowd ? PLAN.concat(Array.from({ length: this.crowd }, (_, i) => ({ ...PLAN[i % 14], parent: 'c1', id: 'x' + i, title: PLAN[i % 14].title + ' ' + (i + 2), a: -2, b: T - 1 - i * .01, fail: false }))) : PLAN;
    const step = (i, k) => { let steps = 0, t = 0; const gap = j => { const r = rnd(i * 13 + j); return r > .93 ? 3.1 + r : .25 + r * .75; }; while (t + gap(steps) < k) { t += gap(steps); steps++; } return { steps, t }; };
    const agents = list.map((p, i) => { const on = T >= p.a, off = T >= p.b, { steps, t } = on ? step(i, Math.min(T, p.b) - p.a) : { steps: 0, t: 0 }, last = p.a + t, silent = on && !off && T - last > 2, N = NOW[p.role];
      if (on) ev.push({ at: ms(p.a), chat: p.parent, id: p.id, type: 'hatched', text: `${p.title} hatched` }); if (off) ev.push({ at: ms(p.b), chat: p.parent, id: p.id, type: p.fail ? 'failed' : 'finished', text: `${p.title} ${p.fail ? 'failed' : 'finished'}` });
      return { id: p.id, chat: p.parent, parent: null, title: p.title, kind: on ? 'helper' : p.kind, role: p.role, status: !on ? 'waiting' : off ? (p.fail ? 'failed' : 'done') : silent ? 'quiet' : 'working', startedAt: on ? ms(p.a) : null, endedAt: off ? ms(p.b) : null, lastActivityAt: on ? ms(off ? p.b : last) : null, steps, tokens: null, now: on ? N[(steps + i) % N.length] : null, found: off && !p.fail ? FOUND[p.role] : null, doc: off && !p.fail && p.role === 'planner' ? 'plan.md' : null }; }).filter(a => a.status !== 'waiting' || PLAN.find(p => p.id === a.id)?.kind === 'task');
    const chats = CHATS.map(([id, name, host, a], i) => { const { steps, t } = step(90 + i, Math.max(0, T - a)), all = [...NOW.scout, ...NOW.builder, ...NOW.worker]; return { id, name, host, status: Math.sin(T * .35 + i * 2.1 + 1) < -.45 ? 'idle' : 'working', startedAt: ms(a), lastActivityAt: ms(a + t), steps, tokens: null, now: all[(steps * 3 + i) % all.length] }; });
    ev.sort((a, b) => b.at - a.at); this.onState(clean({ generatedAt: now, stale: false, pcLoad: .42 + .2 * Math.sin(T * .7), chats, agents, events: ev.slice(0, 60) }));
  }
}
