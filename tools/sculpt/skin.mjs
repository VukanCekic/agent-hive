// Fine surface detail. The sculpts are formulas, so detail can be read from them at any resolution: this walks every texel
// of a model's unwrapped surface, puts the true surface normal there, adds a height pattern that fits the material
// (cracked grooved horn, armour scales, veined skin, bubbles) and stores normal, occlusion and tone.
import fs from 'node:fs';
import { V, clamp, mix, smooth, noise, fbm } from './sdf.mjs';
const H = (x, y, z, k) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 & 1274126177) ^ Math.imul(k, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const C = [0, 0, 0];
function cells(x, y, z) { // nearest and second nearest cell centre, and a number per cell
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let a = 9, b = 9, id = 0;
  for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = xi + i, Y = yi + j, Z = zi + k, dx = X + .1 + .8 * H(X, Y, Z, 1) - x, dy = Y + .1 + .8 * H(X, Y, Z, 2) - y, dz = Z + .1 + .8 * H(X, Y, Z, 3) - z, d = dx * dx + dy * dy + dz * dz; if (d < a) { b = a; a = d; id = H(X, Y, Z, 4); } else if (d < b) b = d; }
  C[0] = Math.sqrt(a); C[1] = Math.sqrt(b); C[2] = id; return C;
}
const ridge = n => 1 - Math.abs(n);
/** height in units of the grain g, and tone (0 dark .. 1 light, .5 neutral) */
function pattern(M, x, y, z, g, L, out) {
  const X = x / g, Y = y / g, Z = z / g; let h = 0, tone = 0;
  if (M[0] > .02) { const c = cells(X * .95 + noise(X * .5, Y * .5, Z * .5) * .35, Y * .95, Z * .95), gap = smooth(.02, .15, c[1] - c[0]), dome = 1 - c[0] * c[0] * .9, area = smooth(-.35, .20, noise(X * .17 + 3, Y * .17, Z * .17)); const f = fbm(X * 3.1, Y * 3.1, Z * 3.1, 3), id = c[2];
    const wear = smooth(.1, .6, fbm(X * .6 + 9, Y * .6, Z * .6, 3)); const c2 = cells(X * 2.3 + 11, Y * 2.3, Z * 2.3), g2 = smooth(.02, .16, c2[1] - c2[0]); h += M[0] * (area * (.120 * gap + .09 * dome * gap + .05 * id) + (1 - area) * .050 * g2 + area * .018 * g2 + (1 - area) * .03 * ridge(noise(X * 1.3, Y * 1.3, Z * 1.3)) + .040 * f); tone += M[0] * (.50 + area * ((gap - 1) * .30 + (id - .5) * .24) + (1 - area) * (g2 - 1) * .16 + f * .16 + wear * .16); }
  if (M[2] > .02) { let r1, r2, w; if (L) { const an = Math.atan2(L.v, L.u), R = Math.max(.35, L.r / g), cx = Math.cos(an) * R * 1.9, cy = Math.sin(an) * R * 1.9; w = L.len / g; r1 = ridge(noise(cx, cy, w * .16)); r2 = ridge(noise(cx * 2.3 + 5, cy * 2.3, w * .30)); } else { w = Y; r1 = ridge(noise(X * 1.5, Y * .25, Z * 1.5)); r2 = ridge(noise(X * 3.2, Y * .5, Z * 3.2)); }
    const ck = Math.abs(fbm(X * .55 + 4, Y * .55, Z * .55, 3) + .10 * noise(X * 3, Y * 3, Z * 3)), crack = (1 - smooth(.008, .035, ck)) * smooth(-.2, .25, noise(X * .3, Y * .3 + 8, Z * .3)), ring = .5 + .5 * Math.sin(w * 2.6 + 2.2 * noise(X * .5, Y * .5, Z * .5)); const pit = smooth(.30, .16, cells(X * 2.6, Y * 2.6, Z * 2.6)[0]) * smooth(.1, .5, noise(X * .5 + 2, Y * .5, Z * .5));
    h += M[2] * (.135 * r1 * r1 + .060 * r2 + .030 * ring - .13 * crack - .06 * pit); tone += M[2] * (.27 + .34 * r1 + .17 * r2 - .34 * crack - .16 * pit + .10 * fbm(X * .8, Y * .8, Z * .8, 3)); }
  if (M[1] > .02) { const wx = noise(X * .5, Y * .5, Z * .5) * .9, wy = noise(X * .5 + 7, Y * .5, Z * .5) * .9; const v1 = Math.pow(ridge(noise(X * .50 + wx, Y * .50 + wy, Z * .50)), 9), v2 = Math.pow(ridge(noise(X * 1.25 + wy, Y * 1.25 + wx, Z * 1.25)), 8), wr = ridge(noise(X * 2.6, Y * 2.6, Z * 2.6)); h += M[1] * (.17 * v1 + .085 * v2 + .045 * wr); tone += M[1] * (.40 + .32 * v1 + .18 * v2 + .12 * (wr - .5)); }
  if (M[3] > .02) { const c = cells(X * 1.1, Y * 1.1, Z * 1.1), r = Math.max(0, 1 - c[0] * 1.15); h += M[3] * .20 * Math.sqrt(r); tone += M[3] * (.35 + .45 * r + .1 * c[2]); }
  out[0] = h * g; out[1] = tone;
}
export const RAW = process.env.SKIN_DIR || 'skin-tmp';
export function saveRaw(name, B, meta, o) {
  const f = `${RAW}/${name}`; fs.mkdirSync(RAW, { recursive: true }); const parts = { pos: Float32Array.from(B.pos), tri: Uint32Array.from(B.tri), nor: B.nor, aux: B.aux, mat: B.mat, si: B.si, sw: B.sw };
  for (const k in parts) fs.writeFileSync(`${f}.${k}`, Buffer.from(parts[k].buffer, parts[k].byteOffset, parts[k].byteLength)); fs.writeFileSync(`${f}.json`, JSON.stringify({ meta, skin: o.skin !== false, out: o.out }));
}
export const loadRaw = name => { const f = `${RAW}/${name}`, rd = (k, T) => { const b = fs.readFileSync(`${f}.${k}`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }; return { pos: rd('pos', Float32Array), tri: rd('tri', Uint32Array), nor: rd('nor', Int8Array), aux: rd('aux', Uint8Array), mat: rd('mat', Uint8Array), si: rd('si', Uint8Array), sw: rd('sw', Uint8Array), uv: rd('uv', Float32Array), ...JSON.parse(fs.readFileSync(`${f}.json`)) }; };
/** one worker's share of the texels: part "i/n" */
export function skinPart(name, S, o) {
  const [pi, pn] = process.env.SKIN.split('/').map(Number), N = o.tex || 1024, g = o.grain || .1, B = loadRaw(name), out = new Uint8Array(N * N * 5), e = o.fine || g * .045, t0 = Date.now(), sd = S.detail; S.detail = null; let cnt = 0;
  for (const p of S.p) if (p.local && p.S) { let l = 0; p.cum = p.S.map((s, i) => { if (i) l += Math.hypot(s[0] - p.S[i - 1][0], s[1] - p.S[i - 1][1], s[2] - p.S[i - 1][2]); return l; }); }
  const P = i => [B.pos[i * 3], B.pos[i * 3 + 1], B.pos[i * 3 + 2]], Nn = i => [B.nor[i * 4] / 127, B.nor[i * 4 + 1] / 127, B.nor[i * 4 + 2] / 127], o1 = [0, 0], o2 = [0, 0], o3 = [0, 0];
  for (let t = pi; t < B.tri.length / 3; t += pn) {
    const ia = B.tri[t * 3], ib = B.tri[t * 3 + 1], ic = B.tri[t * 3 + 2], a = P(ia), b = P(ib), c = P(ic), na = Nn(ia), nb = Nn(ib), nc = Nn(ic); const u = i => [B.uv[(t * 3 + i) * 2] * N - .5, B.uv[(t * 3 + i) * 2 + 1] * N - .5], A = u(0), Bb = u(1), Cc = u(2);
    const den = (Bb[0] - A[0]) * (Cc[1] - A[1]) - (Cc[0] - A[0]) * (Bb[1] - A[1]); if (Math.abs(den) < 1e-9) continue; const e1 = V.sub(b, a), e2 = V.sub(c, a); // tangent frame from the unwrap
    let T = V.mul(V.sub(V.mul(e1, Cc[1] - A[1]), V.mul(e2, Bb[1] - A[1])), 1 / den), Bt = V.mul(V.sub(V.mul(e2, Bb[0] - A[0]), V.mul(e1, Cc[0] - A[0])), 1 / den);
    const ce = V.mul(V.add(V.add(a, b), c), 1 / 3), R = Math.max(V.len(V.sub(a, ce)), V.len(V.sub(b, ce)), V.len(V.sub(c, ce))), near = S.near(...ce, R + g * 1.6 + S.soft), F = (x, y, z) => S.eval(x, y, z, near), adds = near.filter(p => p.op === 0), marks = near.filter(p => p.op === 2 || (p.op === 1 && p.mat));
    const x0 = Math.max(0, Math.floor(Math.min(A[0], Bb[0], Cc[0]) - .6)), x1 = Math.min(N - 1, Math.ceil(Math.max(A[0], Bb[0], Cc[0]) + .6)), y0 = Math.max(0, Math.floor(Math.min(A[1], Bb[1], Cc[1]) - .6)), y1 = Math.min(N - 1, Math.ceil(Math.max(A[1], Bb[1], Cc[1]) + .6)), tol = -.6 / Math.max(1, Math.sqrt(Math.abs(den)));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      let w1 = ((i - A[0]) * (Cc[1] - A[1]) - (Cc[0] - A[0]) * (j - A[1])) / den, w2 = ((Bb[0] - A[0]) * (j - A[1]) - (i - A[0]) * (Bb[1] - A[1])) / den, w0 = 1 - w1 - w2; if (w0 < tol || w1 < tol || w2 < tol) continue; const inside = w0 >= 0 && w1 >= 0 && w2 >= 0, q = (j * N + i) * 5; if (!inside && out[q + 4]) continue;
      let x = a[0] * w0 + b[0] * w1 + c[0] * w2, y = a[1] * w0 + b[1] * w1 + c[1] * w2, z = a[2] * w0 + b[2] * w1 + c[2] * w2; let n = V.norm([na[0] * w0 + nb[0] * w1 + nc[0] * w2, na[1] * w0 + nb[1] * w1 + nc[1] * w2, na[2] * w0 + nb[2] * w1 + nc[2] * w2]);
      const d0 = clamp(F(x, y, z), -g * .3, g * .3); x -= n[0] * d0; y -= n[1] * d0; z -= n[2] * d0;
      const k1 = F(x + e, y - e, z - e), k2 = F(x - e, y - e, z + e), k3 = F(x - e, y + e, z - e), k4 = F(x + e, y + e, z + e); let s = V.norm([k1 - k2 - k3 + k4, -k1 - k2 + k3 + k4, -k1 + k2 - k3 + k4]); if (V.dot(s, n) < .15 || !(s[0] === s[0])) s = n;
      // material here, and the limb it belongs to
      let dm = 1e9, top = null; const ds = adds.map(p => { const d = p.d(x, y, z); if (d < dm) { dm = d; top = p; } return d; }), M = [0, 0, 0, 0]; let tw = 0; for (let k = 0; k < adds.length; k++) { const w = Math.exp(-(ds[k] - dm) / (S.msoft * .6)); if (w < 1e-3) continue; const mt = typeof adds[k].mat === 'function' ? adds[k].mat(x, y, z, s) : adds[k].mat; for (let f = 0; f < 4; f++) M[f] += w * mt[f]; tw += w; } for (let f = 0; f < 4; f++) M[f] /= tw || 1;
      for (const p of marks) { const d = p.op === 1 ? Math.abs(p.d(x, y, z)) - .002 : p.d(x, y, z), am = (p.amt ?? 1) * (1 - smooth(-p.k * .5, p.k * .5, d)); if (am > 0) { const mt = typeof p.mat === 'function' ? p.mat(x, y, z, s) : p.mat; for (let f = 0; f < 4; f++) M[f] = mix(M[f], mt[f], am); } }
      let tx = V.norm(V.sub(T, V.mul(s, V.dot(T, s)))), bx = V.cross(s, tx); const lo = (X, Y, Z) => { if (!top?.cum) return null; const l = top.local(X, Y, Z), f = l.t * (top.cum.length - 1), k = Math.min(top.cum.length - 2, Math.floor(f)); l.len = mix(top.cum[k], top.cum[k + 1], f - k); return l; }; const h = g * .035;
      pattern(M, x, y, z, g, lo(x, y, z), o1); pattern(M, x + tx[0] * h, y + tx[1] * h, z + tx[2] * h, g, lo(x + tx[0] * h, y + tx[1] * h, z + tx[2] * h), o2); pattern(M, x + bx[0] * h, y + bx[1] * h, z + bx[2] * h, g, lo(x + bx[0] * h, y + bx[1] * h, z + bx[2] * h), o3);
      const gx = clamp((o2[0] - o1[0]) / h, -1.6, 1.6), gy = clamp((o3[0] - o1[0]) / h, -1.6, 1.6), r = V.norm([s[0] - gx * tx[0] - gy * bx[0], s[1] - gx * tx[1] - gy * bx[1], s[2] - gx * tx[2] - gy * bx[2]]);
      let ao = 1; for (const [f, w] of [[.25, .35], [.7, .5], [1.5, .6]]) { const l = f * g; ao *= 1 - w * (1 - clamp(F(x + s[0] * l, y + s[1] * l, z + s[2] * l) / l)); } const cur = (k1 + k2 + k3 + k4) / (4 * e); ao *= clamp(.80 + o1[0] / g * 1.5, .45, 1.08);
      // into the unwrap's own frame, the way the page's shader rebuilds it
      let tt = V.norm(V.sub(T, V.mul(n, V.dot(T, n)))), bb = V.norm(V.sub(Bt, V.mul(n, V.dot(Bt, n)))); const nz = V.dot(r, n), px = V.dot(r, tt), k = V.dot(tt, bb), py = (V.dot(r, bb) - k * px) / Math.max(.2, 1 - k * k), qx = px - k * py;
      out[q] = clamp(.5 + .5 * qx) * 255; out[q + 1] = clamp(.5 + .5 * py) * 255; out[q + 2] = clamp(ao) * 255; out[q + 3] = clamp(o1[1] + clamp(cur * .9, -.18, .22)) * 255; out[q + 4] = inside ? 255 : Math.max(out[q + 4], 1); cnt++;
    }
  }
  S.detail = sd; fs.writeFileSync(`${RAW}/${name}.part${pi}`, out); console.log(name, `part ${pi}/${pn}`, cnt, 'texels', Date.now() - t0, 'ms');
}
