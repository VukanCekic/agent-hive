// The floor plan against the real models: nobody may stand in a wall, in an egg or in somebody else.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Space, circles, overlap, X0, Z0, CELL, NX, NZ } from '../public/js/space.js';
import { Seats, LAYOUTS, TRACKS, SIZES } from '../public/js/seats.js';
import { groundHeight, QUEEN_AT } from '../public/js/ground.js';

const model = n => { const f = fs.readFileSync(new URL(`../public/assets/${n}.bin`, import.meta.url)), hl = f.readUInt32LE(0), h = JSON.parse(f.subarray(4, 4 + hl)); let o = 4 + hl; const p = new Float32Array(h.n * 3); for (let i = 0; i < h.n; i++) for (let j = 0; j < 3; j++) p[i * 3 + j] = h.lo[j] + f.readUInt16LE(o + (i * 4 + j) * 2) / 65535 * (h.hi[j] - h.lo[j]); o += h.n * 16 + (h.skin ? h.n * 8 : 0) + (h.uv ? h.n * 4 : 0); const T = h.wide ? Uint32Array : Uint16Array, b = f.subarray(o, o + h.t * 3 * T.BYTES_PER_ELEMENT); return [p, new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))]; };
const place = (x, y, z, s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, y, z, 1];
export function plan(mode) {
  const S = new Space(), L = LAYOUTS[mode]; for (const n of ['queen', 'sac']) S.stamp(S.base, ...model(n), place(QUEEN_AT.x, QUEEN_AT.y, QUEEN_AT.z, .84));
  for (const t of TRACKS) { const [x, z] = L.at[t]; S.stamp(S.now, ...model('st-' + t), place(x, groundHeight(x, z) + .02, z, L.st)); } S.finish(); return { S, L, seats: new Seats(S, L) };
}
for (const mode of ['wide', 'portrait']) test(`${mode}: places to work, sleep and hatch touch nothing`, () => {
  const { S, L, seats } = plan(mode), eggs = seats.nests().slice(0, 10).map(n => [[n.x, n.z, .4 * L.egg]]);
  for (const t of TRACKS) { const own = seats.pick(seats.work(t, 0), 9); assert.ok(own.length >= (mode === 'wide' ? 2 : 1), `${t} has ${own.length} places`); for (const q of own) assert.ok(S.room(q.x, q.z, q.yaw, L.bug) > 0); }
  const taken = eggs.slice(), at = Object.fromEntries(TRACKS.map(t => [t, 0])); let n = 0; for (let i = 0; i < 60; i++) { const t = TRACKS[i % 6]; for (let k = 0; k < SIZES.length; k++) { const q = [...seats.work(t, k), ...seats.spare(k)].find(q => seats.free(q.c, taken)); if (q) { taken.push(q.c); at[t]++; n++; break; } } }
  assert.ok(n >= (mode === 'wide' ? 40 : 18), `only ${n} find a place`); for (let i = 0; i < taken.length; i++) for (let j = i + 1; j < taken.length; j++) assert.ok(overlap(taken[i], taken[j]) <= 0, 'two overlap');
  assert.ok(seats.pick(seats.rest(0), 40).length >= (mode === 'wide' ? 6 : 3), `${seats.pick(seats.rest(0), 40).length} places to sleep`); assert.ok(eggs.length === 10);
});
test('a walk goes round buildings and sleepers, never through them', () => {
  const { S, L, seats } = plan('wide'), r = .6 * L.bug, sleepers = seats.pick(seats.rest(0), 4).map(q => q.c[0]); let walks = 0;
  for (const n of seats.nests().slice(0, 6)) for (const t of TRACKS) { const goal = seats.work(t, 0)[0], p = S.path(n, goal, r, sleepers); if (!p) continue; walks++; let a = n; for (const b of p) { const l = Math.hypot(b.x - a.x, b.z - a.z); for (let u = 0; u < l; u += .1) { const x = a.x + (b.x - a.x) * u / l, z = a.z + (b.z - a.z) * u / l; if (Math.hypot(x - n.x, z - n.z) < r || Math.hypot(x - goal.x, z - goal.z) < r) continue; assert.ok(S.dist(x, z) > r - .12, `too close to a wall: ${S.dist(x, z).toFixed(2)}`); for (const o of sleepers) assert.ok(Math.hypot(o[0] - x, o[1] - z) > o[2] + r - .12, 'through a sleeper'); } a = b; } }
  assert.ok(walks >= 30, `${walks} of 36 walks found`);
});
