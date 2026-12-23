// The living ground: a seamless tile with thick branching veins, blisters, leathery scales and wet hollows.
// Usage: node floor.mjs <out.raw> [size]. finish.py style packing happens in floor.py.
import fs from 'node:fs'; import os from 'node:os'; try { os.setPriority(process.pid, 10); } catch {}
const [,, out, sz] = process.argv, N = +sz || 2048, cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, sm = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const H = (x, y, k) => { let h = Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263) ^ Math.imul(k, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }, md = (a, n) => ((a % n) + n) % n;
const ns = (u, v, p, k) => { const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const h = (I, J) => H(md(I, p), md(J, p), k) * 2 - 1; return mix(mix(h(i, j), h(i + 1, j), a), mix(h(i, j + 1), h(i + 1, j + 1), a), b); };
const fb = (u, v, p, o, k) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * ns(u, v, p << i, k + i); a *= .5; } return s; }; const R = [0, 0, 0, 0];
const cell = (u, v, p, k) => { const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9, id = 0; for (let J = -1; J < 2; J++) for (let I = -1; I < 2; I++) { const X = md(i + I, p), Y = md(j + J, p), dx = i + I + .12 + .76 * H(X, Y, k) - x, dy = j + J + .12 + .76 * H(X, Y, k + 1) - y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; id = H(X, Y, k + 2); } else if (d < b) b = d; } R[0] = Math.sqrt(a); R[1] = Math.sqrt(b); R[2] = id; return R; };
const hgt = new Float32Array(N * N), tone = new Float32Array(N * N); const t0 = Date.now();
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const u = i / N, v = j / N, wx = fb(u, v, 5, 3, 10) * .085, wy = fb(u, v, 5, 3, 20) * .085, U = u + wx, V = v + wy; const land = fb(u, v, 4, 3, 30); // broad swell: hollows and high ground
  const n1 = Math.abs(ns(U, V, 5, 40)), n2 = Math.abs(ns(U + .3, V, 11, 41)), n3 = Math.abs(ns(U, V + .3, 24, 42)); const v1 = sm(.17, .0, n1), v2 = sm(.15, .0, n2) * (1 - v1 * .7), v3 = sm(.14, .0, n3) * .8; // three sizes of veins
  const c = cell(u + wx * .25, v + wy * .25, 58, 50), gap = sm(.03, .20, c[1] - c[0]), sid = c[2], dome = 1 - c[0] * c[0]; const lea = sm(-.12, .22, fb(u, v, 6, 3, 60)); // leather scales
  const q = cell(u, v, 17, 70), big = q[2] > .60 ? (q[2] - .60) / .40 : 0, r = q[0] / (.20 + .24 * big), bl = big && r < 1 ? Math.sqrt(1 - r * r) : 0, dim = big && r < .34 ? 1 - r / .34 : 0, ring = big ? sm(.35, 0, Math.abs(r - 1.12)) : 0; // blisters with a dimple
  const f = fb(u, v, 40, 4, 80);
  let h = land * .62 + v1 * (.50 + .10 * Math.sin((U + V) * 190 + n1 * 9)) + v2 * .24 + v3 * .085 + lea * (gap * .075 + dome * gap * .05 + (sid - .5) * .04) + (1 - lea) * .05 * (1 - Math.abs(ns(U, V, 60, 81))) + bl * (.20 + .26 * big) - dim * .13 - ring * .07 + f * .05;
  let t = .40 + land * .16 + v1 * .26 + v2 * .16 + v3 * .07 + lea * ((gap - 1) * .22 + (sid - .5) * .12) + bl * .22 - dim * .20 - ring * .16 + f * .14; const pool = -.20, wet = sm(pool + .05, pool - .03, h); if (h < pool) h = pool + (h - pool) * .06; t = mix(t, .06, wet); // standing slime lies flat and dark
  hgt[j * N + i] = h; tone[j * N + i] = t;
}
const O = Buffer.alloc(N * N * 8); for (let i = 0; i < N * N; i++) { O.writeFloatLE(hgt[i], i * 8); O.writeFloatLE(tone[i], i * 8 + 4); } fs.writeFileSync(out, O); console.log('floor', N, Date.now() - t0, 'ms');
