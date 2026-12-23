// Every place on the floor where something can stand, sleep or lie, chosen so that nothing touches anything else.
import { circles, overlap } from './space.js';

/** Two arrangements: a tall one for a phone held upright, a broad one for everything else. Units are floor units. */
export const LAYOUTS = {
  portrait: { bug: .92, st: .84, egg: .98, half: 4.9, front: 7.2,
    at: { scout: [-3.3, -2.0], planner: [3.3, -2.0], builder: [-3.3, 1.7], tester: [3.3, 1.7], reviewer: [-3.2, 5.3], worker: [3.2, 5.3] },
    cam: { p: [0, 21.4, 27.0], t: [0, 1.75, -2.35], fov: 27.6, want: .615 }, solo: { p: [0, 11.6, 13.8], t: [0, 3.05, -5.6] } },
  wide: { bug: 1.10, st: 1.14, egg: 1.22, half: 11.6, front: 6.5,
    at: { scout: [-9.3, -2.4], planner: [9.3, -2.4], builder: [-7.5, 2.7], worker: [7.5, 2.7], tester: [-2.9, 3.4], reviewer: [2.9, 3.4] },
    cam: { p: [0, 15.2, 25.2], t: [0, 2.05, -2.1], fov: 29.5, want: 2.05 }, solo: { p: [0, 7.6, 11.6], t: [0, 3.15, -5.8] } },
};
export const TRACKS = ['scout', 'builder', 'tester', 'reviewer', 'planner', 'worker'];
/** Only a crowd makes creatures smaller, and one keeps the size it was born with. */
export const SIZES = [1, .82, .66, .52, .42];
const GAP = .05, SLEEP = .74, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Seats {
  constructor(space, layout) { this.space = space; this.L = layout; this.memo = {}; }
  seen(x, z, r) { return Math.abs(x) + r < this.L.half + .5 - .02 * z && z + r < this.L.front + .55; }
  /** Working places at one building, best first: claws at its wall, half turned to the viewer, in front rather than behind. */
  work(track, k) {
    return this.memo[track + k] ??= (() => { const [cx, cz] = this.L.at[track], s = this.L.bug * SIZES[k], S = this.space, out = [];
      for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a), to = Math.atan2(-dx, -dz);
        for (const off of [0, .3, -.3, .6, -.6]) { const yaw = to + off; for (let d = .6; d < 3.6; d += .05) { const x = cx + dx * d, z = cz + dz * d; if (S.room(x, z, yaw, s) < GAP) continue; if (!this.seen(x, z, .8 * s)) break;
            const face = Math.cos(yaw), behind = Math.max(0, -dz - .1); out.push({ x, z, yaw, kind: 'work', track, c: circles(x, z, yaw, s), cost: behind * 5 + Math.abs(off) * .9 - face * 1.15 + dx * Math.sign(cx) * .7 + d * .3 }); break; } } }
      return out.sort((a, b) => a.cost - b.cost); })();
  }
  /** Free floor for whoever finds no place at its building. */
  spare(k) {
    return this.memo['s' + k] ??= (() => { const s = this.L.bug * SIZES[k], out = [], st = .8 * s; for (let z = this.L.front; z > -5; z -= st) for (let x = -this.L.half; x <= this.L.half; x += st) for (const yaw of [.25, -.25, 1.2, -1.2]) if (this.seen(x, z, .8 * s) && this.space.room(x, z, yaw, s) > GAP) out.push({ x, z, yaw, kind: 'work', c: circles(x, z, yaw, s), cost: 0 }); return out; })();
  }
  /** Places to sleep: room to turn round once before lying down, and clear of the best working places. */
  rest(k) {
    return this.memo['r' + k] ??= (() => { const s = this.L.bug * SIZES[k], out = [], st = .55 * s, keep = TRACKS.flatMap(t => this.pick(this.work(t, 0), 2));
      for (let z = this.L.front; z > -4.2; z -= st) for (let x = -this.L.half; x <= this.L.half; x += st) { const c = [[x, z, SLEEP * s]]; if (!this.seen(x, z, .8 * s) || this.space.dist(x, z) < 1.0 * s || keep.some(q => overlap(q.c, c) > -.02)) continue; out.push({ x, z, yaw: Math.sin(x * 7.1 + z * 3.3) * .8, kind: 'rest', c, cost: 0 }); }
      return out; })();
  }
  /** The first n places of a list that leave each other alone. */
  pick(list, n) { const o = []; for (const q of list) { if (o.length >= n) break; if (o.every(p => overlap(p.c, q.c) < -GAP)) o.push(q); } return o; }
  /** Nests on both sides of the queen: far apart while there are few, closer together when there are many. */
  nests() {
    return this.memo.n ??= (() => { const out = [], r = .40 * this.L.egg, h = this.L.half - .3; for (const gap of [1.75, 1.3, 1.0, .8]) for (let z = -3.4; z > -9.5; z -= .3) for (let x = 2.2; x <= h; x += .3) for (const sd of [1, -1]) { const X = x * sd + Math.sin(z * 9 + x * 5) * .1; if (this.space.dist(X, z) < r + .12 || out.some(q => Math.hypot(q.x - X, q.z - z) < gap * this.L.egg / 1.22)) continue; out.push({ x: X, z, tier: gap, cost: Math.hypot(Math.abs(X) - 4.2, (z + 4.4) * .8) + (1.75 - gap) * 20 }); }
      return out.sort((a, b) => a.cost - b.cost); })();
  }
  free(c, taken) { for (const t of taken) if (overlap(c, t) > -.03) return false; return true; }
}
export { wrap };
