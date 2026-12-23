// The queen. Original design: an armoured torso rising from a broad six-legged body, claw arms arched over her head,
// violet skin between crest and limbs, lit brood sacs along her flanks. Units: about 9 tall.
import { Sculpt, ellipsoid, tube, torus, field, buildParts, build, noise, fbm, smooth, clamp, mix, smax, V, setMinR } from './sdf.mjs';
import { CH, FL, BO, m, X, saw, web, thorn } from './kit.mjs';
setMinR(.026);
const OUT = process.argv[2], draft = process.env.DRAFT === '1'; const GL = [0, .10, 0, .90];
const S = new Sculpt({ soft: .16, msoft: .040, detail: (x, y, z) => .016 * noise(x * 4.2, y * 4.2, z * 4.2) + .007 * noise(x * 11, y * 11, z * 11) });
const B = { root: 0, waist: 1, chest: 2, n1: 3, n2: 4, n3: 5, head: 6, jaw: 7, crown: 8, aL: 9, bL: 10, aR: 11, bR: 12, hL: 13, gL: 14, hR: 15, gR: 16 };
const EL = [2.30, 7.35, -.85], HE = [1.30, 3.70, 1.05];
const piv = [[0, 0, 0], [0, 2.7, .55], [0, 4.1, .35], [0, 5.45, .10], [0, 5.95, .18], [0, 6.35, .45], [0, 6.62, .80], [0, 6.40, 1.25], [0, 6.95, .55], [1.05, 5.15, .0], EL, [-1.05, 5.15, .0], X(EL, -1), [.80, 4.55, .55], HE, [-.80, 4.55, .55], X(HE, -1)];

// ---- lower body: a broad shell on six arched legs ----
S.add(ellipsoid([0, 2.05, -.55], [1.45, .92, 1.95], [.06, 0, 0]), { bone: B.root, k: .2, mat: m(CH, FL, .35) });
S.add(ellipsoid([0, 1.75, .35], [1.05, .80, 1.05]), { bone: B.root, k: .25, mat: m(FL, CH, .3) });
for (let i = 0; i < 5; i++) { const z = .55 - i * .62, w = 1.42 - Math.abs(i - 1.6) * .13, e = ellipsoid([0, 2.18 - .05 * i, z], [w, .90, .60], [-.42, 0, 0]);
  S.add(field((x, y, q) => smax(e.d(x, y, q), 2.02 - y + .34 * Math.abs(x), .05), e.b), { bone: B.root, k: .035, mat: (x, y, q) => m(CH, BO, .85 * smooth(z - .30, z - .56, q) + .55 * smooth(w * .70, w * 1.0, Math.abs(x))) }); }
for (let i = 0; i < 5; i++) S.add(thorn([0, 2.95 - i * .07, -.25 - i * .55], [0, 3.55 - i * .10, -.62 - i * .60], .13, [0, .05, .06]), { bone: B.root, k: .08, mat: BO });
const legs = [[[1.00, 2.05, .75], [2.20, 3.10, 1.75], [2.75, .02, 2.85]], [[1.30, 2.05, -.25], [2.95, 3.35, .10], [3.95, .02, .75]], [[1.15, 2.05, -1.25], [2.75, 3.30, -1.75], [3.75, .02, -2.35]]];
for (const s of [1, -1]) {
  legs.forEach(([h, k, f], i) => { const H = X(h, s), K = X(k, s), F = X(f, s), mid = V.add(V.lerp(H, K, .5), [0, .22, 0]);
    const fe = tube([[...H, .42], [...mid, .36], [...K, .22]], { n: 26, mod: t => 1 + .08 * saw(t, 5, 1.3) }); S.add(fe, { bone: B.root, k: .14, mat: (x, y, z) => { const l = fe.local(x, y, z); return m(CH, BO, .55 * smooth(.35, .95, l.v / Math.max(.05, l.r)) * smooth(.15, .5, l.t)); } });
    S.add(ellipsoid(K, [.25, .29, .25]), { bone: B.root, k: .08, mat: m(CH, BO, .5) }); S.add(thorn(V.add(K, [0, .12, 0]), V.add(K, [.34 * s, .82, i === 0 ? .10 : -.18]), .16, [0, .05, 0]), { bone: B.root, k: .07, mat: BO });
    const sh = V.add(V.lerp(K, F, .36), [.34 * s, .05, 0]), an = V.lerp(sh, F, .62); const ti = tube([[...K, .20], [...sh, .27], [...an, .15], [...F, .02]], { n: 36, mod: t => 1 + .05 * saw(t, 6, 1.3) }); S.add(ti, { bone: B.root, k: .07, mat: (x, y, z) => m(CH, BO, smooth(.42, .72, ti.param(x, y, z))) });
    S.add(thorn(an, V.add(F, [.10 * s, .02, .42]), .10), { bone: B.root, k: .05, mat: BO }); S.add(thorn(V.lerp(K, sh, .7), V.add(V.lerp(K, sh, .7), [.50 * s, -.10, -.05]), .09), { bone: B.root, k: .05, mat: BO }); });
  // skin between the legs, hung from the shell
  for (let i = 0; i < 2; i++) { const k1 = legs[i], k2 = legs[i + 1]; const a = X([1.05, 2.0, .35 - i * 1.0], s), p = V.add(V.lerp(X(k1[1], s), X(k1[2], s), .16), [0, 0, 0]), q = V.add(V.lerp(X(k2[1], s), X(k2[2], s), .16), [0, 0, 0]); S.add(web(a, p, q, .042, .34), { bone: B.root, k: .07, mat: FL }); }
  // brood sacs along the flank, each held in a bone rim
  [[1.30, 2.18, .28, .30], [1.45, 2.12, -.52, .36], [1.30, 2.10, -1.38, .32]].forEach(([x, y, z, r]) => { const c = [x * s, y, z], n = V.norm([s, .32, 0]); S.add(torus(V.add(c, V.mul(n, r * .18)), n, r * .98, r * .27, 1), { bone: B.root, k: .05, mat: m(CH, BO, .55) }); S.add(ellipsoid(c, [r, r, r]), { bone: B.root, k: .02, mat: GL }); });
}
// ---- waist and belly: tan plates in front, dark sides ----
const belly = tube([[0, 1.95, .55, .88], [0, 2.7, .72, .70], [0, 3.4, .66, .62], [0, 4.1, .46, .80]], { n: 46, sx: 1.12, sy: .86, mod: t => 1 + .10 * saw(t, 7, 1.2) });
S.add(belly, { bone: B.waist, k: .16, mat: (x, y, z) => { const l = belly.local(x, y, z), f = l.t * 7 - Math.floor(l.t * 7), fr = smooth(.15, .75, (z - .6) / Math.max(.1, l.r)); return m(m(CH, FL, (1 - smooth(0, .20, f)) * .8), BO, fr * smooth(.18, .5, f) * .80); } });
// ---- chest and shoulders ----
S.add(ellipsoid([0, 4.62, .22], [1.02, .82, .72]), { bone: B.chest, k: .16, mat: CH });
S.add(ellipsoid([0, 5.14, .02], [1.20, .46, .60]), { bone: B.chest, k: .18, mat: CH });
for (const s of [1, -1]) {
  for (let i = 0; i < 3; i++) { const o = .52 + i * .19, t = tube([[.10 * s, 5.40 - i * .02, .80 - i * .10, .05], [(o + .06) * s, 5.14 - i * .10, .80 - i * .15, .16], [(o + .08) * s, 4.62 - i * .16, .82 - i * .17, .17], [.09 * s, 4.18 - i * .20, .88 - i * .10, .04]], { n: 26, up: [0, 0, 1], sx: 1, sy: .60 }); S.add(t, { bone: B.chest, k: .035, mat: (x, y, z) => { const l = t.local(x, y, z); return m(CH, BO, .80 * smooth(-.1, .8, -l.v / Math.max(.02, l.r)) + .25); } }); }
  for (let i = 0; i < 4; i++) { const t = tube([[(.72 + i * .05) * s, 5.32 - i * .13, .06 - i * .07, .27], [(1.38 + i * .05) * s, 5.66 - i * .27, .02 - i * .07, .35 - i * .02], [(1.98 - i * .02) * s, 5.78 - i * .44, -.12 - i * .08, .20], [(2.42 - i * .10) * s, 6.05 - i * .62, -.36 - i * .10, .012]], { n: 30, up: [0, 1, .35], sx: 1.45, sy: .40, mod: t => 1 + .07 * saw(t, 4) }); S.add(t, { bone: B.chest, k: .035, mat: (x, y, z) => { const l = t.local(x, y, z); return m(CH, BO, .95 * smooth(.42, .85, l.t) + .50 * smooth(.62, 1, Math.abs(l.u) / Math.max(.01, l.r))); } }); }
}
[[0, 4.78, .92, .17], [.24, 4.50, .90, .12], [-.24, 4.50, .90, .12], [0, 4.28, .94, .10]].forEach(([x, y, z, r]) => S.add(ellipsoid([x, y, z], [r, r * 1.15, r]), { bone: B.chest, k: .03, mat: GL }));
// ---- neck: short, thrust forward ----
const nk = tube([[0, 5.15, -.02, .50], [0, 5.55, .04, .40], [0, 5.95, .18, .35], [0, 6.35, .45, .33], [0, 6.62, .85, .30]], { n: 56, mod: t => 1 + .10 * saw(t, 8, 1.3) });
[[0, B.chest], [.14, B.n1], [.44, B.n2], [.70, B.n3], [.90, B.head]].forEach(([t0, b], i, A) => { const t1 = i < A.length - 1 ? A[i + 1][0] : 1.01, pts = []; for (let j = 0; j <= 6; j++) { const u = t0 + (Math.min(1, t1 + .02) - t0) * j / 6; pts.push(nk.S[Math.min(nk.S.length - 1, Math.round(u * 56))]); } S.add(tube(pts, { n: 18, mod: t => 1 + .10 * saw(t0 + (t1 - t0) * t, 8, 1.3) }), { bone: b, k: .04, mat: (x, y, z) => { const l = nk.local(x, y, z), f = l.t * 8 - Math.floor(l.t * 8); return m(CH, FL, (1 - smooth(0, .25, f)) * .9); } }); });
// ---- head: a heavy wedge with a hooked muzzle, tusks and a jaw ----
S.add(tube([[0, 6.78, .55, .42], [0, 6.82, .95, .46], [0, 6.62, 1.45, .34], [0, 6.30, 1.92, .17], [0, 6.02, 2.12, .05]], { n: 30, sx: 1.06, sy: .84 }), { bone: B.head, k: .08, mat: CH });
S.add(tube([[0, 6.98, 1.62, .035], [0, 7.12, 1.18, .10], [0, 7.25, .70, .15], [0, 7.50, .15, .05]], { n: 24, sx: 1.6, sy: .6 }), { bone: B.head, k: .05, mat: (x, y, z) => m(CH, BO, .35 + .6 * smooth(.9, .4, z)) });
S.add(tube([[0, 6.42, 1.05, .24], [0, 6.18, 1.45, .19], [0, 6.00, 1.78, .06]], { n: 18, sx: 1.2, sy: .7 }), { bone: B.jaw, k: .06, mat: m(FL, CH, .5) });
for (const s of [1, -1]) {
  S.add(tube([[.08 * s, 6.72, 1.72, .04], [.24 * s, 6.90, 1.45, .095], [.40 * s, 6.98, 1.05, .105], [.56 * s, 7.14, .55, .080], [.80 * s, 7.48, -.10, .012]], { n: 28, up: [0, 1, .3], sx: .8 }), { bone: B.head, k: .04, mat: (x, y, z) => m(CH, BO, smooth(1.05, .35, z) * .95) });
  S.add(tube([[.38 * s, 6.55, .95, .12], [.62 * s, 6.36, 1.20, .115], [.66 * s, 6.10, 1.60, .085], [.44 * s, 5.98, 2.02, .012]], { n: 26 }), { bone: B.jaw, k: .05, mat: (x, y, z) => m(CH, BO, smooth(1.0, 1.35, z)) }); // great tusks
  S.add(tube([[.42 * s, 6.72, .80, .10], [.78 * s, 6.62, .72, .085], [1.10 * s, 6.72, .50, .012]], { n: 18 }), { bone: B.head, k: .05, mat: (x) => m(CH, BO, smooth(.5, .8, Math.abs(x))) });
  for (let i = 0; i < 3; i++) S.add(thorn([(.10 + i * .07) * s, 6.18 + i * .05, 1.72 - i * .17], [(.09 + i * .085) * s, 5.94 + i * .05, 1.80 - i * .15], .034), { bone: B.head, k: .015, mat: BO });
}
const eyes = [];
for (const s of [1, -1]) [[6.74, 1.38, .092], [6.72, 1.10, .058]].forEach(([y, z, r]) => { const o = V.norm([.80 * s, .34, .52]), p = S.snap(V.add([.08 * s, y, z], V.mul(o, .9)), V.mul(o, -1)); eyes.push({ p, n: o, r, s }); S.cut(ellipsoid(V.add(p, V.mul(o, .02)), [r * 1.1, r * .95, r * 1.7], [.45, .1 * s, .22 * s]), { k: .03, mat: CH }); });
// ---- crest: swept-back spires with violet skin, a mane of tendrils below ----
const spine = [0, .42, -.42, .84, -.84, 1.24, -1.24], len = [2.55, 2.40, 2.40, 2.05, 2.05, 1.45, 1.45], C0 = [0, 6.95, .45], cz = r => -.42 * r - .13 * r * r;
const spire = (a, r) => [C0[0] + Math.sin(a) * r, C0[1] + Math.cos(a) * r * .93, C0[2] + cz(r)];
spine.forEach((a, i) => { const L = len[i], r0 = i === 0 ? .15 : .125, t = tube([[...spire(a * .8, .05), r0 * 1.3], [...spire(a * .96, L * .3), r0 * 1.15], [...spire(a, L * .62), r0 * .8], [...spire(a * 1.03, L), .010]], { n: 40, up: [0, .3, 1], sy: .8, mod: t => 1 + .07 * saw(t, 8) }); S.add(t, { bone: B.crown, k: .05, mat: (x, y, z) => m(CH, BO, smooth(.18, .55, t.param(x, y, z))) }); });
{ const A = [...spine].sort((a, b) => a - b), LL = A.map(a => len[spine.indexOf(a)]);
  S.add(field((x, y, z) => { const dx = x - C0[0], dy = (y - C0[1]) / .93, r = Math.hypot(dx, dy), a = Math.atan2(dx, dy); if (Math.abs(a) > 1.5) return Math.max(.05, r * (Math.abs(a) - 1.26) * .8); let j = 0; while (j < A.length - 2 && a > A[j + 1]) j++; const u = clamp((a - A[j]) / (A[j + 1] - A[j])), top = mix(LL[j], LL[j + 1], u) * (.86 - .26 * Math.sin(u * Math.PI)); const surf = Math.abs(z - (C0[2] + cz(r) - .07 * Math.sin(u * Math.PI))) * .86 - .036 - .005 * Math.cos(r * 15); return smax(smax(surf, (r - top) * .8, .02), (Math.abs(a) - 1.24) * r, .02); }, [0, 8.0, -.35, 2.3]), { bone: B.crown, k: .03, mat: FL }); }
for (let i = 0; i < 9; i++) { const a = (i - 4) / 4, x = a * .92, L = 1.9 - .5 * Math.abs(a); S.add(tube([[x * .55, 7.05, -.02, .10], [x * .85, 6.75, -.60, .115], [x, 6.05, -.88 + .1 * Math.abs(a), .095], [x * 1.12, 7.05 - L, -.95 + .12 * Math.sin(i * 2), .02]], { n: 40, mod: t => 1 + .22 * saw(t, 9, 1.1) }), { bone: i % 2 ? B.n1 : B.n2, k: .03, mat: m(FL, CH, .15) }); }
// ---- claw arms arched over her ----
for (const s of [1, -1]) {
  const a = s > 0 ? B.aL : B.aR, b = s > 0 ? B.bL : B.bR, E = X(EL, s), W = [2.72 * s, 7.92, .55];
  const up = tube([[.95 * s, 5.05, -.10, .32], [1.50 * s, 5.85, -.62, .29], [1.98 * s, 6.70, -.92, .22], [...E, .17]], { n: 34, mod: t => 1 + .08 * saw(t, 6) }); S.add(up, { bone: a, k: .08, mat: (x, y, z) => { const l = up.local(x, y, z); return m(CH, BO, .30 + .5 * smooth(.3, .9, l.v / Math.max(.05, l.r))); } });
  S.add(ellipsoid(E, [.24, .27, .24]), { bone: b, k: .06, mat: m(CH, BO, .5) }); S.add(thorn(E, [2.50 * s, 8.05, -1.42], .15, [0, .06, 0]), { bone: b, k: .06, mat: BO }); S.add(thorn([1.62 * s, 6.05, -.72], [1.95 * s, 6.12, -1.30], .10), { bone: a, k: .05, mat: BO });
  const fo = tube([[...E, .17], [2.55 * s, 7.88, -.25, .20], [...W, .155]], { n: 24, mod: t => 1 + .07 * saw(t, 4) }); S.add(fo, { bone: b, k: .05, mat: (x, y, z) => { const l = fo.local(x, y, z); return m(CH, BO, .35 + .5 * smooth(.2, .9, l.v / Math.max(.05, l.r))); } });
  S.add(ellipsoid(W, [.19, .20, .19]), { bone: b, k: .05, mat: m(CH, BO, .6) });
  S.add(tube([[...W, .15], [2.92 * s, 7.72, 1.25, .175], [2.80 * s, 6.95, 1.92, .150], [2.45 * s, 6.05, 2.18, .085], [2.05 * s, 5.30, 2.12, .010]], { n: 44, up: [s, 0, 0], sx: .62, sy: 1.1 }), { bone: b, k: .04, mat: BO }); // the long claw
  S.add(tube([[...W, .10], [2.55 * s, 7.62, 1.05, .095], [2.32 * s, 7.10, 1.30, .008]], { n: 16 }), { bone: b, k: .03, mat: BO });
  S.add(web([1.35 * s, 5.45, -.45], [1.98 * s, 6.65, -.90], [1.15 * s, 6.35, -.75], .036, .30), { bone: a, k: .05, mat: FL });
  // folded hands before the belly
  const h = s > 0 ? B.hL : B.hR, g = s > 0 ? B.gL : B.gR, el = X(HE, s);
  S.add(tube([[.82 * s, 4.70, .45, .20], [1.14 * s, 4.20, .74, .165], [...el, .125]], { n: 18, mod: t => 1 + .07 * saw(t, 4) }), { bone: h, k: .06, mat: CH }); S.add(thorn(el, [1.66 * s, 3.55, .82], .10), { bone: g, k: .04, mat: BO });
  S.add(tube([[...el, .13], [1.06 * s, 3.62, 1.58, .115], [.66 * s, 3.86, 1.92, .080]], { n: 18, mod: t => 1 + .07 * saw(t, 4) }), { bone: g, k: .04, mat: CH });
  for (let i = 0; i < 3; i++) S.add(tube([[(.68 - i * .03) * s, 3.84 + i * .055, 1.90, .062], [(.44 - i * .02) * s, 3.86 + i * .13, 2.12, .052], [(.20 + i * .02) * s, 3.70 + i * .18, 2.16, .008]], { n: 14 }), { bone: g, k: .018, mat: BO });
}
const meta = { bones: piv, names: B, core: { c: [0, 4.62, .95], n: [0, .08, 1], r: .3 }, eyes };
if (draft) build('queen', S, { vox: .062, tris: 42000, eps: .026, ao: .95, thick: .32, nf: 1.1, floor: 0, floorH: 1.4, out: `${OUT}/queen.bin`, meta });
else buildParts('queen', S, [{ box: [[-4.6, -.2, -3.6], [4.6, 3.95, 3.7]], vox: .040, tris: 30000 }, { box: [[-4.6, 3.75, -3.6], [4.6, 9.6, 3.7]], vox: .030, tris: 40000, eps: .015 }], { eps: .020, ao: .95, thick: .32, nf: 1.1, floor: 0, floorH: 1.4, reg: 1e-5, tex: 2048, grain: .26, out: `${OUT}/queen.bin`, meta });
