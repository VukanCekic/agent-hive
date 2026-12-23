// Shared helpers for the creature and building sculpts.
import { field, tube, smooth, smax, V } from './sdf.mjs';
export const CH = [1, 0, 0, 0], FL = [0, 1, 0, 0], BO = [0, 0, 1, 0], GL = [0, 0, 0, 1];
export const m = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
export const X = (p, s) => [p[0] * s, ...p.slice(1)];
export const saw = (t, n, p = 1.6) => { const f = t * n - Math.floor(t * n); return Math.pow(f, p) * (1 - smooth(.94, 1, f)); };
const dot = V.dot, sub = V.sub, cl = x => x < 0 ? 0 : x > 1 ? 1 : x;
/** distance to a triangle, and how near the free edge b-c the point is (0 at a, 1 on the edge) */
export function tri(a, b, c) {
  const ba = sub(b, a), cb = sub(c, b), ac = sub(a, c), n = V.cross(ba, ac), nn = dot(n, n);
  const e1 = V.cross(ba, n), e2 = V.cross(cb, n), e3 = V.cross(ac, n), l1 = dot(ba, ba), l2 = dot(cb, cb), l3 = dot(ac, ac);
  const h = Math.sqrt(nn / l2), ne = V.norm(V.cross(n, cb)); if (dot(sub(a, b), ne) < 0) ne.forEach((v, i) => { ne[i] = -v; });
  return (x, y, z) => { const p = [x, y, z], pa = sub(p, a), pb = sub(p, b), pc = sub(p, c); const inside = Math.sign(dot(e1, pa)) + Math.sign(dot(e2, pb)) + Math.sign(dot(e3, pc)); let d;
    if (Math.abs(inside) < 2) { const f = (q, e, l) => { const t = cl(dot(e, q) / l), v = [q[0] - e[0] * t, q[1] - e[1] * t, q[2] - e[2] * t]; return dot(v, v); }; d = Math.sqrt(Math.min(f(pa, ba, l1), f(pb, cb, l2), f(pc, ac, l3))); } else { const k = dot(n, pa); d = Math.sqrt(k * k / nn); }
    const u = cl(dot(pb, cb) / l2); return [d, 1 - dot(pb, ne) / h, u]; };
}
/** skin stretched between three points: thin, ribbed, with a hollow free edge between b and c */
export function web(a, b, c, th = .02, hollow = .3) {
  const t = tri(a, b, c), g = V.mul(V.add(V.add(a, b), c), 1 / 3), r = Math.max(...[a, b, c].map(p => V.len ? V.len(sub(p, g)) : Math.hypot(...sub(p, g)))) + th * 3, s = r;
  return field((x, y, z) => { const [d, e, u] = t(x, y, z); const rib = .35 * Math.abs(Math.sin(u * 15)); return smax(d - th * (1 + rib * (1 - e * .5)), (e - 1 + hollow * Math.sin(Math.PI * u)) * s * .6, th); }, [...g, r]);
}
/** a curved bone thorn */
export const thorn = (p, q, r, bend = [0, 0, 0]) => { const c = V.add(V.lerp(p, q, .5), bend); return tube([[...p, r], [...c, r * .62], [...q, r * .08]], { n: 10 }); };
