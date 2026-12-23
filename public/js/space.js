// Where things are: how far away the next solid thing is, how high the floor is under a foot,
// where a body fits, and how to walk from here to there without passing through anything.
import { groundHeight } from './ground.js';
export const X0 = -14, Z0 = -14, CELL = .1, NX = 281, NZ = 237;
const STEP_UP = .24, HEADROOM = 1.2;                    // lower than this can be stepped on; higher than that passes overhead
/** A creature of size 1 as three circles along its back: [forward, radius]. They hold its legs, claws and tail. */
export const BODY = [[-.47, .55], [0, .68], [.42, .56]];
export const circles = (x, z, yaw, s) => BODY.map(([f, r]) => [x + Math.sin(yaw) * f * s, z + Math.cos(yaw) * f * s, r * s]);
/** How deep two sets of circles are inside each other; negative = the gap between them. */
export const overlap = (a, b) => { let m = -1e9; for (const p of a) for (const q of b) m = Math.max(m, p[2] + q[2] - Math.hypot(p[0] - q[0], p[1] - q[1])); return m; };

class Layer { constructor() { this.solid = new Uint8Array(NX * NZ); this.low = new Float32Array(NX * NZ); } }
export class Space {
  constructor() { this.base = new Layer(); this.now = new Layer(); this.g = new Float32Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) this.g[j * NX + i] = groundHeight(X0 + i * CELL, Z0 + j * CELL); this.D = new Float32Array(NX * NZ); this.H = this.g.slice(); }
  /** Marks a model. pos: x,y,z triples; m: column-major 4x4 matrix. */
  stamp(layer, pos, index, m) {
    const n = pos.length / 3, w = new Float32Array(n * 3), put = (x, y, z) => { const i = Math.round((x - X0) / CELL), j = Math.round((z - Z0) / CELL); if (i < 0 || j < 0 || i >= NX || j >= NZ) return; const k = j * NX + i, h = y - this.g[k]; if (h > HEADROOM) return; if (h > STEP_UP) layer.solid[k] = 1; else if (h > layer.low[k]) layer.low[k] = h; };
    for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; w[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12]; w[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; w[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; put(w[i * 3], w[i * 3 + 1], w[i * 3 + 2]); }
    if (index) for (let t = 0; t < index.length; t += 3) { const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3; put((w[a] + w[b] + w[c]) / 3, (w[a + 1] + w[b + 1] + w[c + 1]) / 3, (w[a + 2] + w[b + 2] + w[c + 2]) / 3); for (const [p, q] of [[a, b], [b, c], [c, a]]) put((w[p] + w[q]) / 2, (w[p + 1] + w[q + 1]) / 2, (w[p + 2] + w[q + 2]) / 2); }
  }
  clear() { this.now = new Layer(); }
  finish() {
    const N = NX * NZ, S = new Uint8Array(N), L = new Float32Array(N); for (let k = 0; k < N; k++) { S[k] = this.base.solid[k] | this.now.solid[k]; L[k] = Math.max(this.base.low[k], this.now.low[k]); }
    const seen = new Uint8Array(N), q = [Math.round((6.5 - Z0) / CELL) * NX + Math.round((0 - X0) / CELL)]; seen[q[0]] = 1; // whatever cannot be reached from the open floor is inside something
    while (q.length) { const k = q.pop(), i = k % NX, j = (k / NX) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b, t = y * NX + x; if (x >= 0 && y >= 0 && x < NX && y < NZ && !seen[t] && !S[t]) { seen[t] = 1; q.push(t); } } }
    const f = new Float64Array(N); for (let k = 0; k < N; k++) f[k] = seen[k] ? 1e9 : 0; const line = (n, get, set) => { const v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n); for (let i = 0; i < n; i++) g[i] = get(i); let k = 0; v[0] = 0; z[0] = -1e18; z[1] = 1e18; for (let i = 1; i < n; i++) { let s; for (;;) { const p = v[k]; s = (g[i] + i * i - g[p] - p * p) / (2 * i - 2 * p); if (s > z[k]) break; k--; } k++; v[k] = i; z[k] = s; z[k + 1] = 1e18; } k = 0; for (let i = 0; i < n; i++) { while (z[k + 1] < i) k++; set(i, (i - v[k]) ** 2 + g[v[k]]); } };
    for (let i = 0; i < NX; i++) line(NZ, j => f[j * NX + i], (j, x) => { f[j * NX + i] = x; }); for (let j = 0; j < NZ; j++) line(NX, i => f[j * NX + i], (i, x) => { f[j * NX + i] = x; });
    for (let k = 0; k < N; k++) this.D[k] = Math.min(20, Math.sqrt(f[k]) * CELL);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= NX || y >= NZ) continue; const w = a || b ? 1 : 3; s += L[y * NX + x] * w; n += w; } this.H[j * NX + i] = this.g[j * NX + i] + s / n; }
  }
  read(A, x, z) { const u = Math.min(NX - 1.001, Math.max(0, (x - X0) / CELL)), v = Math.min(NZ - 1.001, Math.max(0, (z - Z0) / CELL)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + NX] * (1 - a) + A[k + NX + 1] * a) * b; }
  /** distance to the next solid thing */
  dist(x, z) { return this.read(this.D, x, z); }
  /** height of whatever a foot lands on: floor, vein or root */
  high(x, z) { return this.read(this.H, x, z); }
  away(x, z) { const e = .08, a = this.dist(x + e, z) - this.dist(x - e, z), b = this.dist(x, z + e) - this.dist(x, z - e), l = Math.hypot(a, b) || 1; return [a / l, b / l]; }
  /** room left around a body: negative = it is inside something */
  room(x, z, yaw, s) { let m = 1e9; for (const [cx, cz, r] of circles(x, z, yaw, s)) m = Math.min(m, this.dist(cx, cz) - r); return m; }

  /** Shortest walk for a body of radius r around everything solid and around the circles in `others`. null = no way. */
  path(from, to, r, others = []) {
    const G = .25, W = Math.floor((NX - 1) * CELL / G), H = Math.floor((NZ - 1) * CELL / G), X = i => X0 + (i + .5) * G, Z = j => Z0 + (j + .5) * G, cell = p => Math.min(H - 1, Math.max(0, Math.floor((p.z - Z0) / G))) * W + Math.min(W - 1, Math.max(0, Math.floor((p.x - X0) / G)));
    const room = (x, z) => { let d = this.dist(x, z) - r; for (const o of others) d = Math.min(d, Math.hypot(o[0] - x, o[1] - z) - o[2] - r); return d; }, near = (x, z) => Math.hypot(x - from.x, z - from.z) < r * .8 || Math.hypot(x - to.x, z - to.z) < r * .8;
    const memo = new Float32Array(W * H).fill(NaN), at = k => { if (Number.isNaN(memo[k])) { const x = X(k % W), z = Z((k / W) | 0), d = room(x, z); memo[k] = d < 0 ? (near(x, z) ? 4 : -1) : d < .35 ? 1 + (.35 - d) * 2.4 : 1; } return memo[k]; };
    const a = cell(from), b = cell(to), cost = new Float32Array(W * H).fill(1e9), back = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H), heap = [[0, a]], bx = b % W, bz = (b / W) | 0; cost[a] = 0;
    const push = n => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t; };
    while (heap.length) { const k = pop()[1]; if (done[k]) continue; done[k] = 1; if (k === b) break; const i = k % W, j = (k / W) | 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = i + dx, z = j + dz; if ((!dx && !dz) || x < 0 || z < 0 || x >= W || z >= H) continue; const n = z * W + x; if (done[n]) continue; const c = at(n); if (c < 0) continue; const g = cost[k] + c * (dx && dz ? 1.414 : 1); if (g < cost[n]) { cost[n] = g; back[n] = k; push([g + Math.hypot(x - bx, z - bz), n]); } } }
    if (a !== b && back[b] < 0) return null; const pts = [{ x: to.x, z: to.z }]; for (let k = back[b]; k >= 0 && k !== a; k = back[k]) pts.push({ x: X(k % W), z: Z((k / W) | 0) }); pts.push({ x: from.x, z: from.z }); pts.reverse();
    const free = (p, q) => { const l = Math.hypot(q.x - p.x, q.z - p.z), n = Math.ceil(l / .1); for (let i = 1; i < n; i++) { const x = p.x + (q.x - p.x) * i / n, z = p.z + (q.z - p.z) * i / n; if (room(x, z) < .02 && !near(x, z)) return false; } return true; };
    const out = []; let i = 0; while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !free(pts[i], pts[j])) j--; out.push(pts[j]); i = j; } return out;
  }
}
