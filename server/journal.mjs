// The journal: one line of JSON per event, in a per-user folder outside any project.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const KEEP_DAYS = Math.min(30, Math.max(1, Number(process.env.AGENT_HIVE_KEEP_DAYS) || 3));
const PART_BYTES = 16 << 20;                       // a day is split when a file gets this big
const MAX_PARTS = 10;                              // more than 160 MB in one day means something runs wild: stop writing
const FILE = /^(\d{4}-\d{2}-\d{2})-\d{2}\.jsonl$/;

// Not under AppData on purpose: packaged Windows apps see a private copy of that folder.
export const home = () => path.resolve(process.env.AGENT_HIVE_HOME || path.join(os.homedir(), '.agent-hive'));
export const journalDir = () => path.join(home(), 'journal');
export const journalFiles = () => fs.readdirSync(journalDir()).filter(n => FILE.test(n)).sort();

/** Ids are stored as short hashes: enough to tell agents apart, useless for anything else. */
export const shortId = (host, raw) => createHash('sha256').update(`${host}\n${raw}`).digest('hex').slice(0, 12);

export function append(event) {
  const line = Buffer.from(JSON.stringify(event) + '\n');
  if (line.length > 16384) return false;
  const dir = journalDir(), day = new Date(event.at).toISOString().slice(0, 10);
  for (let tries = 0; ; tries++) {
    try {
      let file;
      for (let part = 0; ; part++) {
        if (part >= MAX_PARTS) return false;
        file = path.join(dir, `${day}-${String(part).padStart(2, '0')}.jsonl`);
        let size = 0;
        try { size = fs.statSync(file).size; } catch { /* a new file */ }
        if (size < PART_BYTES) break;
      }
      const fd = fs.openSync(file, 'a', 0o600);    // append mode and one single write: lines from parallel hooks cannot mix
      try { fs.writeSync(fd, line, 0, line.length); } finally { fs.closeSync(fd); }
      return true;
    } catch (e) {
      if (tries >= 5) return false;
      if (e.code === 'ENOENT') { try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch { /* tried again below */ } }
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4 + tries * 8);
    }
  }
}

/** Deletes journal files older than KEEP_DAYS. Touches nothing else in the folder. */
export function prune(now = Date.now()) {
  const oldest = new Date(now - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  try { for (const n of journalFiles()) if (FILE.exec(n)[1] < oldest) fs.rmSync(path.join(journalDir(), n), { force: true }); } catch { /* nothing there yet */ }
}
