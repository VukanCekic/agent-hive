// Reads a growing file line by line, only the new part each time. Half-written lines wait for their end.
import fs from 'node:fs';

const CHUNK = 1 << 20;
const MAX_LINE = 64 << 20;     // a longer line is skipped, not kept in memory

export class Tail {
  constructor(file, onLine, onReset) { this.file = file; this.onLine = onLine; this.onReset = onReset; this.node = null; this.restart(); }
  restart() { this.offset = 0; this.parts = []; this.held = 0; this.skipping = false; }
  /** Reads what was added. Returns 'same' | 'grew' | 'reset' | 'gone'. */
  poll() {
    let st;
    try { st = fs.statSync(this.file); } catch { return 'gone'; }
    let state = 'same';
    if (st.size < this.offset || (this.node !== null && st.ino !== this.node)) {   // replaced or cut short: start again
      this.restart(); state = 'reset'; this.onReset?.();
    }
    this.node = st.ino;
    if (st.size === this.offset) return state;
    let fd;
    try { fd = fs.openSync(this.file, 'r'); } catch { return 'gone'; }
    try {
      while (this.offset < st.size) {
        const buf = Buffer.allocUnsafe(Math.min(CHUNK, st.size - this.offset));
        const n = fs.readSync(fd, buf, 0, buf.length, this.offset);
        if (n <= 0) break;
        this.offset += n;
        this.feed(buf.subarray(0, n));
      }
    } catch { /* read again next time from the same place */ } finally { try { fs.closeSync(fd); } catch { /* closed already */ } }
    return state === 'reset' ? state : 'grew';
  }
  feed(buf) {
    let a = 0;
    for (;;) {
      const b = buf.indexOf(10, a);
      if (b < 0) break;
      const piece = buf.subarray(a, b);
      a = b + 1;
      if (this.skipping) { this.skipping = false; continue; }
      const line = this.parts.length ? Buffer.concat([...this.parts, piece]) : piece;
      this.parts = []; this.held = 0;
      if (line.length) { try { this.onLine(line); } catch { /* one odd line never stops the page */ } }
    }
    if (a < buf.length && !this.skipping) {
      const left = buf.subarray(a);
      this.parts.push(left.length < buf.length / 2 ? Buffer.from(left) : left);
      this.held += left.length;
      if (this.held > MAX_LINE) { this.parts = []; this.held = 0; this.skipping = true; }
    }
  }
}
