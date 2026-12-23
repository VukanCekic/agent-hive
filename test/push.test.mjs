// An open page must hear about every change, also while somebody else asks the server for the state.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http';
import { folder, serve, writeJournal, sleep, until } from './support.mjs';
test('another request does not swallow an update meant for the open page', async t => {
  const home = folder(t), s = await serve(t, home); let text = ''; const q = http.get({ host: '127.0.0.1', port: s.port, path: '/api/live', agent: false }, r => r.on('data', d => { text += d; })); q.on('error', () => {}); t.after(() => q.destroy()); assert.ok(await until(() => text.includes('"chats":[]')), 'the page gets the state when it opens');
  for (let i = 1; i <= 4; i++) { const id = `00000000-0000-4000-8000-00000000000${i}`; writeJournal(home, { at: Date.now(), host: 'claude', s: id, ev: 'turn' }); for (let k = 0; k < 12; k++) { await s.ask('/api/state'); await sleep(60); } assert.ok(await until(() => text.includes(id), 2500), `the open page never heard about chat ${i}`); }
});
