// The little ones: one lean, lunging body plan and six builds, one per kind of work. Original design. +Z is forward, +X is their left.
import fs from 'node:fs';
import { Sculpt, ellipsoid, tube, torus, field, build, noise, fbm, smooth, clamp, mix, smax, V, setMinR } from './sdf.mjs';
import { CH, FL, BO, m, X, saw, web, thorn } from './kit.mjs';
setMinR(.0085);
const OUT = process.argv[2], only = (process.argv[3] || '').split(',').filter(Boolean);
const GL = [0, .12, 0, .88];
const legs = [ // hip, knee, foot for the +X side: front, middle, back
  [[.125, .33, .17], [.37, .53, .33], [.53, 0, .50]],
  [[.135, .33, .00], [.47, .57, -.02], [.70, 0, .02]],
  [[.120, .34, -.16], [.40, .60, -.36], [.57, 0, -.62]],
];
const armU = [.165, .50, .09], armE = [.335, .86, -.03]; // shoulder and elbow of the raised scythes

function base(o = {}) {
  const bulk = (o.bulk || 1) * 1.16, S = new Sculpt({ soft: .045, msoft: .014, detail: (x, y, z) => .005 * noise(x * 15, y * 15, z * 15) + .003 * noise(x * 34, y * 34, z * 34) });
  // abdomen and tail: ringed, armoured above, bare below
  const ab = tube([[0, .39, .00, .125 * bulk], [0, .41, -.20, .160 * bulk], [0, .385, -.42, .135 * bulk], [0, .34, -.62, .080], [0, .345, -.80, .040], [0, .43, -.97, .006]], { n: 52, sx: 1.10, sy: .92, mod: (t, a) => 1 + .13 * saw(t, 8, 1.4) * smooth(-.8, .2, Math.sin(a)) });
  S.add(ab, { bone: 1, k: .05, mat: (x, y, z) => { const L = ab.local(x, y, z), f = L.t * 8 - Math.floor(L.t * 8), up = smooth(-.30, .20, L.v / Math.max(L.r, .01)); return m(m(FL, CH, up), BO, up * smooth(.62, .95, f) * .75); } });
  // chest: deep keel, high shoulders
  S.add(ellipsoid([0, .39, .10], [.155 * bulk, .150, .21]), { bone: 0, k: .06, mat: m(CH, FL, .55) });
  S.add(ellipsoid([0, .47, .04], [.190 * bulk, .110, .17], [-.22, 0, 0]), { bone: 0, k: .05, mat: CH });
  // three shoulder plates that overlap towards the tail, each with a worn bone lip
  for (let i = 0; i < 3; i++) { const z = .15 - i * .125, w = (.20 - i * .012) * bulk, e = ellipsoid([0, .465 + (i === 1 ? .012 : 0), z], [w, .125, .125], [-.42, 0, 0]);
    S.add(field((x, y, q) => smax(e.d(x, y, q), .452 - y + .55 * Math.abs(x) - .02, .02), e.b), { bone: 0, k: .010, mat: (x, y, q) => m(CH, BO, .80 * smooth(z - .055, z - .115, q) + .35 * smooth(w * .62, w * .98, Math.abs(x))) }); }
  for (let i = 0; i < 4; i++) S.add(thorn([0, .55 - i * .012, .06 - i * .13], [0, .655 - i * .022, -.03 - i * .15], .026, [0, .012, .010]), { bone: i < 2 ? 0 : 1, k: .02, mat: BO });
  // neck and head: a low wedge thrust forward, with a jaw framed by tusks
  S.add(tube([[0, .44, .20, .105], [0, .455, .32, .082], [0, .47, .40, .078]], { n: 12, mod: t => 1 + .10 * saw(t, 4, 1.2) }), { bone: 2, k: .04, mat: m(FL, CH, .45) });
  S.add(tube([[0, .505, .33, .085], [0, .515, .44, .108], [0, .480, .57, .075], [0, .430, .67, .034]], { n: 20, sx: 1.12, sy: .82 }), { bone: 2, k: .035, mat: CH });
  S.add(tube([[0, .555, .62, .012], [0, .590, .50, .030], [0, .615, .36, .040], [0, .650, .20, .008]], { n: 16, sx: 1.7, sy: .55 }), { bone: 2, k: .018, mat: (x, y, z) => m(CH, BO, .85 * smooth(.42, .22, z) + .25) });
  S.add(tube([[0, .420, .42, .060], [0, .395, .54, .050], [0, .385, .63, .020]], { n: 12, sx: 1.25, sy: .7 }), { bone: 3, k: .03, mat: m(FL, CH, .35) });
  for (const s of [1, -1]) {
    S.add(tube([[.020 * s, .530, .625, .012], [.062 * s, .562, .555, .024], [.108 * s, .572, .45, .027], [.150 * s, .600, .31, .018], [.185 * s, .655, .17, .004]], { n: 18, sy: .8 }), { bone: 2, k: .016, mat: (x, y, z) => m(CH, BO, smooth(.46, .24, z) * .95) }); // brow that runs out into a horn
    S.add(ellipsoid([.098 * s, .485, .425], [.050, .050, .080]), { bone: 2, k: .03, mat: CH });
    S.add(tube([[.105 * s, .455, .45, .030], [.150 * s, .420, .55, .027], [.140 * s, .385, .67, .019], [.085 * s, .385, .765, .004]], { n: 18, sx: .8 }), { bone: 3, k: .014, mat: (x, y, z) => m(CH, BO, smooth(.46, .56, z)) }); // great tusk
    S.add(tube([[.045 * s, .420, .60, .013], [.050 * s, .440, .655, .011], [.036 * s, .475, .69, .003]], { n: 8 }), { bone: 3, k: .008, mat: BO });
    // scythe arm, raised over the head and hooked forward
    const el = X(armE, s), b0 = s > 0 ? 4 : 6;
    S.add(tube([[.12 * s, .44, .10, .066], [...X(armU, s), .070], [.255 * s, .68, .035, .054], [...el, .040]], { n: 20, mod: t => 1 + .09 * saw(t, 5, 1.2) }), { bone: b0, k: .035, mat: m(CH, FL, .12) });
    S.add(ellipsoid(el, [.052, .056, .054]), { bone: b0 + 1, k: .018, mat: CH });
    S.add(thorn([.345 * s, .88, -.05], [.385 * s, 1.005, -.135], .026), { bone: b0 + 1, k: .018, mat: BO });
    S.add(thorn([.285 * s, .735, .010], [.365 * s, .775, -.075], .018), { bone: b0, k: .014, mat: BO });
    const bl = tube([[...el, .036], [.370 * s, .965, .115, .050], [.375 * s, .985, .285, .066], [.350 * s, .885, .485, .058], [.300 * s, .700, .640, .034], [.245 * s, .505, .705, .004]], { n: 60, up: [s, 0, 0], sx: t => .62 + .42 * smooth(.15, .5, t), sy: t => .56 - .20 * smooth(.2, .6, t) });
    S.add(bl, { bone: b0 + 1, k: .018, mat: (x, y, z) => { const L = bl.local(x, y, z); return m(CH, BO, smooth(.20, .46, L.t)); } });
    for (let i = 0; i < 2; i++) S.add(thorn([.372 * s, .945 - i * .05, .235 + i * .135], [.360 * s, .865 - i * .07, .215 + i * .115], .017), { bone: b0 + 1, k: .010, mat: BO });
    // vestigial blades behind the shoulders
    for (let i = 0; i < 2; i++) { const k = (o.blade ?? 1) * (1 - i * .22); const w = tube([[.105 * s, .545 - i * .03, -.03 - i * .09, .022], [(.155 + .06 * k) * s, .640 + .02 * k - i * .02, -.13 - i * .10, .050 * k], [(.200 + .11 * k) * s, .700 + .05 * k - i * .04, -.27 - i * .11, .036 * k], [(.215 + .16 * k) * s, .735 + .07 * k - i * .05, -.42 - i * .11, .003]], { n: 22, up: [s * .5, .8, 0], sx: 1.15, sy: .20 }); S.add(w, { bone: 0, k: .012, mat: (x, y, z) => { const L = w.local(x, y, z), e = Math.abs(L.u) / Math.max(L.r, .008); return m(m(FL, CH, .25), BO, smooth(.55, .95, e) * .8 + smooth(.55, 1, L.t) * .7); } }); }
    legs.forEach(([h, k, f], i) => {
      const b = (s > 0 ? 8 : 14) + i * 2, H = X(h, s), K = X(k, s), Ft = X(f, s), mid = V.lerp(H, K, .5); mid[1] += .035; const w = i === 2 ? 1.22 : 1;
      S.add(tube([[...H, .058 * w], [...mid, .056 * w], [...K, .032]], { n: 12, mod: t => 1 + .07 * saw(t, 4, 1.2) }), { bone: b, k: .025, mat: CH });
      S.add(ellipsoid(K, [.038, .042, .038]), { bone: b + 1, k: .014, mat: m(CH, BO, .35) });
      S.add(thorn(V.add(K, [0, .018, 0]), V.add(K, [.022 * s, .095, i === 0 ? .02 : -.03]), .020), { bone: b + 1, k: .012, mat: BO });
      const sh = V.lerp(K, Ft, .40); sh[0] += .050 * s; const tb = tube([[...K, .030], [...sh, .031], [...V.lerp(sh, Ft, .62), .018], [...Ft, .004]], { n: 16 });
      S.add(tb, { bone: b + 1, k: .014, mat: (x, y, z) => m(CH, BO, smooth(.50, .78, tb.param(x, y, z))) });
      S.add(thorn(V.lerp(sh, Ft, .60), V.add(Ft, [.012 * s, .012, .075]), .012), { bone: b + 1, k: .010, mat: BO });
    });
  }
  return S;
}

const builds = {
  // scout: two pairs of long skin wings and swept feelers
  scout() {
    const S = base({ bulk: .88, blade: .7 });
    for (const s of [1, -1]) { const A = [.10 * s, .55, -.02], t1 = [.70 * s, .98, -.42], t2 = [.62 * s, .74, -.86], t3 = [.22 * s, .50, -.70];
      for (const [q, r, up] of [[t1, .024, .06], [t2, .020, .05]]) S.add(tube([[...A, r * 1.5], [...V.add(V.lerp(A, q, .5), [0, up, 0]), r], [...q, .003]], { n: 18 }), { bone: 0, k: .014, mat: (x) => m(CH, BO, smooth(.25, .6, Math.abs(x))) });
      S.add(web(A, t1, t2, .0125, .30), { bone: 0, k: .010, mat: FL }); S.add(web(A, t2, t3, .0125, .24), { bone: 0, k: .010, mat: FL });
      S.add(tube([[.045 * s, .590, .50, .014], [.110 * s, .720, .56, .011], [.200 * s, .830, .50, .008], [.300 * s, .880, .36, .003]], { n: 22 }), { bone: s > 0 ? 20 : 21, k: .012, mat: CH }); S.add(ellipsoid([.300 * s, .880, .36], [.024, .024, .024]), { bone: s > 0 ? 20 : 21, k: .010, mat: GL }); }
    S.add(ellipsoid([0, .52, -.24], [.045, .05, .10]), { bone: 1, k: .012, mat: GL }); return S;
  },
  // builder: broad side mantle, heavy pincers, a hump of plates
  builder() {
    const S = base({ bulk: 1.16, blade: .5 });
    for (const s of [1, -1]) { const A = [.13 * s, .47, .06], B = [.60 * s, .56, -.06], C = [.55 * s, .43, -.44], D = [.14 * s, .39, -.60];
      for (const q of [B, C]) S.add(tube([[...A, .036], [...V.add(V.lerp(A, q, .55), [0, .045, 0]), .026], [...q, .004]], { n: 16 }), { bone: 1, k: .014, mat: (x) => m(CH, BO, smooth(.28, .5, Math.abs(x))) });
      S.add(web(A, B, C, .014, .22), { bone: 1, k: .012, mat: FL }); S.add(web(A, C, D, .014, .20), { bone: 1, k: .012, mat: FL });
      const p = tube([[.09 * s, .44, .50, .040], [.215 * s, .42, .62, .044], [.225 * s, .40, .78, .032], [.085 * s, .39, .90, .005]], { n: 24, sx: .75 }); S.add(p, { bone: 3, k: .016, mat: (x, y, z) => m(CH, BO, smooth(.56, .72, z)) }); }
    for (let i = 0; i < 3; i++) S.add(ellipsoid([0, .535 - i * .028, -.12 - i * .145], [.135 - i * .018, .060, .092], [-.35, 0, 0]), { bone: 1, k: .008, mat: (x, y, z) => m(CH, BO, .75 * smooth(-.14 - i * .145, -.20 - i * .145, z)) });
    for (const s of [1, -1]) S.add(ellipsoid([.075 * s, .54, -.20], [.022, .022, .05]), { bone: 1, k: .010, mat: GL }); return S;
  },
  // tester: swollen blisters of acid on the back, a spout between them
  tester() {
    const S = base({ bulk: 1.02, blade: .45 });
    const sac = (c, r, rim) => { S.add(torus(V.add(c, [0, -r * .20, 0]), V.norm([c[0] * 1.4, 1, .1]), r * .92, r * .30, 1), { bone: 1, k: .012, mat: m(CH, BO, rim) }); S.add(ellipsoid(c, [r, r * 1.06, r]), { bone: 1, k: .006, mat: GL }); };
    sac([0, .575, -.20], .118, .35); sac([.112, .520, -.385], .088, .5); sac([-.112, .520, -.385], .088, .5); sac([0, .470, -.545], .070, .6);
    for (const s of [1, -1]) { S.add(tube([[.13 * s, .50, -.08, .030], [.205 * s, .62, -.17, .024], [.185 * s, .755, -.24, .004]], { n: 14 }), { bone: 1, k: .014, mat: (x, y) => m(CH, BO, smooth(.54, .66, y)) }); S.add(tube([[.19 * s, .43, -.30, .026], [.275 * s, .52, -.42, .020], [.265 * s, .64, -.50, .004]], { n: 14 }), { bone: 1, k: .014, mat: (x, y) => m(CH, BO, smooth(.46, .56, y)) }); } return S;
  },
  // reviewer: a tall bone frill behind the head with watching slits
  reviewer() {
    const S = base({ bulk: 1.0, blade: .6 }); const c = [0, .60, .27], R = a => .30 + .075 * Math.cos(a * 7) - .03 * Math.abs(a);
    const fr = field((x, y, z) => { const dx = x, dy = y - c[1] + .05, r = Math.hypot(dx, dy), a = Math.atan2(dx, dy), lean = z - (c[2] - .30 * r + .10 * r * r); return smax(smax(Math.abs(lean) * .92 - .021 - .006 * Math.cos(a * 14), (r - R(a)) * .8, .012), (Math.abs(a) - 1.62) * r, .02); }, [0, .70, .18, .46]);
    S.add(fr, { bone: 2, k: .016, mat: (x, y) => { const r = Math.hypot(x, y - .55), a = Math.atan2(x, y - .55); return m(m(CH, FL, .35 * smooth(.10, .2, r)), BO, smooth(R(a) - .085, R(a) - .02, r)); } });
    for (let i = -3; i <= 3; i++) { const a = i * .45, d = [Math.sin(a), Math.cos(a)]; S.add(tube([[d[0] * .06, .56 + d[1] * .06, .265, .022], [d[0] * .22, .55 + d[1] * .22, .225, .019], [d[0] * .40, .55 + d[1] * .40, .170, .003]], { n: 12 }), { bone: 2, k: .012, mat: (x, y) => m(CH, BO, smooth(.12, .24, Math.hypot(x, y - .55))) }); }
    for (const a of [-.68, -.23, .23, .68]) S.add(ellipsoid([Math.sin(a) * .205, .55 + Math.cos(a) * .205, .245], [.017, .034, .014], [0, 0, -a]), { bone: 2, k: .006, mat: GL }); return S;
  },
  // planner: a bare, folded mind riding on the back under a cage of ribs
  planner() {
    const S = base({ bulk: 1.0, blade: .3 }); const c = [0, .605, -.22], e = ellipsoid(c, [.165, .150, .215], [-.12, 0, 0]); const fold = (x, y, z) => { const q = fbm(x * 9 + 3, y * 9, z * 9, 2) * 5; return Math.abs(Math.sin(q * 3.1)); };
    S.add(field((x, y, z) => e.d(x, y, z) - .014 * fold(Math.abs(x) + .02, y, z) + .018 * smooth(.022, .0, Math.abs(x)), e.b), { bone: 1, k: .010, mat: (x, y, z) => { const f = fold(Math.abs(x) + .02, y, z); return m([0, .20, 0, .80], [0, .92, 0, .08], smooth(.25, .7, f)); } });
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const z = -.09 - i * .125; S.add(tube([[.15 * s, .46, z + .02, .026], [.215 * s, .60, z, .021], [.165 * s, .735, z - .02, .016], [.050 * s, .800 - i * .02, z - .045, .003]], { n: 18 }), { bone: 1, k: .012, mat: (x, y) => m(CH, BO, smooth(.50, .66, y)) }); }
    return S;
  },
  // worker: the plain build, a comb of long spines
  worker() {
    const S = base({ bulk: 1.05, blade: 1.05 });
    for (let i = 0; i < 5; i++) for (const s of [1, -1]) { const h = [.15, .21, .20, .15, .10][i], z = -.02 - i * .115; S.add(thorn([.055 * s, .54 - i * .022, z], [(.115 + h * .25) * s, .56 + h - i * .024, z - .08], .024, [0, .01, .015]), { bone: i < 1 ? 0 : 1, k: .014, mat: (x, y) => m(CH, BO, smooth(.55, .66, y)) }); }
    for (let i = 0; i < 3; i++) S.add(ellipsoid([0, .565 - i * .022, -.11 - i * .13], [.024, .018, .042]), { bone: 1, k: .008, mat: GL }); return S;
  },
};
// a bigger head reads better from afar: everything in front of the neck grows from the neck joint
const HG = 1.24, HP = [0, .455, .24], grow = S => { for (const p of S.p) if (p.bone === 2 || p.bone === 3 || p.bone >= 20) { const d = p.d, mt = p.mat, q = v => HP.map((h, i) => h + (v[i] - h) / HG); p.d = (x, y, z) => { const a = q([x, y, z]); return d(...a) * HG; }; p.b = [...HP.map((h, i) => h + (p.b[i] - h) * HG), p.b[3] * HG]; if (typeof mt === 'function') p.mat = (x, y, z, n) => mt(...q([x, y, z]), n); } return S; };
const headAt = v => HP.map((h, i) => h + (v[i] - h) * HG);
const meta = {
  bones: [[0, .40, 0], [0, .41, -.06], [0, .455, .24], [0, .44, .40], [...armU], [...armE], X(armU, -1), X(armE, -1), ...[1, -1].flatMap(s => legs.flatMap(([h, k]) => [X(h, s), X(k, s)])), headAt([.045, .59, .50]), headAt([-.045, .59, .50])],
  feet: [1, -1].flatMap(s => legs.map(l => X(l[2], s))), eyes: [headAt([.082, .522, .525]), headAt([-.082, .522, .525])], eyeR: .046,
};
for (const k of Object.keys(builds)) { if (only.length && !only.includes(k)) continue; build('bug-' + k, grow(builds[k]()), { tex: 1024, grain: .050, vox: .0095, tris: 11000, eps: .006, ao: .22, thick: .10, nf: 5, floor: 0, floorH: .24, out: `${OUT}/bug-${k}.bin`, meta }); }
