// The place: roots, ribs, brood sac, eggs and one living building for each kind of work.
import { Sculpt, ellipsoid, tube, torus, box, cylinder, field, build, noise, fbm, smooth, clamp, mix, smin, smax, V, setMinR } from './sdf.mjs';
const OUT = process.argv[2], only = (process.argv[3] || '').split(',').filter(Boolean);
import { CH, FL, BO, m, X, saw, web, thorn } from './kit.mjs';
const GL = [0, .10, 0, .90], draft = process.env.DRAFT === '1';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + (b - a) * rnd();
const want = n => !only.length || only.includes(n); const go = (n, S, o) => build(n, S, { skin: false, out: `${OUT}/${n}.bin`, ...o, ...(draft ? { vox: o.vox * 1.8 } : {}) });
const root = (S, a, r0, r1, w, k = .08, y0 = .10, mat = CH) => { const p = []; let b = a; for (let i = 0; i <= 5; i++) { const t = i / 5, r = mix(r0, r1, t); b += rr(-.13, .13); p.push([Math.sin(b) * r, y0 * (1 - t) + .02 - .10 * t * t, Math.cos(b) * r, w * (1 - .82 * t)]); } S.add(tube(p, { n: 26, mod: t => 1 + .10 * Math.sin(t * 31 + a * 9) }), { k, mat }); };
/** low organic footing shared by the stations */
const footing = (S, r, h, n = 7, squash = 1) => { S.add(ellipsoid([0, -.03, 0], [r, h, r * squash]), { k: .1, mat: m(CH, FL, .45) }); for (let i = 0; i < n; i++) root(S, i / n * 6.283 + rr(-.2, .2), r * .62, r * rr(1.15, 1.5), rr(.055, .10), .09, h * .8, m(CH, FL, .3)); };

if (want('roots')) { // veins spreading from under the queen over the floor
  setMinR(.02); const S = new Sculpt({ soft: .15, msoft: .06, detail: (x, y, z) => .02 * noise(x * 3, y * 3, z * 3) }); S.add(ellipsoid([0, -.35, 0], [3.4, .62, 3.0]), { k: .3, mat: m(CH, FL, .5) });
  for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283 + rr(-.1, .1); if (Math.abs(((a + Math.PI) % 6.283) - Math.PI) < .52) continue; root(S, a, 1.7, rr(4.0, 7.2), rr(.14, .30), .22, .30, m(CH, FL, rr(.1, .6))); }
  go('roots', S, { vox: .06, tris: 15000, eps: .03, ao: .6, thick: .3, nf: 1.2, tex: 1024, grain: .24, floor: 0, floorH: .3, box: [[-7.6, -.12, -5], [7.6, 1.2, 7.6]] });
}
if (want('rib')) { // one great rib of the hall: vertebra knots, thorns, a torn web at the shoulder
  setMinR(.03); const S = new Sculpt({ soft: .2, msoft: .07, detail: (x, y, z) => .03 * noise(x * 2.2, y * 2.2, z * 2.2) }); const P = [[0, -.6, 0, .85], [.55, 1.2, 0, .62], [.75, 3.6, 0, .50], [.30, 6.4, 0, .44], [-1.0, 9.0, 0, .38], [-3.2, 11.0, 0, .30], [-6.2, 12.1, 0, .20]];
  const t = tube(P, { n: 90, up: [0, 0, 1], sx: 1.15, sy: .8, mod: (t, a) => 1 + .13 * saw(t, 17, 1.1) + .05 * Math.sin(a * 5) }); S.add(t, { mat: (x, y, z) => { const l = t.local(x, y, z), f = l.t * 17 - Math.floor(l.t * 17); return m(m(CH, FL, (1 - smooth(0, .18, f)) * .7), BO, .35 * smooth(.6, 1, -l.u / l.r)); } });
  for (let i = 1; i < 9; i++) { const q = t.S[i * 10], r = q[3]; S.add(tube([[q[0] - r * .7, q[1] - .05, 0, r * .36], [q[0] - r * 1.9, q[1] - .30 - .05 * i, .05, .03]], { n: 8 }), { k: .1, mat: m(CH, BO, .55) }); }
  for (let i = 0; i < 6; i++) root(S, rr(0, 6.28), .5, rr(1.4, 2.4), .24, .2, .35);
  go('rib', S, { vox: .075, tris: 9000, eps: .04, ao: 1.2, thick: .5, nf: .6, tex: 1024, grain: .42 });
}
if (want('sac')) { // the egg sac: swollen, banded, leading round to the laying end. Bone-free, thin skin.
  setMinR(.03); const S = new Sculpt({ soft: .2, msoft: .06, detail: (x, y, z) => .03 * noise(x * 1.6, y * 1.6, z * 1.6) }); const P = [[0, 2.1, -2.0, .80], [.95, 2.35, -3.1, 1.25], [2.6, 2.35, -3.9, 1.62], [4.5, 2.0, -3.75, 1.50], [5.75, 1.35, -2.75, 1.00], [6.05, .78, -1.60, .50], [5.75, .42, -.95, .20]];
  const t = tube(P, { n: 90, mod: (t, a) => 1 + .11 * Math.sin(t * 40) * smooth(.05, .2, t) + .03 * Math.sin(a * 4 + t * 9) }); S.add(t, { mat: (x, y, z) => { const l = t.local(x, y, z); return m(FL, CH, smooth(-.35, -.75, Math.sin(l.t * 40)) * .9); } });
  for (let k = 0; k < 6; k++) { const a = -.9 + k * .62, p = []; for (let i = 6; i <= 80; i += 6) { const s = t.S[i], n = t.S[Math.min(90, i + 1)]; const T = V.norm(V.sub(n.slice(0, 3), s.slice(0, 3))), N = V.norm(V.cross(T, [0, 1, 0])), B = V.cross(N, T); const b = a + .25 * Math.sin(i * .16 + k), r = s[3] * (1.02 + .11 * Math.sin(i / 90 * 40)); p.push([...V.add(s.slice(0, 3), V.add(V.mul(N, Math.sin(b) * r), V.mul(B, Math.cos(b) * r))), .055 * (1 - i / 110)]); } S.add(tube(p, { n: 70 }), { k: .09, mat: m(FL, CH, .55) }); }
  go('sac', S, { vox: .055, tris: 14000, eps: .03, ao: 1.0, thick: .5, nf: .9, tex: 1024, grain: .34, floor: 0, floorH: .6, meta: { axis: t.S.filter((_, i) => i % 6 === 0).map(s => s.map(v => +v.toFixed(3))) } });
}
if (want('egg')) { // leathery cup of petals under a taut membrane; membrane = flesh, everything else chitin
  setMinR(.012); const S = new Sculpt({ soft: .05, msoft: .012, detail: (x, y, z) => .005 * noise(x * 11, y * 11, z * 11) }); S.add(ellipsoid([0, .50, 0], [.335, .47, .335]), { k: .02, mat: FL });
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .2, dx = Math.sin(a), dz = Math.cos(a), h = .70 + .12 * Math.sin(i * 2.4); const at = (r, y, w) => [dx * r, y, dz * r, w]; S.add(tube([at(.22, .02, .14), at(.345, .18, .135), at(.375, .36, .085), at(.36, h - .16, .040), at(.32, h - .04, .012)], { n: 26, up: [dx, .2, dz], sx: 1, sy: .26, mod: t => 1 + .05 * Math.sin(t * 30) }), { k: .012, mat: CH }); root(S, a + .5, .20, rr(.45, .70), .055, .04, .10); }
  go('egg', S, { tex: 512, grain: .10, vox: .014, tris: 5200, eps: .009, ao: .22, thick: .15, nf: 4, floor: 0, floorH: .3 });
}
setMinR(.012);
const sculpt = () => new Sculpt({ soft: .05, msoft: .02, detail: (x, y, z) => .012 * noise(x * 6, y * 6, z * 6) + .005 * noise(x * 15, y * 15, z * 15) });
const bone = (y0, y1) => (x, y) => m(CH, BO, smooth(y0, y1, y)); const st = { tex: 1024, grain: .115, vox: .018, tris: 16000, eps: .011, ao: .35, thick: .2, nf: 2.5, floor: 0, floorH: .3 };
const around = (n, f, a0 = 0) => { for (let i = 0; i < n; i++) f(a0 + i / n * Math.PI * 2, i); };
if (want('st-scout')) { // the watcher: twisted stalks lift one great lit eye above everything
  const S = sculpt(); footing(S, .86, .20, 8); const E = [0, 1.42, .06];
  around(3, (a, i) => { const p = []; for (let k = 0; k <= 8; k++) { const t = k / 8, r = mix(.46, .13, smooth(0, .75, t)) + .12 * smooth(.75, 1, t), b = a + t * 2.6; p.push([Math.sin(b) * r, .05 + t * 1.12, Math.cos(b) * r * .9, mix(.17, .075, t)]); } S.add(tube(p, { n: 46, mod: t => 1 + .11 * saw(t, 11, 1.2) }), { k: .07, mat: i ? CH : m(CH, FL, .6) }); });
  S.add(ellipsoid(E, [.30, .30, .30]), { k: .03, mat: GL }); S.add(ellipsoid([0, 1.40, -.05], [.35, .33, .30]), { k: .03, mat: CH }); S.cut(ellipsoid([0, 1.44, .36], [.33, .22, .30]), { k: .04 }); S.add(ellipsoid(E, [.285, .285, .285]), { k: .008, mat: GL });
  for (const s of [1, -1]) { S.add(tube([[.20 * s, 1.18, -.05, .10], [.46 * s, 1.34, -.02, .085], [.52 * s, 1.68, .06, .055], [.36 * s, 2.02, .18, .008]], { n: 22 }), { k: .05, mat: bone(1.25, 1.55) }); S.add(tube([[.14 * s, 1.16, .16, .07], [.30 * s, 1.14, .38, .05], [.26 * s, 1.28, .56, .006]], { n: 14 }), { k: .04, mat: BO });
    const A = [.16 * s, .98, -.10], P = [.98 * s, 1.52, -.42], Q = [.86 * s, .78, -.38]; for (const q of [P, Q]) S.add(tube([[...A, .055], [...V.add(V.lerp(A, q, .5), [0, .07, 0]), .038], [...q, .006]], { n: 14 }), { k: .03, mat: (x) => m(CH, BO, smooth(.4, .8, Math.abs(x))) }); S.add(web(A, P, Q, .022, .32), { k: .03, mat: FL }); }
  go('st-scout', S, { ...st, meta: { top: 2.02 } });
}
if (want('st-builder')) { // the forge: a ribbed mound with a burning mouth
  const S = sculpt(); footing(S, 1.12, .24, 9); const dome = ellipsoid([0, .18, -.02], [.98, .92, .90]); S.add(field((x, y, z) => dome.d(x, y, z) + .035 * Math.sin(Math.atan2(x, z) * 9) * smooth(1.0, .4, y), dome.b), { k: .12, mat: (x, y) => m(FL, CH, smooth(.2, .75, y)) });
  around(7, a => { const d = [Math.sin(a), Math.cos(a)], at = (r, y, w) => [d[0] * r, y, d[1] * r * .94, w]; const t = tube([at(1.22, -.02, .17), at(1.16, .42, .155), at(.90, .88, .135), at(.52, 1.18, .105), at(.40, 1.44, .070), at(.50, 1.68, .010)], { n: 40, mod: t => 1 + .12 * saw(t, 10, 1.2) }); S.add(t, { k: .05, mat: (x, y, z) => { const l = t.local(x, y, z); return m(CH, BO, smooth(.55, .85, l.t) + .45 * smooth(.2, .9, l.v / Math.max(.02, l.r))); } }); }, .22);
  S.add(torus([0, 1.06, 0], [0, 1, .08], .37, .085, 1), { k: .05, mat: m(CH, BO, .4) }); S.cut(ellipsoid([0, 1.18, .02], [.31, .30, .31]), { k: .04, mat: GL }); around(7, a => S.add(ellipsoid([Math.sin(a) * .93, .50, Math.cos(a) * .86], [.105, .17, .105]), { k: .025, mat: GL }), .22 + Math.PI / 7);
  go('st-builder', S, { ...st, meta: { top: 1.62 } });
}
if (want('st-tester')) { // the vat: a ring of teeth around a pool of acid; the liquid itself is drawn live
  const S = sculpt(); footing(S, 1.10, .20, 9); S.add(torus([0, .22, 0], [0, 1, 0], .84, .27, 1), { k: .1, mat: m(CH, FL, .30) }); S.add(torus([0, .42, 0], [0, 1, 0], .74, .075, 1), { k: .06, mat: m(FL, CH, .4) });
  around(11, (a, i) => { const d = [Math.sin(a), Math.cos(a)], h = .74 + .20 * Math.sin(i * 2.6), at = (r, y, w) => [d[0] * r, y, d[1] * r, w]; const t = tube([at(.98, .14, .17), at(1.12, .42, .135), at(1.05, h, .085), at(.80, h + .22, .010)], { n: 24, up: [d[0], 0, d[1]], sx: .8, sy: 1.1, mod: t => 1 + .06 * saw(t, 6) }); S.add(t, { k: .045, mat: (x, y) => m(CH, BO, smooth(.28, .56, y)) }); });
  around(6, (a, i) => S.add(ellipsoid([Math.sin(a) * 1.06, .17, Math.cos(a) * 1.06], [.12 + .03 * (i % 2), .13, .12]), { k: .04, mat: GL }), .3); S.cut(cylinder([0, .55, 0], [0, 1, 0], .69, .28, .05), { k: .05 });
  go('st-tester', S, { ...st, meta: { top: 1.10, pool: [0, .355, 0, .70] } });
}
if (want('st-reviewer')) { // the judge: two great tusks close around a slit eye
  const S = sculpt(); footing(S, .98, .20, 8, .85); S.add(ellipsoid([0, .28, -.08], [.62, .36, .44]), { k: .14, mat: m(CH, FL, .3) }); const C = [0, .92, 0];
  for (const s of [1, -1]) { const t = tube([[.36 * s, .08, .02, .24], [.84 * s, .42, .0, .215], [.98 * s, .98, -.02, .165], [.72 * s, 1.52, .0, .105], [.20 * s, 1.80, .06, .012]], { n: 54, up: [0, 0, 1], sx: 1, sy: .85, mod: t => 1 + .10 * saw(t, 11, 1.2) }); S.add(t, { k: .07, mat: (x, y, z) => { const l = t.local(x, y, z); return m(CH, BO, smooth(.32, .70, l.t)); } }); for (let i = 0; i < 4; i++) { const a = .1 + i * .38, r = 1.0 - i * .04; S.add(thorn([Math.cos(a) * r * s, .62 + Math.sin(a) * .86, -.02], [Math.cos(a) * (r + .32) * s, .72 + Math.sin(a) * 1.12, -.10], .065), { k: .04, mat: BO }); }
    const lid = tube([[.03 * s, .40, .05, .05], [.30 * s, .62, .09, .10], [.375 * s, .92, .09, .115], [.29 * s, 1.24, .07, .09], [.03 * s, 1.50, .03, .03]], { n: 30, up: [0, 0, 1] }); S.add(lid, { k: .05, mat: m(FL, CH, .35) }); }
  S.add(ellipsoid(C, [.30, .50, .17]), { k: .02, mat: GL }); S.add(ellipsoid([0, .94, .135], [.050, .40, .060]), { k: .006, mat: CH });
  go('st-reviewer', S, { ...st, meta: { top: 1.80 } });
}
if (want('st-planner')) { // the mind: a bare folded brain held up by ribs
  const S = sculpt(); footing(S, .95, .20, 8); S.add(tube([[0, 0, 0, .56], [0, .30, 0, .40], [0, .58, 0, .46]], { n: 18, mod: (t, a) => 1 + .08 * Math.sin(a * 7) }), { k: .1, mat: m(CH, FL, .4) }); const e = ellipsoid([0, .98, 0], [.74, .56, .66]); const fold = (x, y, z) => Math.abs(Math.sin(fbm(Math.abs(x) * 2.3 + 1, y * 2.3, z * 2.3, 2) * 15));
  S.add(field((x, y, z) => (e.d(x, y, z) - .055 * fold(x, y, z) + .07 * smooth(.07, 0, Math.abs(x))) * .85, [0, .98, 0, .86]), { k: .03, mat: (x, y, z) => { const f = fold(x, y, z); return m([0, .15, 0, .85], [0, .94, 0, .06], smooth(.22, .62, f)); } });
  around(6, (a, i) => { const d = [Math.sin(a), Math.cos(a)], at = (r, y, w) => [d[0] * r, y, d[1] * r * .92, w]; const t = tube([at(.60, .10, .13), at(.94, .52, .105), at(.96, .98, .085), at(.74, 1.40, .060), at(.38, 1.66, .008)], { n: 36, mod: t => 1 + .12 * saw(t, 8, 1.2) }); S.add(t, { k: .035, mat: (x, y) => m(CH, BO, smooth(.40, .90, y)) }); }, .52);
  go('st-planner', S, { ...st, meta: { top: 1.62 } });
}
if (want('st-worker')) { // the warren: a cluster of breathing chimneys
  const S = sculpt(); footing(S, 1.05, .28, 9); [[0, -.12, 1.28, .30], [.56, .16, .84, .24], [-.54, .20, .96, .25], [.26, .56, .54, .20], [-.20, .60, .62, .19], [.52, -.46, .70, .20], [-.55, -.42, .60, .20]].forEach(([x, z, h, r], i) => { const lx = x * .28, lz = z * .22, top = [x + lx, h, z + lz]; const t = tube([[x * .8, -.05, z * .8, r * 1.55], [x * .95, h * .45, z * .95, r * 1.02], [...V.lerp([x, h * .5, z], top, .8), r * .90], [...top, r * 1.12]], { n: 36, mod: t => 1 + .10 * saw(t, 7, 1.2) }); S.add(t, { k: .08, mat: (a, y) => m(m(CH, FL, .25), BO, .75 * smooth(h * .72, h * 1.02, y)) }); const ax = V.norm(V.sub(top, [x, h * .5, z])); S.cut(cylinder(V.add(top, V.mul(ax, .10)), ax, r * .74, .26, .05), { k: .04, mat: GL }); for (let k = 0; k < 4; k++) { const a = k * 1.57 + i; const p = [top[0] + Math.sin(a) * r * 1.0, h - .02, top[2] + Math.cos(a) * r * 1.0]; S.add(thorn(p, V.add(p, [Math.sin(a) * .06, .22, Math.cos(a) * .06]), .045), { k: .03, mat: BO }); } });
  go('st-worker', S, { ...st, meta: { top: 1.42 } });
}
