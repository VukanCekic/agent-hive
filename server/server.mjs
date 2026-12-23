// The local page: reads the journal (and the optional sources), serves the page and its live state.
// Listens on this computer only. Reading is all it can do: there is no way to change anything through it.
//   node server/server.mjs      settings by environment variable, see README.md
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { home, journalDir, journalFiles, prune } from './journal.mjs';
import { Hive, readPlan } from './hive.mjs';
import { ClaudeLogs } from './claude-logs.mjs';
import { Tail } from './tail.mjs';

export const PORT = Number(process.env.AGENT_HIVE_PORT || 18950);
const PUBLIC = process.env.AGENT_HIVE_PUBLIC || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const PLAN = process.env.AGENT_HIVE_PLAN || null;
const LOGS = process.env.AGENT_HIVE_CLAUDE_LOGS || null;
const EXTRA_HOSTS = new Set((process.env.AGENT_HIVE_ALLOW_HOSTS || '').toLowerCase().split(/[\s,]+/).filter(Boolean));

const TICK_MS = 1000;          // while somebody is watching
const IDLE_MS = 15000;         // while nobody is
const PING_MS = 15000;
const PRUNE_MS = 3600000;
const MAX_CLIENTS = 24;

// ---------- sources ----------

const hive = new Hive(), logs = LOGS ? new ClaudeLogs(LOGS) : null;
let tails = new Map(), journalWorked = false, journalStale = false, plan = [], planStamp = '', lastPrune = 0;

function readJournal() {
  let names;
  try { names = journalFiles(); journalWorked = true; journalStale = false; }
  catch { journalStale = journalWorked; return; }
  const rebuild = () => { hive.clear(); tails = new Map(); };
  for (let again = false; ; again = true) {
    let reset = false;
    for (const n of names) {
      let t = tails.get(n);
      if (!t) tails.set(n, t = new Tail(path.join(journalDir(), n), l => hive.apply(JSON.parse(l.toString('utf8')))));
      if (t.poll() === 'reset') { reset = true; break; }
    }
    if (!reset || again) break;
    rebuild();                                      // a file was replaced or cut short: read everything once more
  }
  for (const n of tails.keys()) if (!names.includes(n)) tails.delete(n);
}

function loadPlan() {
  if (!PLAN) return;
  try {
    const st = fs.statSync(PLAN), key = `${st.mtimeMs}:${st.size}`;
    if (key === planStamp) return;
    plan = readPlan(fs.readFileSync(PLAN, 'utf8'));
    planStamp = key;
  } catch { /* half written or missing: keep the last good list */ }
}

let cpuBefore = null, pcLoad = null;             // unknown until there are two readings
function sampleCpu() {
  let idle = 0, all = 0;
  for (const c of os.cpus()) { const t = c.times; idle += t.idle; all += t.user + t.nice + t.sys + t.irq + t.idle; }
  if (cpuBefore && all - cpuBefore.all > 0) pcLoad = Math.round(100 * Math.min(1, Math.max(0, 1 - (idle - cpuBefore.idle) / (all - cpuBefore.all)))) / 100;
  if (!cpuBefore || all - cpuBefore.all > 0) cpuBefore = { idle, all };
}

let state = null, stateKey = '', sentKey = null, sentLoad = -1, lastTick = 0;
function refresh() {
  lastTick = Date.now();
  if (lastTick - lastPrune > PRUNE_MS) { lastPrune = lastTick; prune(lastTick); }
  loadPlan(); readJournal(); logs?.poll(); sampleCpu();
  state = hive.build({ now: lastTick, pcLoad, stale: journalStale || !!logs?.stale, plan, logs: logs && { chat: logs.chat, agents: logs.records() } });
  const { pcLoad: load, generatedAt, ...rest } = state; stateKey = JSON.stringify(rest);
}
/** Is there something the open pages have not been sent yet? Only sending counts, not that somebody else looked. */
const unsent = () => stateKey !== sentKey || Math.abs(state.pcLoad - sentLoad) >= 0.02;

// ---------- live clients ----------

const clients = new Set();
function push(c, text) {
  if (c.res.destroyed || c.res.writableLength > 2_000_000) { c.close(); return; }
  if (c.gz) { c.gz.write(text); c.gz.flush(zlib.constants.Z_SYNC_FLUSH); } else c.res.write(text);
}
const stateEvent = () => `event: state\ndata: ${JSON.stringify(state)}\n\n`;

let timer = null, lastPing = Date.now();
function schedule(ms) { clearTimeout(timer); timer = setTimeout(tick, ms); }
function tick() {
  try { refresh(); if (unsent()) { sentKey = stateKey; sentLoad = state.pcLoad; if (clients.size) { const text = stateEvent(); for (const c of clients) push(c, text); } } }
  catch (e) { console.error('tick:', e.message); }
  if (Date.now() - lastPing >= PING_MS - 200) { lastPing = Date.now(); for (const c of clients) push(c, `event: ping\ndata: ${lastPing}\n\n`); }
  schedule(clients.size ? TICK_MS : IDLE_MS);
}
const fresh = () => { if (!state || Date.now() - lastTick > TICK_MS / 2) refresh(); };

function live(req, res) {
  if (clients.size >= MAX_CLIENTS) return fail(req, res, 503, 'Too many viewers');
  fresh();
  const zip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, { ...SAFE, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Vary: 'Accept-Encoding', ...(zip ? { 'Content-Encoding': 'gzip' } : {}) });
  if (req.method === 'HEAD') return res.end();
  const c = { res, gz: null, close() { if (!clients.delete(c)) return; c.gz?.destroy(); res.destroy(); } };
  if (zip) { c.gz = zlib.createGzip({ level: 6 }); c.gz.on('error', () => c.close()); c.gz.on('data', d => { if (!res.destroyed) res.write(d); }); }
  clients.add(c);
  res.on('close', () => c.close()); res.on('error', () => c.close());
  push(c, `retry: 3000\n${stateEvent()}`);
  if (clients.size === 1) schedule(TICK_MS);
}

// ---------- web server ----------

const SAFE = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'X-Robots-Tag': 'noindex',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
const csp = (extra = '') => `default-src 'none'; script-src 'self'${extra}; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
SAFE['Content-Security-Policy'] = csp();

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2', '.hdr': 'application/octet-stream', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};
const ZIPPABLE = /^(?:text\/|application\/(?:json|manifest|wasm|octet)|image\/svg|font\/[to]tf|model\/)/;

function fail(req, res, code, text, extra = {}) {
  res.writeHead(code, { ...SAFE, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(req.method === 'HEAD' ? undefined : text + '\n');
}
function encodingFor(req) {
  const a = req.headers['accept-encoding'] || '';
  return /\bbr\b/.test(a) ? 'br' : /\bgzip\b/.test(a) ? 'gzip' : '';
}
function squeeze(body, enc, cb) {
  if (enc === 'br') zlib.brotliCompress(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }, cb);
  else if (enc === 'gzip') zlib.gzip(body, cb);
  else cb(null, body);
}
function sendJson(req, res, value) {
  const enc = encodingFor(req);
  squeeze(Buffer.from(JSON.stringify(value)), enc, (e, body) => {
    if (e) return fail(req, res, 500, 'Could not read that');
    res.writeHead(200, { ...SAFE, 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', Vary: 'Accept-Encoding', 'Content-Length': body.length, ...(enc ? { 'Content-Encoding': enc } : {}) });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}

const cache = new Map();   // small in-memory store of served files, changed when the file changes
let publicReal = null;
function serveFile(req, res, urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch { return fail(req, res, 400, 'Bad address'); }
  if (/[\u0000-\u001f\\:]/.test(p) || p.split('/').some(s => s.startsWith('.') || /[. ]$/.test(s))) return fail(req, res, 404, 'Not found');
  if (p.endsWith('/')) p += 'index.html';
  const type = TYPES[path.extname(p).toLowerCase()];
  if (!type) return fail(req, res, 404, 'Not found');
  let real, st;
  try {
    publicReal ??= fs.realpathSync.native(PUBLIC);
    real = fs.realpathSync.native(path.join(publicReal, p));
    if (!real.startsWith(publicReal + path.sep)) return fail(req, res, 404, 'Not found');   // links that lead outside
    st = fs.statSync(real);
    if (!st.isFile()) return fail(req, res, 404, 'Not found');
  } catch { return fail(req, res, 404, 'Not found'); }
  const enc = ZIPPABLE.test(type) && st.size > 600 ? encodingFor(req) : '';
  const etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}${enc && '-' + enc}"`;
  const lasting = /^\/(?:vendor|fonts)\//.test(p);
  const head = { ...SAFE, 'Content-Type': type, 'Cache-Control': lasting ? 'private, max-age=604800' : 'private, no-cache', ETag: etag, ...(ZIPPABLE.test(type) ? { Vary: 'Accept-Encoding' } : {}) };
  const send = item => {
    if (item.csp) head['Content-Security-Policy'] = item.csp;
    if ((req.headers['if-none-match'] || '').split(/\s*,\s*/).includes(etag)) { res.writeHead(304, head); return res.end(); }
    res.writeHead(200, { ...head, 'Content-Length': item.body.length, ...(enc ? { 'Content-Encoding': enc } : {}) });
    res.end(req.method === 'HEAD' ? undefined : item.body);
  };
  const key = real + '|' + enc, had = cache.get(key);
  if (had?.etag === etag) return send(had);
  fs.readFile(real, (err, raw) => {
    if (err) return fail(req, res, 404, 'Not found');
    let policy = null;
    if (type.startsWith('text/html')) {   // an inline import map is allowed by its exact hash, nothing else inline is
      const hashes = [...raw.toString('utf8').matchAll(/<script\b[^>]*\btype=["']importmap["'][^>]*>([\s\S]*?)<\/script>/gi)].map(m => ` 'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`);
      policy = csp(hashes.join(''));
    }
    squeeze(raw, enc, (e, body) => {
      if (e) return fail(req, res, 500, 'Could not read that');
      const item = { etag, body, csp: policy };
      if (cache.size > 200) cache.clear();
      if (body.length < 8_000_000) cache.set(key, item);
      send(item);
    });
  });
}

// Only names that cannot be pointed at this computer by a stranger's website (DNS rebinding).
export function hostAllowed(h) {
  if (!h) return false;
  let name;
  try { name = new URL('http://' + h).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, ''); } catch { return false; }
  return !!isIP(name) || name === 'localhost' || name.endsWith('.ts.net') || name.endsWith('.localhost') || EXTRA_HOSTS.has(name);
}

/** Whose hive is it? The journal folder as a short hash, so that two accounts on one computer can tell. */
export const whose = () => createHash('sha256').update((d => { try { d = fs.realpathSync.native(d); } catch { /* not there yet */ } return process.platform === 'win32' ? d.toLowerCase() : d; })(path.resolve(home()))).digest('hex').slice(0, 12);
const about = { app: 'agent-hive', v: 3, instance: process.env.AGENT_HIVE_INSTANCE || null, home: whose() };

function handle(req, res) {
  if (!hostAllowed(req.headers.host)) return fail(req, res, 403, 'Not allowed');
  if (req.method !== 'GET' && req.method !== 'HEAD') { req.resume(); return fail(req, res, 405, 'Only reading is possible here', { Allow: 'GET, HEAD', Connection: 'close' }); }
  const p = req.url.split(/[?#]/)[0];
  if (!p.startsWith('/')) return fail(req, res, 400, 'Bad address');
  // Browsers name the origin of a request on https and on this computer only. A plain http page that a hostile network
  // passes off as a private name has no such header.
  const site = req.headers['sec-fetch-site'], own = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host);
  if (p.startsWith('/api/') && p !== '/api/about' && (site === 'cross-site' || (!own && !site))) return fail(req, res, 403, 'Not allowed');
  if (p === '/api/live') return live(req, res);
  if (p === '/api/state') { fresh(); return sendJson(req, res, state); }
  if (p === '/api/about') return sendJson(req, res, about);
  if (p.startsWith('/api/')) return fail(req, res, 404, 'Not found');
  serveFile(req, res, p);
}

/** Asks a port who is there: 'free', 'other', or the answer of a running agent-hive. */
export function askPort(port) {
  return new Promise(done => {
    const q = http.get({ host: '127.0.0.1', port, path: '/api/about', agent: false, timeout: 2000 }, r => {
      const b = []; let size = 0;
      r.on('data', d => { size += d.length; if (size > 4096) { q.destroy(); done('other'); } else b.push(d); });
      r.on('end', () => { try { const o = JSON.parse(Buffer.concat(b).toString()); done(o?.app === 'agent-hive' ? o : 'other'); } catch { done('other'); } });
    });
    q.on('timeout', () => { q.destroy(); done('other'); });
    q.on('error', e => done(e.code === 'ECONNREFUSED' ? 'free' : 'other'));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const server = http.createServer((req, res) => {
    try { handle(req, res); } catch (e) { console.error('request:', e.message); if (!res.headersSent) fail(req, res, 500, 'Something went wrong'); else res.destroy(); }
  });
  server.on('error', async e => {
    if (e.code !== 'EADDRINUSE') { console.error(e.message); process.exit(1); }
    if (await askPort(PORT) instanceof Object) { console.log(`agent-hive is already running on http://127.0.0.1:${PORT}`); process.exit(0); }
    console.error(`Port ${PORT} is used by another program. Choose a free one with AGENT_HIVE_PORT.`); process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', () => {
    const port = server.address().port;
    if (about.instance) try { fs.mkdirSync(home(), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(home(), 'server.json'), JSON.stringify({ instance: about.instance, pid: process.pid, port, startedAt: Date.now() }), { mode: 0o600 }); } catch (e) { console.error('server.json:', e.message); }
    if (LOGS && !fs.existsSync(LOGS)) console.error('The folder in AGENT_HIVE_CLAUDE_LOGS does not exist (yet).');
    if (PLAN && !fs.existsSync(PLAN)) console.error('The file in AGENT_HIVE_PLAN does not exist (yet).');
    console.log(`The hive is on http://127.0.0.1:${port}`);
    tick();
  });
  const stop = () => { clearTimeout(timer); for (const c of [...clients]) c.close(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500).unref(); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
