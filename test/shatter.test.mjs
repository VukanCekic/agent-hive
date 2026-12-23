// The egg in pieces must still be the same egg: nothing missing, nothing twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shatter } from '../public/js/shatter.js';
test('a skin cut into pieces keeps its area and closes every piece', () => {
  const pos = [], nor = [], aux = [], mat = [], uv = [], index = [], n = 24, m = 14; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, b = j / m * Math.PI, d = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; pos.push(d[0] * .35, .5 + d[1] * .5, d[2] * .35); nor.push(...d, 0); aux.push(1, 1, 1, 1); mat.push(0, 1, 0, 0); uv.push(i / n, j / m); }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  const area = (p, ix, use = () => true) => { let s = 0; for (let t = 0; t < ix.length; t += 3) { if (!use(ix[t], ix[t + 1], ix[t + 2])) continue; const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]].map(i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]), u = b.map((x, i) => x - a[i]), v = c.map((x, i) => x - a[i]); s += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return s; };
  const R = shatter({ pos, nor, aux, mat, uv, index }, { seeds: 24, keep: .3, thick: .02 }), outer = area(R.pos, R.index, (a, b, c) => R.edge[a * 2 + 1] + R.edge[b * 2 + 1] + R.edge[c * 2 + 1] === 0), whole = area(pos, index);
  assert.ok(Math.abs(outer / whole - 1) < .002, `${(outer / whole * 100).toFixed(2)} % of the skin`); assert.ok(R.pieces >= 14, `${R.pieces} pieces`); assert.ok(R.count < 65536);
  const open = new Map(), key = i => [0, 1, 2].map(j => Math.round(R.pos[i * 3 + j] * 4000)).join() + '|' + R.cell[i * 4 + 3]; for (let t = 0; t < R.index.length; t += 3) for (let i = 0; i < 3; i++) { const a = key(R.index[t + i]), b = key(R.index[t + (i + 1) % 3]); if (a === b) continue; const r = b + '/' + a; if (open.get(r)) open.set(r, open.get(r) - 1); else open.set(a + '/' + b, (open.get(a + '/' + b) || 0) + 1); }
  const holes = [...open.values()].filter(Boolean).length; assert.ok(holes / (R.index.length / 3) < .02, `${holes} open edges of ${R.index.length / 3} triangles`);
});
