// The console frame: sinew and bone around black glass. Drawn once from the front and used as a stretchable picture.
// Units: 1 = 100 page pixels. x to the right, y up, the top beam runs along y = 0.
import { Sculpt, ellipsoid, tube, field, build, noise, smooth, mix, V, setMinR } from './sdf.mjs';
import { CH, FL, BO, m, saw, thorn } from './kit.mjs';
const OUT = process.argv[2], which = process.argv[3], draft = process.env.DRAFT === '1'; setMinR(.006);
const F = { phone: { w: 4.3, h: 2.05, dl: 1.27, dr: 1.17, row: .56, beam: .070, k: .8 }, wide: { w: 14.4, h: 2.02, dl: 2.42, dr: 2.34, row: 0, beam: .105, k: 1.15 } }[which];
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + (b - a) * rnd();
const S = new Sculpt({ soft: .03, msoft: .012, detail: (x, y, z) => .006 * noise(x * 11, y * 11, z * 11) + .003 * noise(x * 27, y * 27, z * 27) }); const hw = F.w / 2, { beam: b, k } = F;
const sinew = (pts, n, rings, mat = CH, kk = .03) => { const t = tube(pts, { n, mod: t => 1 + .14 * saw(t, rings, 1.2) }); S.add(t, { k: kk, mat: (x, y, z) => { const l = t.local(x, y, z), f = l.t * rings - Math.floor(l.t * rings); return m(m(mat, FL, (1 - smooth(0, .22, f)) * .75), BO, .55 * smooth(.35, .95, l.v / Math.max(.004, l.r)) * smooth(.3, .7, f)); } }); return t; };
// the beam, thicker and higher over both corners, thin over the middle
const top = x => { const c = smooth(hw - (F.dl + F.dr) * .62, hw, Math.abs(x)); return .02 + .085 * k * c + .020 * Math.sin(x * 2.3 + 1) * (1 - c); }, thick = x => b * (.72 + .95 * smooth(hw - 1.5 * k, hw, Math.abs(x)));
const N = Math.round(F.w * 5), P = []; for (let i = 0; i <= N; i++) { const x = mix(-hw - .08, hw + .08, i / N); P.push([x, top(x), 0, thick(x)]); } sinew(P, N * 6, Math.round(F.w * 7.5));
for (const s of [1, -1]) { // a second cord twists round the beam at each side
  const q = []; for (let i = 0; i <= 26; i++) { const t = i / 26, x = s * mix(hw + .05, hw - (s < 0 ? F.dl : F.dr) - .55 * k, t), a = t * 11; q.push([x, top(x) + Math.cos(a) * thick(x) * .95, Math.sin(a) * thick(x) * .95 + .02, b * mix(.62, .22, t)]); } sinew(q, 120, 24, m(CH, FL, .5), .018);
  // outer edge
  sinew([[s * (hw - .02), .10 * k, 0, b * 1.5], [s * (hw - .005), -.45, .02, b * .85], [s * (hw + .012), -1.1, .02, b * .70], [s * (hw + .005), -F.h - .1, 0, b * 1.0]], 60, 18);
  // corner horns
  for (let i = 0; i < 4; i++) { const x = s * (hw - .16 * k - i * .19 * k), y = top(x) + .02, h = [.30, .40, .29, .17][i] * k; S.add(tube([[x, y, .02, .055 * k], [x - s * .035 * k, y + h * .55, .05, .040 * k], [x - s * .13 * k, y + h, .07, .004]], { n: 16 }), { k: .025, mat: (a, c) => m(CH, BO, smooth(y - .01, y + h * .35, c)) }); }
}
for (let i = 0; i < Math.round(F.w * 1.5); i++) { const x = mix(-hw + 1.2 * k, hw - 1.2 * k, (i + rr(.1, .9)) / Math.round(F.w * 1.5)), h = rr(.06, .15) * k; S.add(thorn([x, top(x) + .02, .02], [x + rr(-.05, .05), top(x) + thick(x) + h, .04], .024 * k), { k: .015, mat: BO }); }
// uprights beside the map and the commands
for (const [x, s] of [[-hw + F.dl, -1], [hw - F.dr, 1]]) { const y0 = F.row ? -F.row : top(x); sinew([[x + s * .06, y0 + .03, .01, b * .95], [x, y0 - .22, .02, b * .62], [x + .012 * s, y0 - .8, .02, b * .50], [x, -F.h - .1, 0, b * .85]], 60, 20); S.add(thorn([x, y0 - .10, .04], [x - s * .15 * k, y0 - .20, .06], .026 * k), { k: .015, mat: BO }); S.add(ellipsoid([x + s * .02, y0, .03], [b * 1.25, b * 1.05, b * 1.1]), { k: .03, mat: m(CH, BO, .45) }); }
if (F.row) { const q = []; for (let i = 0; i <= 20; i++) { const x = mix(-hw, hw, i / 20); q.push([x, -F.row + .008 * Math.sin(x * 5), .0, b * (.42 + .30 * smooth(hw - .7, hw, Math.abs(x)))]); } sinew(q, 150, 40, CH, .02); }
{ const q = []; for (let i = 0; i <= 24; i++) { const x = mix(-hw, hw, i / 24); q.push([x, -F.h + .03 + .012 * Math.sin(x * 3.1), 0, b * (.55 + .5 * smooth(hw - .8, hw, Math.abs(x)))]); } sinew(q, 160, Math.round(F.w * 7), CH, .02); }
// loose tendrils that reach over the glass
for (let i = 0; i < Math.round(F.w * 1.1); i++) { const side = rnd() < .5 ? -1 : 1, x = side * (hw - rr(.1, (side < 0 ? F.dl : F.dr) + .5)), L = rr(.10, .26) * k; S.add(tube([[x, top(x) - .02, .03, .020 * k], [x + rr(-.05, .05), top(x) - thick(x) - L * .4, .05, .014 * k], [x + rr(-.09, .09), top(x) - thick(x) - L, .03, .002]], { n: 14 }), { k: .02, mat: m(FL, CH, .35) }); }
const parts = which === 'phone' ? 1 : 1; build('frame-' + which, S, { tex: 1024, grain: which === 'phone' ? .055 : .085, skin: false, vox: which === 'phone' ? (draft ? .016 : .0105) : (draft ? .034 : .021), tris: which === 'phone' ? 45000 : 70000, eps: .007, ao: .13, thick: .06, nf: 7, box: [[-hw - .05, -F.h - .06, -.22], [hw + .05, .75 * k, .24]], out: `${OUT}/frame-${which}.bin` });
