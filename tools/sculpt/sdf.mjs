// Small offline sculpting kit: signed distance fields -> surface nets -> quadric decimation
// -> baked ambient occlusion, thickness, cavity, material weights and bone weights.
import os from 'node:os';
import fs from 'node:fs';
import { skinPart, saveRaw, loadRaw } from './skin.mjs';
try { os.setPriority(process.pid, 10); } catch {}

export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// value noise, cheap and good enough for organic irregularity
const P = new Uint8Array(512);
{ let s = 1337; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const h3 = (x, y, z) => P[P[P[x & 255] + (y & 255)] + (z & 255)] / 127.5 - 1;
export function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = mix;
  return l(l(l(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), l(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v),
    l(l(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), l(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v), w);
}
export const fbm = (x, y, z, o = 4) => { let a = .5, s = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.3; a *= .5; } return s; };

export const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export const smax = (a, b, k) => -smin(-a, -b, k);

// ---------- primitives: each returns {d(x,y,z), b:[cx,cy,cz,r]} ----------
export function ellipsoid(c, r, rot = null) { // rot: [ax,ay,az] euler radians (applied inverse)
  let R = null; if (rot) R = eulerInv(rot);
  const f = (x, y, z) => {
    x -= c[0]; y -= c[1]; z -= c[2];
    if (R) { const a = R[0] * x + R[1] * y + R[2] * z, b = R[3] * x + R[4] * y + R[5] * z, d = R[6] * x + R[7] * y + R[8] * z; x = a; y = b; z = d; }
    const k0 = Math.hypot(x / r[0], y / r[1], z / r[2]); const k1 = Math.hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2]));
    return k1 < 1e-9 ? -Math.min(...r) : k0 * (k0 - 1) / k1;
  };
  return { d: f, b: [...c, Math.max(...r)] };
}
export function eulerInv([a, b, c]) { // inverse of Rz*Ry*Rx
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  const m = [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca];
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}
export function torus(c, n, R, r, squash = 1) {
  n = V.norm(n);
  return { d: (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; const h = x * n[0] + y * n[1] + z * n[2]; const px = x - h * n[0], py = y - h * n[1], pz = z - h * n[2]; const q = Math.hypot(px, py, pz) - R; return Math.hypot(q, h * squash) - r; }, b: [...c, R + r] };
}
export function cylinder(c, n, R, hh, round = .02) {
  n = V.norm(n);
  return { d: (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; const h = x * n[0] + y * n[1] + z * n[2]; const q = Math.sqrt(Math.max(0, x * x + y * y + z * z - h * h)); const dx = q - R + round, dy = Math.abs(h) - hh + round; return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - round; }, b: [...c, Math.hypot(R, hh)] };
}
export function box(c, h, round = .02, rot = null) {
  const R = rot ? eulerInv(rot) : null;
  return { d: (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; if (R) { const a = R[0] * x + R[1] * y + R[2] * z, b = R[3] * x + R[4] * y + R[5] * z, e = R[6] * x + R[7] * y + R[8] * z; x = a; y = b; z = e; } const dx = Math.abs(x) - h[0] + round, dy = Math.abs(y) - h[1] + round, dz = Math.abs(z) - h[2] + round; return Math.min(Math.max(dx, dy, dz), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) - round; }, b: [...c, V.len(h)] };
}
const cr = (p0, p1, p2, p3, t) => { const a = 2 * p1, b = p2 - p0, c = 2 * p0 - 5 * p1 + 4 * p2 - p3, d = -p0 + 3 * p1 - 3 * p2 + p3; return .5 * (a + (b + (c + d * t) * t) * t); };
export function spline(pts, n) { // catmull-rom through control rows (any width)
  const out = []; const m = pts.length - 1;
  for (let i = 0; i <= n; i++) { const u = i / n * m; const k = Math.min(m - 1, Math.floor(u)); const t = u - k; const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(m, k + 2)]; out.push(p1.map((_, j) => cr(p0[j], p1[j], p2[j], p3[j], t))); }
  return out;
}
/** Tube along a spline. pts: [x,y,z,r]. opts: up (vector that fixes the frame), sx, sy (section scale side/up),
 *  mod(t, ang) radius multiplier, blade: wedge section with the sharp edge towards +side*edge */
let MINR = 0; export const setMinR = v => { MINR = v; };
export function tube(pts, o = {}) {
  const minR = o.minR ?? MINR;
  const n = o.n || Math.max(8, (pts.length - 1) * 8), S = spline(pts, n), up = o.up || [0, 1, 0];
  const T = [], N = [], B = [];
  for (let i = 0; i <= n; i++) { const a = S[Math.max(0, i - 1)], b = S[Math.min(n, i + 1)]; const t = V.norm(V.sub(b, a)); let s = V.cross(t, up); const pv = N[i - 1]; if (V.len(s) < .12) { const g = pv || (Math.abs(t[2]) < .8 ? V.cross(t, [0, 0, 1]) : V.cross(t, [1, 0, 0])); s = V.sub(g, V.mul(t, V.dot(g, t))); } s = V.norm(s); if (pv && V.dot(pv, s) < 0) s = V.mul(s, -1); T.push(t); N.push(s); B.push(V.norm(V.cross(s, t))); }
  const sx = o.sx ?? 1, sy = o.sy ?? 1, mod = o.mod, fsx = typeof sx === 'function' ? sx : () => sx, fsy = typeof sy === 'function' ? sy : () => sy;
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], rm = 0;
  for (let i = 0; i <= n; i++) { const s = S[i]; for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], s[j]); mx[j] = Math.max(mx[j], s[j]); } rm = Math.max(rm, s[3] * Math.max(fsx(i / n), fsy(i / n), 1) * (o.pad || 1.2)); }
  const c = V.mul(V.add(mn, mx), .5);
  const near = (x, y, z) => { let bd = 1e9, bi = 0, bt = 0; for (let i = 0; i < n; i++) { const a = S[i], b = S[i + 1]; const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2]; let t = (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez + 1e-12); t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = px - ex * t, qy = py - ey * t, qz = pz - ez * t; const d = qx * qx + qy * qy + qz * qz; if (d < bd) { bd = d; bi = i; bt = t; } } return [bi, bt]; };
  const param = (x, y, z) => { const [i, t] = near(x, y, z); return (i + t) / n; };
  const local = (x, y, z) => {
    const [i, t] = near(x, y, z), a = S[i], b = S[i + 1]; const px = x - mix(a[0], b[0], t), py = y - mix(a[1], b[1], t), pz = z - mix(a[2], b[2], t);
    const l = (A) => (px * mix(A[i][0], A[i + 1][0], t) + py * mix(A[i][1], A[i + 1][1], t) + pz * mix(A[i][2], A[i + 1][2], t));
    return { u: l(N), v: l(B), w: l(T), t: (i + t) / n, r: mix(a[3], b[3], t) };
  };
  const d = (x, y, z) => {
    const L = local(x, y, z); let r = Math.max(1e-4, L.r); if (mod) r *= mod(L.t, Math.atan2(L.v, L.u));
    const ru = Math.max(minR, r * fsx(L.t)), rv = Math.max(minR, r * fsy(L.t));
    if (o.blade) { // wedge: spine at -edge, sharp edge at +edge
      const e = o.blade, s = clamp((L.u * e / ru + 1) / 2); const th = rv * (o.profile ? o.profile(s) : Math.pow(1 - s, .75) * smooth(-.02, .16, s + .06)); const du = Math.abs(L.u) - ru, dv = Math.abs(L.v) - th; const dw = Math.abs(L.w) - .001;
      const o2 = Math.hypot(Math.max(du, 0), Math.max(dv * .9, 0), Math.max(dw, 0)); return o2 > 0 ? o2 : Math.max(du, dv * .9);
    }
    const rw = Math.min(ru, rv); const a = L.u / ru, b = L.v / rv, e = L.w / rw; const k0 = Math.hypot(a, b, e), k1 = Math.hypot(a / ru, b / rv, e / rw); return k1 < 1e-9 ? -rw : k0 * (k0 - 1) / k1;
  };
  return { d, param, local, b: [...c, V.len(V.sub(mx, c)) + rm], S };
}
export const field = (d, b) => ({ d, b });

// ---------- sculpt: ordered list of operations ----------
export class Sculpt {
  constructor(o = {}) { this.p = []; this.soft = o.soft || .05; this.msoft = o.msoft || this.soft * .35; this.detail = o.detail || null; }
  add(s, o = {}) { this.p.push({ ...s, op: 0, k: o.k ?? .06, bone: o.bone ?? 0, mat: o.mat || [1, 0, 0, 0] }); return this; }
  cut(s, o = {}) { this.p.push({ ...s, op: 1, k: o.k ?? .03, mat: o.mat || null, bone: -1 }); return this; }
  paint(s, o = {}) { this.p.push({ ...s, op: 2, k: o.k ?? .05, mat: o.mat, bone: -1, amt: o.amt ?? 1 }); return this; }
  eval(x, y, z, L = this.p) { let d = 1e3; for (let i = 0; i < L.length; i++) { const p = L[i]; if (p.op === 0) d = smin(d, p.d(x, y, z), p.k); else if (p.op === 1) d = smax(d, -p.d(x, y, z), p.k); } if (this.detail && d < .5) d += this.detail(x, y, z); return d; }
  near(x, y, z, R) { // primitives that can matter inside a ball
    return this.p.filter(p => Math.hypot(x - p.b[0], y - p.b[1], z - p.b[2]) - p.b[3] < R + p.k * 2);
  }
  /** walk from p along dir until the surface is hit */
  snap(p, dir) { dir = V.norm(dir); let q = p; for (let i = 0; i < 60; i++) { const d = this.eval(...q); if (Math.abs(d) < 1e-4) break; q = V.add(q, V.mul(dir, d * .8)); } return q; }
  bounds(pad) { let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const p of this.p) if (p.op === 0) for (let j = 0; j < 3; j++) { a[j] = Math.min(a[j], p.b[j] - p.b[3]); b[j] = Math.max(b[j], p.b[j] + p.b[3]); } return [a.map(v => v - pad), b.map(v => v + pad)]; }
}

// ---------- surface nets ----------
export function mesh(S, vox, box = null) {
  const [lo, hi] = box || S.bounds(vox * 3); const nx = Math.ceil((hi[0] - lo[0]) / vox) + 1, ny = Math.ceil((hi[1] - lo[1]) / vox) + 1, nz = Math.ceil((hi[2] - lo[2]) / vox) + 1;
  const G = new Float32Array(nx * ny * nz).fill(1); const id = (i, j, k) => i + nx * (j + ny * k); const BS = 8; const R = BS * vox * .5 * 1.7321;
  let act = 0;
  for (let bk = 0; bk < nz; bk += BS) for (let bj = 0; bj < ny; bj += BS) for (let bi = 0; bi < nx; bi += BS) {
    const cx = lo[0] + (bi + BS / 2) * vox, cy = lo[1] + (bj + BS / 2) * vox, cz = lo[2] + (bk + BS / 2) * vox; const L = S.near(cx, cy, cz, R + vox * 2);
    const i1 = Math.min(nx, bi + BS), j1 = Math.min(ny, bj + BS), k1 = Math.min(nz, bk + BS);
    if (!L.some(p => p.op === 0)) continue; const dc = S.eval(cx, cy, cz, L);
    if (Math.abs(dc) > R * 2.2 + vox) { if (dc < 0) for (let k = bk; k < k1; k++) for (let j = bj; j < j1; j++) for (let i = bi; i < i1; i++) G[id(i, j, k)] = -1; continue; }
    act++;
    for (let k = bk; k < k1; k++) for (let j = bj; j < j1; j++) for (let i = bi; i < i1; i++) G[id(i, j, k)] = S.eval(lo[0] + i * vox, lo[1] + j * vox, lo[2] + k * vox, L);
  }
  const vi = new Int32Array(nx * ny * nz).fill(-1), pos = [], tri = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = id(i, j, k); let m = 0; const g = []; for (let c = 0; c < 8; c++) { const v = G[a + (c & 1) + ((c >> 1) & 1) * nx + ((c >> 2) & 1) * nx * ny]; g.push(v); if (v < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue; let sx = 0, sy = 0, sz = 0, n = 0;
    for (let c = 0; c < 8; c++) for (let ax = 0; ax < 3; ax++) { const e = c | (1 << ax); if (e === c) continue; const u = g[c], w = g[e]; if ((u < 0) === (w < 0)) continue; const t = u / (u - w); sx += (c & 1) + (ax === 0 ? t : 0); sy += ((c >> 1) & 1) + (ax === 1 ? t : 0); sz += ((c >> 2) & 1) + (ax === 2 ? t : 0); n++; }
    vi[a] = pos.length / 3; pos.push(lo[0] + (i + sx / n) * vox, lo[1] + (j + sy / n) * vox, lo[2] + (k + sz / n) * vox);
  }
  const q = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) tri.push(a, b, c, a, c, d); else tri.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = id(i, j, k), s = G[a] < 0;
    if (s !== G[a + 1] < 0) q(vi[a - nx - nx * ny], vi[a - nx * ny], vi[a], vi[a - nx], s);
    if (s !== G[a + nx] < 0) q(vi[a - 1 - nx * ny], vi[a - 1], vi[a], vi[a - nx * ny], s);
    if (s !== G[a + nx * ny] < 0) q(vi[a - 1 - nx], vi[a - nx], vi[a], vi[a - 1], s);
  }
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), info: `${nx}x${ny}x${nz} active blocks ${act}` };
}

// ---------- quadric edge collapse ----------
export function decimate(M, target, o = {}) {
  const pos = M.pos, nv = pos.length / 3, tri = M.tri; let nt = tri.length / 3; if (nt <= target) return M;
  const Q = new Float64Array(nv * 10), adj = Array.from({ length: nv }, () => []); const dead = new Uint8Array(nt), vdead = new Uint8Array(nv), ver = new Uint32Array(nv);
  const addQ = (v, a, b, c, d, w) => { const q = v * 10; Q[q] += w * a * a; Q[q + 1] += w * a * b; Q[q + 2] += w * a * c; Q[q + 3] += w * a * d; Q[q + 4] += w * b * b; Q[q + 5] += w * b * c; Q[q + 6] += w * b * d; Q[q + 7] += w * c * c; Q[q + 8] += w * c * d; Q[q + 9] += w * d * d; };
  const nrm = (a, b, c) => { const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2]; const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az, vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az; const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1e-12; return [x / l, y / l, z / l, l / 2]; };
  for (let t = 0; t < nt; t++) { const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2]; const n = nrm(a, b, c); const d = -(n[0] * pos[a * 3] + n[1] * pos[a * 3 + 1] + n[2] * pos[a * 3 + 2]); for (const v of [a, b, c]) { addQ(v, n[0], n[1], n[2], d, n[3]); adj[v].push(t); } }
  const reg = o.reg ?? 2e-4; // light pull towards even triangles
  const cost = (a, b) => { const q = i => Q[a * 10 + i] + Q[b * 10 + i]; const A = q(0), B = q(1), C = q(2), D = q(3), E = q(4), F = q(5), Gg = q(6), H = q(7), I = q(8), J = q(9);
    const ev = (x, y, z) => A * x * x + 2 * B * x * y + 2 * C * x * z + 2 * D * x + E * y * y + 2 * F * y * z + 2 * Gg * y + H * z * z + 2 * I * z + J;
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2]; const L2 = (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2;
    let best = null; const det = A * (E * H - F * F) - B * (B * H - F * C) + C * (B * F - E * C);
    if (Math.abs(det) > 1e-14) { const x = -(D * (E * H - F * F) - B * (Gg * H - F * I) + C * (Gg * F - E * I)) / det, y = -(A * (Gg * H - I * F) - D * (B * H - F * C) + C * (B * I - Gg * C)) / det, z = -(A * (E * I - F * Gg) - B * (B * I - Gg * C) + D * (B * F - E * C)) / det; const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2; if ((x - mx) ** 2 + (y - my) ** 2 + (z - mz) ** 2 < L2 * 1.5) best = [ev(x, y, z), x, y, z]; }
    if (!best) for (const s of [0, .5, 1]) { const x = ax + (bx - ax) * s, y = ay + (by - ay) * s, z = az + (bz - az) * s, e = ev(x, y, z); if (!best || e < best[0]) best = [e, x, y, z]; }
    best[0] = Math.max(0, best[0]) + reg * L2 * L2 + 1e-12 * L2; return best; };
  // binary heap
  const H = []; const push = e => { let i = H.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (H[p].c <= H[i].c) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } };
  const pop = () => { const r = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let m = i; const a = 2 * i + 1, b = a + 1; if (a < H.length && H[a].c < H[m].c) m = a; if (b < H.length && H[b].c < H[m].c) m = b; if (m === i) break; [H[m], H[i]] = [H[i], H[m]]; i = m; } } return r; };
  const edge = (a, b) => { const k = cost(a, b); push({ c: k[0], a, b, va: ver[a], vb: ver[b], x: k[1], y: k[2], z: k[3] }); };
  { const seen = new Set(); for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { let a = tri[t * 3 + e], b = tri[t * 3 + (e + 1) % 3]; if (a > b) [a, b] = [b, a]; const k = a * nv + b; if (!seen.has(k)) { seen.add(k); edge(a, b); } } }
  const lock = new Uint8Array(nv); { const cnt = new Map(); for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { let a = tri[t * 3 + e], b = tri[t * 3 + (e + 1) % 3]; if (a > b) [a, b] = [b, a]; const k = a * nv + b; cnt.set(k, (cnt.get(k) || 0) + 1); } for (const [k, c] of cnt) if (c === 1) { lock[Math.floor(k / nv)] = 1; lock[k % nv] = 1; } } // open rims stay put
  let live = nt;
  while (live > target && H.length) {
    const e = pop(); if (vdead[e.a] || vdead[e.b] || ver[e.a] !== e.va || ver[e.b] !== e.vb || lock[e.a] || lock[e.b]) continue; const { a, b } = e;
    const na = new Set(), nb = new Set(); for (const t of adj[a]) if (!dead[t]) for (let i = 0; i < 3; i++) na.add(tri[t * 3 + i]); for (const t of adj[b]) if (!dead[t]) for (let i = 0; i < 3; i++) nb.add(tri[t * 3 + i]); let sh = 0; for (const v of na) if (nb.has(v) && v !== a && v !== b) sh++; if (sh !== 2) continue;
    let flip = false; for (const v of [a, b]) { for (const t of adj[v]) { if (dead[t]) continue; const i0 = tri[t * 3], i1 = tri[t * 3 + 1], i2 = tri[t * 3 + 2]; if ((i0 === a || i1 === a || i2 === a) && (i0 === b || i1 === b || i2 === b)) continue; const n0 = nrm(i0, i1, i2); const s = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]; pos[v * 3] = e.x; pos[v * 3 + 1] = e.y; pos[v * 3 + 2] = e.z; const n1 = nrm(i0, i1, i2); pos[v * 3] = s[0]; pos[v * 3 + 1] = s[1]; pos[v * 3 + 2] = s[2]; if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < .2) { flip = true; break; } } if (flip) break; }
    if (flip) continue;
    pos[a * 3] = e.x; pos[a * 3 + 1] = e.y; pos[a * 3 + 2] = e.z; for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i]; vdead[b] = 1; ver[a]++;
    for (const t of adj[b]) { if (dead[t]) continue; const has = tri[t * 3] === a || tri[t * 3 + 1] === a || tri[t * 3 + 2] === a; if (has) { dead[t] = 1; live--; } else { for (let i = 0; i < 3; i++) if (tri[t * 3 + i] === b) tri[t * 3 + i] = a; adj[a].push(t); } }
    adj[a] = adj[a].filter(t => !dead[t]); const nn = new Set(); for (const t of adj[a]) for (let i = 0; i < 3; i++) nn.add(tri[t * 3 + i]); nn.delete(a); for (const v of nn) edge(a, v);
  }
  const map = new Int32Array(nv).fill(-1), np = [], out = []; for (let t = 0; t < nt; t++) if (!dead[t]) for (let i = 0; i < 3; i++) { const v = tri[t * 3 + i]; if (map[v] < 0) { map[v] = np.length / 3; np.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); } out.push(map[v]); }
  return { pos: Float64Array.from(np), tri: Uint32Array.from(out), info: M.info };
}

// ---------- bake per vertex data ----------
export function bake(S, M, o = {}) {
  const e = o.eps || .01, aoR = o.ao || .4, thR = o.thick || .3, n = M.pos.length / 3; const nor = new Int8Array(n * 4), aux = new Uint8Array(n * 4), mat = new Uint8Array(n * 4), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  const dirs = []; { const g = Math.PI * (3 - Math.sqrt(5)); const K = 14; for (let i = 0; i < K; i++) { const y = 1 - (i + .5) / K * .92, r = Math.sqrt(1 - y * y); dirs.push([Math.cos(g * i) * r, y, Math.sin(g * i) * r]); } }
  for (let i = 0; i < n; i++) {
    let x = M.pos[i * 3], y = M.pos[i * 3 + 1], z = M.pos[i * 3 + 2]; const L = S.near(x, y, z, Math.max(aoR, thR) * 1.15 + .02), F = (a, b, c) => S.eval(a, b, c, L);
    const grad = (h) => { const gx = F(x + h, y, z) - F(x - h, y, z), gy = F(x, y + h, z) - F(x, y - h, z), gz = F(x, y, z + h) - F(x, y, z - h), l = Math.hypot(gx, gy, gz) || 1; return [gx / l, gy / l, gz / l, l / (2 * h)]; };
    let N = grad(e); for (let s = 0; s < 2; s++) { const d = F(x, y, z) / Math.max(.4, N[3]); const m = clamp(d, -e * 1.5, e * 1.5); x -= N[0] * m; y -= N[1] * m; z -= N[2] * m; } M.pos[i * 3] = x; M.pos[i * 3 + 1] = y; M.pos[i * 3 + 2] = z; N = grad(e);
    let T = Math.abs(N[1]) < .9 ? V.norm(V.cross(N, [0, 1, 0])) : V.norm(V.cross(N, [1, 0, 0])), B = V.cross(N, T);
    let oc = 0, ws = 0; for (const q of dirs) { const dx = T[0] * q[0] + N[0] * q[1] + B[0] * q[2], dy = T[1] * q[0] + N[1] * q[1] + B[1] * q[2], dz = T[2] * q[0] + N[2] * q[1] + B[2] * q[2]; let v = 1; for (const h of [.12, .3, .62, 1]) { const s = h * aoR; const d = F(x + dx * s, y + dy * s, z + dz * s); v = Math.min(v, clamp(.5 + 2.2 * d / s)); if (v <= 0) break; } oc += v * q[1]; ws += q[1]; }
    let ao = oc / ws; if (o.floor !== undefined) ao *= mix(.45, 1, smooth(0, o.floorH || .5, y - o.floor));
    let th = 0; for (const h of [.25, .5, 1]) { const s = h * thR; th += clamp(-F(x - N[0] * s, y - N[1] * s, z - N[2] * s) / (s * .8)); } th /= 3;
    const c = e * 2.2; const cur = (F(x + c, y, z) + F(x - c, y, z) + F(x, y + c, z) + F(x, y - c, z) + F(x, y, z + c) + F(x, y, z - c)) / (6 * c); // >0 convex, <0 cavity
    nor.set([N[0] * 127, N[1] * 127, N[2] * 127, 0], i * 4); aux.set([ao * 255, th * 255, clamp(.5 + cur * 1.6) * 255, clamp(.5 + .5 * fbm(x * (o.nf || 3), y * (o.nf || 3), z * (o.nf || 3))) * 255], i * 4);
    // materials and bones
    const A = L.filter(p => p.op === 0), ds = A.map(p => p.d(x, y, z)), dm = Math.min(...ds); const mw = [0, 0, 0, 0], bw = new Map(); let tw = 0;
    for (let j = 0; j < A.length; j++) { const w = Math.exp(-(ds[j] - dm) / S.msoft), b = Math.exp(-(ds[j] - dm) / S.soft); if (w > 1e-4) { const m = typeof A[j].mat === 'function' ? A[j].mat(x, y, z, N) : A[j].mat; for (let q = 0; q < 4; q++) mw[q] += w * m[q]; tw += w; } if (b > .01) bw.set(A[j].bone, (bw.get(A[j].bone) || 0) + b); }
    for (let q = 0; q < 4; q++) mw[q] /= tw || 1;
    for (const p of L) if (p.op === 2 || (p.op === 1 && p.mat)) { const d = p.op === 1 ? Math.abs(p.d(x, y, z)) - .002 : p.d(x, y, z); const a = (p.amt ?? 1) * (1 - smooth(-p.k * .5, p.k * .5, d)); if (a > 0) { const m = typeof p.mat === 'function' ? p.mat(x, y, z, N) : p.mat; for (let q = 0; q < 4; q++) mw[q] = mix(mw[q], m[q], a); } }
    mat.set(mw.map(v => clamp(v) * 255), i * 4);
    const bs = [...bw].sort((a, b) => b[1] - a[1]).slice(0, 4); const bt = bs.reduce((s, b) => s + b[1], 0) || 1; let rem = 255; for (let q = 0; q < 4; q++) { const b = bs[q]; if (!b) continue; si[i * 4 + q] = b[0]; const w = Math.round(b[1] / bt * 255); sw[i * 4 + q] = Math.min(w, rem); rem -= sw[i * 4 + q]; } sw[i * 4] += rem;
  }
  return { pos: M.pos, tri: M.tri, nor, aux, mat, si, sw };
}
export function write(file, B, meta = {}, skin = true) {
  const n = B.pos.length / 3; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], B.pos[i * 3 + j]); hi[j] = Math.max(hi[j], B.pos[i * 3 + j]); }
  const q = new Uint16Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) q[i * 4 + j] = Math.round((B.pos[i * 3 + j] - lo[j]) / (hi[j] - lo[j] || 1) * 65535);
  const idx = n < 65536 ? Uint16Array.from(B.tri) : B.tri; const parts = [q, B.nor, B.aux, B.mat]; if (skin) parts.push(B.si, B.sw); if (B.uv) parts.push(B.uv); parts.push(idx);
  const head = JSON.stringify({ n, t: B.tri.length / 3, lo, hi, skin, wide: n >= 65536, uv: !!B.uv, ...meta }); const hb = Buffer.from(head.padEnd(Math.ceil(head.length / 4) * 4, ' ')); const lb = Buffer.alloc(4); lb.writeUInt32LE(hb.length);
  fs.writeFileSync(file, Buffer.concat([lb, hb, ...parts.map(p => { const b = Buffer.from(p.buffer, p.byteOffset, p.byteLength); return b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - b.length % 4)]) : b; })]));
  return `${file.split(/[\\/]/).pop()}: ${n} verts, ${B.tri.length / 3} tris, ${(fs.statSync(file).size / 1024).toFixed(0)} KB, bounds ${lo.map(v => v.toFixed(2))} .. ${hi.map(v => v.toFixed(2))}`;
}
export function buildParts(name, S, parts, o) { // several boxes at different resolution, overlapped a little and joined
  if (process.env.SKIN) return skinPart(name, S, o);
  const all = []; for (const q of parts) { const t = Date.now(); let M = mesh(S, q.vox, q.box); const raw = M.tri.length / 3; M = decimate(M, q.tris, o); all.push(bake(S, M, { ...o, ...q })); console.log(name, 'part', raw, '->', M.tri.length / 3, `${Date.now() - t} ms`); }
  const cat = (T, k) => { const r = new T(all.reduce((s, b) => s + b[k].length, 0)); let i = 0; for (const b of all) { r.set(b[k], i); i += b[k].length; } return r; }; let off = 0; const tri = []; for (const b of all) { for (const i of b.tri) tri.push(i + off); off += b.pos.length / 3; }
  const J = { pos: cat(Float64Array, 'pos'), tri: Uint32Array.from(tri), nor: cat(Int8Array, 'nor'), aux: cat(Uint8Array, 'aux'), mat: cat(Uint8Array, 'mat'), si: cat(Uint8Array, 'si'), sw: cat(Uint8Array, 'sw') }; if (o.tex) saveRaw(name, J, o.meta || {}, o);
  console.log(name, write(o.out, J, o.meta || {}, o.skin !== false));
}
export function build(name, S, o) {
  if (process.env.SKIN) return o.tex && skinPart(name, S, o);
  const t0 = Date.now(); let M = mesh(S, o.vox, o.box); const raw = M.tri.length / 3; const t1 = Date.now(); if (o.lod) { const m = decimate({ pos: M.pos.slice(), tri: M.tri.slice() }, o.lod.tris, o); console.log(name, write(o.lod.out, bake(S, m, o), o.meta || {}, o.skin !== false)); } M = decimate(M, o.tris, o); const t2 = Date.now(); const B = bake(S, M, o); if (o.tex) saveRaw(name, B, o.meta || {}, o); const r = write(o.out, B, o.meta || {}, o.skin !== false);
  console.log(name, r, `| raw ${raw} tris ${M.info} | mesh ${t1 - t0} ms, reduce ${t2 - t1} ms, bake ${Date.now() - t2} ms`);
}
/** writes the final model with its unwrap; corners that share place and unwrap share a vertex */
export function join(name, out) {
  const R = loadRaw(name), map = new Map(), src = [], uv = [], tri = new Uint32Array(R.tri.length); for (let c = 0; c < tri.length; c++) { const v = R.tri[c], a = Math.round(R.uv[c * 2] * 65535), b = Math.round(R.uv[c * 2 + 1] * 65535), k = `${v},${a >> 2},${b >> 2}`; let i = map.get(k); if (i === undefined) { i = src.length; map.set(k, i); src.push(v); uv.push(a, b); } tri[c] = i; }
  const pick = (A, n, T) => { const r = new T(src.length * n); src.forEach((v, i) => { for (let j = 0; j < n; j++) r[i * n + j] = A[v * n + j]; }); return r; };
  return write(out, { pos: pick(R.pos, 3, Float64Array), tri, nor: pick(R.nor, 4, Int8Array), aux: pick(R.aux, 4, Uint8Array), mat: pick(R.mat, 4, Uint8Array), si: pick(R.si, 4, Uint8Array), sw: pick(R.sw, 4, Uint8Array), uv: Uint16Array.from(uv) }, R.meta, R.skin);
}
