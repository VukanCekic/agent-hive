#!/usr/bin/env node
// agent-hive: start, stop and open the local page, and note events for tools without a plugin.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { fromCommand } from '../server/adapters.mjs';
import { append, home, journalDir, journalFiles, KEEP_DAYS, prune } from '../server/journal.mjs';
import { askPort, PORT, whose } from '../server/server.mjs';

const HELP = `agent-hive: your coding agents as a live 3D hive on this computer

  agent-hive open              start the hive if needed and show it in the browser
  agent-hive start             start it in the background, without a browser
  agent-hive stop              stop the hive that "start" or "open" began
  agent-hive status            is it running, where, and what has reported in

  A chat with a person:
  agent-hive event chat   --id c1 [--title "my-app"]      it works on a message
  agent-hive event idle   --id c1                         its turn ended, it waits
  agent-hive event done   --id c1                         it was closed

  An agent sent out by a chat, or on its own:
  agent-hive event start  --id a1 --title "Docs" [--chat c1] [--role scout]
  agent-hive event step   --id a1 [--now "Reading Parser.ts"] [--kind read]
  agent-hive event done   --id a1 [--summary "What came out of it"] [--doc REPORT.md]
  agent-hive event failed --id a1 [--why stopped|error|limit]

  Roles: scout, builder, tester, reviewer, planner, worker
  Kinds: read, search, edit, run, test, web, plan, wait, other
  More for events: --tool "My tool", --folder <project folder>, --parent <id of the agent that sent this one>
  Settings (environment): AGENT_HIVE_PORT, AGENT_HIVE_HOME and others, see README.md
`;
const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'server.mjs');
const address = port => `http://localhost:${port}`;
const infoFile = () => path.join(home(), 'server.json');
const readInfo = () => { try { const o = JSON.parse(fs.readFileSync(infoFile(), 'utf8')); return o && typeof o.instance === 'string' && Number.isInteger(o.pid) && Number.isInteger(o.port) ? o : null; } catch { return null; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = t => console.log(t);
const stopWith = (t, code = 1) => { console.error(t); process.exitCode = code; };

/** The hooks call plain `node`. When a tool cannot find it, they end quietly and the hive stays empty: say so. */
const nodeFound = () => (process.env.PATH || process.env.Path || '').split(path.delimiter).some(d => d && ['node', 'node.exe', 'node.cmd'].some(n => fs.existsSync(path.join(d, n))));
const sayIfEmpty = () => { if (!nodeFound()) say('But chats will not show up yet: "node" is not on the PATH here, and the plugin needs it. Quit your coding tool completely, open it again and start a new chat. If this line comes back, see "Limits" in the README.'); };

/** The hive this command started itself, if it is still the one answering. */
async function mine() {
  const info = readInfo();
  if (!info) return null;
  const who = await askPort(info.port);
  return who.instance === info.instance ? info : null;
}

async function start() {
  const own = await mine();
  if (own) { say(`The hive is running: ${address(own.port)}${own.port === PORT ? '' : `. To move it to port ${PORT}, stop it first.`}`); return own.port; }
  const who = await askPort(PORT);
  if (who === 'other') { stopWith(`Port ${PORT} is used by another program. Choose a free one with AGENT_HIVE_PORT.`); return null; }
  if (who !== 'free' && who.home && who.home !== whose()) { stopWith(`The hive on port ${PORT} shows another journal, perhaps that of another account on this computer. Choose a free port with AGENT_HIVE_PORT.`); return null; }
  if (who !== 'free') { say(`The hive is running: ${address(PORT)}`); return PORT; }
  const instance = randomBytes(12).toString('hex'), log = path.join(home(), 'server.log');
  fs.mkdirSync(home(), { recursive: true, mode: 0o700 });
  const out = fs.openSync(log, 'w', 0o600);
  const child = spawn(process.execPath, [SERVER], { cwd: os.homedir(), detached: true, windowsHide: true, stdio: ['ignore', out, out], env: { ...process.env, AGENT_HIVE_HOME: home(), AGENT_HIVE_INSTANCE: instance } });
  let gone = null;
  child.on('error', e => { gone = e.message; }); child.on('exit', c => { gone = `it ended with code ${c}`; });
  fs.closeSync(out);
  for (let i = 0; i < 100 && !gone; i++) {
    await sleep(100);
    if ((await askPort(PORT)).instance === instance) { child.unref(); say(`The hive is running: ${address(PORT)}`); return PORT; }
  }
  if (!gone) child.kill();
  stopWith(`The hive did not start${gone ? `: ${gone}` : ' in time'}. Details: ${log}`);
  return null;
}

async function stop() {
  const own = await mine();
  if (!own) {
    const who = await askPort(PORT);
    if (typeof who === 'object') return stopWith(`The hive on ${address(PORT)} was not started by this command, or its folder was deleted while it ran. Stop it where it was started, or end the "node" program that runs server.mjs.`);
    fs.rmSync(infoFile(), { force: true });
    return say('No hive is running.');
  }
  process.kill(own.pid);
  for (let i = 0; i < 50 && await askPort(own.port) !== 'free'; i++) await sleep(100);
  fs.rmSync(infoFile(), { force: true });
  say('The hive has stopped.');
}

// The full path matters on Windows: a bare name would be looked for in the current folder first.
function showInBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const c = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
  c.on('error', () => {}); c.unref();
}

async function status() {
  const own = await mine(), who = own ? null : await askPort(PORT);
  if (own) say(`Running: ${address(own.port)} (started by this command)`);
  else if (typeof who === 'object') say(who.home && who.home !== whose() ? `Not running. Port ${PORT} belongs to another hive, perhaps that of another account on this computer.` : `Running: ${address(PORT)} (started somewhere else)`);
  else say(who === 'free' ? 'Not running.' : `Not running. Port ${PORT} is used by another program.`);
  let files = [], bytes = 0;
  try { files = journalFiles(); for (const f of files) bytes += fs.statSync(path.join(journalDir(), f)).size; } catch { /* nothing noted yet */ }
  say(`Journal: ${files.length ? `${files.length} file${files.length > 1 ? 's' : ''}, ${Math.max(1, Math.round(bytes / 1024))} KB` : 'empty, no tool has reported yet'} in ${journalDir()} (kept ${KEEP_DAYS} days)`);
}

function event(verb, args) {
  const text = { type: 'string' };
  const { values } = parseArgs({ args, options: { id: text, title: text, role: text, now: text, kind: text, summary: text, doc: text, why: text, tool: text, chat: text, parent: text, folder: text, host: text } });
  const e = fromCommand(verb, values);
  if (!append({ v: 1, at: Date.now(), ...e })) throw new Error(`Could not write to ${journalDir()}`);
  if (verb === 'start' || verb === 'chat') prune();
}

const [command, ...rest] = process.argv.slice(2);
try {
  switch (command) {
    case 'start': await start(); sayIfEmpty(); break;
    case 'open': { const port = await start(); sayIfEmpty(); if (port && !rest.includes('--no-browser')) showInBrowser(address(port)); break; }
    case 'stop': await stop(); break;
    case 'status': await status(); sayIfEmpty(); break;
    case 'event': event(rest[0], rest.slice(1)); break;
    case undefined: case 'help': case '--help': case '-h': say(HELP); break;
    default: stopWith(`Unknown command: ${command}\n\n${HELP}`, 2);
  }
} catch (e) { stopWith(e.message, 2); }
