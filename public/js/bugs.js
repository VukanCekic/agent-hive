// The little ones: rig, moods, eyes and drawing. Behaviour (where to go, what to do) lives in hive.js.
import * as THREE from '../vendor/three.module.min.js';
import { groundHeight } from './ground.js';
import { pitAt } from './soil.js';
import { loadSculpt, loadSkin, Palette, chitinMaterial, depthMaterial, instanced, PALETTE_GLSL, shared } from './creature.js';

export const TRADES = ['scout', 'builder', 'tester', 'reviewer', 'planner', 'worker'];
/** one light colour per kind of work, shared with the interface */
export const ROLE_COLOR = { scout: '#38b6ff', builder: '#ff9a2e', tester: '#79f52c', reviewer: '#ff5570', planner: '#b45cff', worker: '#ffd76a' };
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt)), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const T = { w: new THREE.Matrix4(), b: new THREE.Matrix4(), m: new THREE.Matrix4(), t: new THREE.Matrix4(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), e: new THREE.Euler(), a: v(), c: v(), d: v(), f: v(), h: v(), k: v(), n: v(), i: new THREE.Matrix4(), one: v(1, 1, 1), s: v() };

export class Bug {
  constructor(row, trade, seed) {
    this.row = row; this.trade = trade; this.seed = seed; this.pos = v(); this.yaw = 0; this.scale = 1; this.phase = seed * 7; this.visible = true;
    this.mood = 'working'; this.act = null; this.moving = false; this.look = null; this.hit = 0; this.select = 0; this.selected = false; this.beat = 1; this.shade = 1; this.wet = 0; this.soak = 0; this.soakTop = 0;
    this.p = { low: 0, pitch: 0, headP: 0, headY: 0, lidU: .12, lidL: 0, pupil: 1, gx: 0, gy: 0, armUp: 0, armFold: 0, chin: 0, busy: 1, life: 1, glow: 1, jaw: 0, fold: 0, scoop: 0, nap: 0 }; this.air = seed;
    this.o = { y: 0, z: 0, pitch: 0, roll: 0, shake: 0, tuck: 0, curl: 0, legs: null, beat: null, through: 0, pit: null };  // set by an act: lifted, pushed ahead, tipped, rolled over, legs drawn in (all, or front, middle, hind), claw beat, on its way through the floor
    this.fix = { lift: 0, head: 0, arm: [0, 0] }; this.head = v();
    this.blink = 1 + seed % 3; this.strike = 0; this.side = 1; this.feet = null; this.turn = 0; this.holds = null; this.last = v(); this.vel = v();
  }
  /** puts every foot down where it belongs, at once */
  plant() { this.feet = null; }
}
const MOODS = { // targets each creature drifts towards
  working: { low: 0, pitch: .06, headP: .10, lidU: .34, lidL: .02, pupil: 1, armUp: .10, armFold: 0, chin: 0, busy: 1, life: 1, glow: 1, jaw: .3, fold: 0, scoop: 0 },
  walking: { low: .03, pitch: .06, headP: -.06, lidU: .05, lidL: 0, pupil: 1.1, armUp: .16, armFold: .15, chin: 0, busy: 0, life: 1, glow: .9, jaw: .5, fold: 0, scoop: 0 },
  quiet: { low: .10, pitch: .08, headP: .10, lidU: .48, lidL: .12, pupil: .8, armUp: -.35, armFold: .9, chin: .3, busy: 0, life: .92, glow: .45, jaw: 0, fold: 0, scoop: 0 },
  done: { low: .255, pitch: .02, headP: .34, lidU: 1.02, lidL: .55, pupil: .7, armUp: -.80, armFold: 1.45, chin: 0, busy: 0, life: .70, glow: .14, jaw: 0, fold: 1, scoop: 0 },
  drowsy: { low: .235, pitch: .02, headP: -.10, lidU: .40, lidL: .16, pupil: .9, armUp: -.70, armFold: 1.35, chin: 0, busy: 0, life: .85, glow: .35, jaw: 0, fold: 1, scoop: 0 },
  inside: { low: 0, pitch: 0, headP: .35, lidU: .30, lidL: .1, pupil: 1.2, armUp: -.75, armFold: 1.5, chin: 0, busy: 0, life: 1, glow: .7, jaw: 0, fold: 1, scoop: 0 },
  climbing: { low: .04, pitch: 0, headP: -.18, lidU: .10, lidL: 0, pupil: 1.2, armUp: .30, armFold: .25, chin: 0, busy: 0, life: 1, glow: .8, jaw: .7, fold: .3, scoop: .22 },
  looking: { low: .06, pitch: .04, headP: -.05, lidU: 0, lidL: 0, pupil: 1.3, armUp: .05, armFold: .45, chin: 0, busy: 0, life: 1, glow: .9, jaw: .2, fold: .3, scoop: 0 },
  breaking: { low: 0, pitch: 0, headP: -.12, lidU: .55, lidL: .15, pupil: .8, armUp: .55, armFold: .05, chin: 0, busy: 0, life: 1, glow: .8, jaw: .4, fold: .2, scoop: .75 },
  crouch: { low: .22, pitch: -.10, headP: .08, lidU: .16, lidL: .1, pupil: .8, armUp: -.30, armFold: .8, chin: 0, busy: 0, life: 1, glow: 1.1, jaw: 0, fold: .2, scoop: 0 },
  flying: { low: 0, pitch: 0, headP: -.25, lidU: 0, lidL: 0, pupil: 1.3, armUp: .75, armFold: -.1, chin: 0, busy: 0, life: 1, glow: 1.1, jaw: 1, fold: 0, scoop: 0 },
  calling: { low: -.02, pitch: -.46, headP: -.30, lidU: .30, lidL: .05, pupil: .9, armUp: 1.75, armFold: -.45, chin: 0, busy: 0, life: 1, glow: 1.5, jaw: 1.5, fold: 0, scoop: 0 },
  digging: { low: .12, pitch: .26, headP: .25, lidU: .50, lidL: .1, pupil: .8, armUp: -.10, armFold: .1, chin: 0, busy: 0, life: .95, glow: .5, jaw: 0, fold: .15, scoop: 1 },
  hurt: { low: .10, pitch: -.12, headP: -.30, lidU: .10, lidL: 0, pupil: .5, armUp: .55, armFold: 0, chin: 0, busy: 0, life: .95, glow: .8, jaw: 1.4, fold: -.12, scoop: 0 },
  dying: { low: .19, pitch: .14, headP: .30, lidU: .55, lidL: .15, pupil: .6, armUp: -.25, armFold: .4, chin: 0, busy: 0, life: .75, glow: .35, jaw: .7, fold: -.22, scoop: 0 },
  dead: { low: .275, pitch: .06, headP: .42, lidU: 1.05, lidL: .6, pupil: .5, armUp: -.60, armFold: .9, chin: 0, busy: 0, life: 0, glow: 0, jaw: .9, fold: .35, scoop: 0 },
};
const TRUNK = [0, 1], HEAD = [2, 3, 20, 21], ARM0 = [4, 5], ARM1 = [6, 7];
const CURL = [[.17, .24, .34], [.21, .21, .02], [.16, .25, -.36], [-.17, .24, .34], [-.21, .21, .02], [-.16, .25, -.36]]; // where the feet go when the legs are drawn in, in the body's own space

/** the outermost points of every part that must not go through the floor */
function hullOf(g) {
  const P = g.attributes.position.array, B = g.attributes.aBone.array, W = g.attributes.aWeight.array, out = {}, D = []; for (let i = 0; i < 34; i++) { const y = 1 - 2 * (i + .5) / 34, q = Math.sqrt(1 - y * y), a = i * 2.39996; D.push([Math.cos(a) * q, y, Math.sin(a) * q]); }
  for (const b of [0, 1, 2, 3, 4, 5, 6, 7, 20, 21]) { const best = D.map(() => -1e9), at = D.map(() => -1); for (let i = 0; i < P.length / 3; i++) { let w = 0; for (let k = 0; k < 4; k++) if (B[i * 4 + k] === b) w += W[i * 4 + k]; if (w < 140) continue; for (let d = 0; d < D.length; d++) { const v = P[i * 3] * D[d][0] + P[i * 3 + 1] * D[d][1] + P[i * 3 + 2] * D[d][2]; if (v > best[d]) { best[d] = v; at[d] = i; } } } out[b] = Float32Array.from([...new Set(at.filter(i => i >= 0))].flatMap(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])); }
  return out;
}

export class Swarm {
  static async load(renderer, max = 64) {
    const geos = {}, skins = {}; await Promise.all(TRADES.map(async t => { [geos[t], skins[t]] = await Promise.all([loadSculpt(`assets/bug-${t}.bin`), loadSkin(renderer, `assets/bug-${t}-skin.webp`)]); })); return new Swarm(geos, max, skins);
  }
  constructor(geos, max, skins = {}) {
    this.max = max; const meta = this.meta = geos.worker.userData; this.pal = new Palette(meta.bones, max); this.group = new THREE.Group(); this.bugs = [];
    this.mat = Object.fromEntries(TRADES.map(t => [t, chitinMaterial({ palette: this.pal, skin: skins[t], scale: 4.2, bump: 1.0, fleshScale: 1.1, coat: .85, coatRough: .20, env: 1.15, look: { chitin: '#2a1b22', chitin2: '#7a5642', flesh: '#6d2688', bone: '#e2c897', glow: ROLE_COLOR[t], glowAmt: 1.9, sss: .55, rim: .9 } })]));
    const dep = depthMaterial(this.pal); this.mesh = {}; for (const t of TRADES) { const m = instanced(geos[t], this.mat[t], dep, max); m.visible = false; this.mesh[t] = m; this.group.add(m); }
    this.legs = [0, 1, 2, 3, 4, 5].map(i => { const h = v(...meta.bones[8 + i * 2]), k = v(...meta.bones[9 + i * 2]), f = v(...meta.feet[i]); return { h, k, f, l1: h.distanceTo(k), l2: k.distanceTo(f), d1: k.clone().sub(h).normalize(), d2: f.clone().sub(k).normalize(), out: i < 3 ? 1 : -1, grp: [0, 1, 0, 1, 0, 1][i] }; });
    this.piv = meta.bones.map(b => v(...b)); this.bm = meta.bones.map(() => new THREE.Matrix4());
    this.hull = Object.fromEntries(TRADES.map(t => [t, hullOf(geos[t])])); this.dep = dep; this.buildEyes(meta, max); this.buildBlobs(max);
  }
  buildEyes(meta, max) {
    const s = new THREE.SphereGeometry(1, 28, 20), g = new THREE.InstancedBufferGeometry(); const n = s.attributes.position.count, pos = new Float32Array(n * 6), ctr = new Float32Array(n * 6), idx = [];
    for (let e = 0; e < 2; e++) { for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) pos[(e * n + i) * 3 + j] = s.attributes.position.getComponent(i, j); ctr.set(meta.eyes[e], (e * n + i) * 3); } for (const k of s.index.array) idx.push(k + e * n); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aEye', new THREE.BufferAttribute(ctr, 3)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(v(), 1e4);
    const a = this.eyeRows = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); g.setAttribute('iRow', a); g.instanceCount = 0;
    const m = new THREE.MeshPhysicalMaterial({ roughness: .22, clearcoat: .22, clearcoatRoughness: .4, envMapIntensity: .6 }); const pal = this.pal;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uBones: { value: pal.tex }, uTime: shared.uTime, uEyeK: shared.uEyeK });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aEye; varying vec3 vL; varying vec4 vG, vE; varying float vLife, vSide; ${PALETTE_GLSL(pal.nb)}`)
        .replace('#include <beginnormal_vertex>', 'mat4 SK = boneAt(2.); vec3 objectNormal = normalize(mat3(SK) * normal); vL = position; vG = stateAt(1); vE = stateAt(2); vLife = stateAt(0).y; vSide = sign(aEye.x);')
        .replace('#include <begin_vertex>', `vec4 sk = stateAt(3); vec3 e0 = aEye * vec3(.95, 1., 1.) + vec3(0., 0., -.004); float gone = sk.y * (1. - smoothstep(sk.x - .02, sk.x + .10, (SK * vec4(e0, 1.)).y)); vec3 transformed = squeeze((SK * vec4(e0 + vec3(0., -.006, 0.) + position * vec3(.94, position.y > 0. ? .62 : .90, 1.) * ${(meta.eyeR * 1.16).toFixed(4)} * (1. - gone), 1.)).xyz, 2.);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uEyeK; varying vec3 vL; varying vec4 vG, vE; varying float vLife, vSide; uniform float uTime; float eLid, eIris, ePup; vec3 eGlow;')
        .replace('#include <color_fragment>', /* glsl */`
          vec3 d = normalize(vL); { float c = .85, n = .527 * vSide; d = vec3(d.x * c - d.z * n, d.y, d.x * n + d.z * c); } float gx = vG.x + vSide * .10 * vLife + vSide * .55 * (1. - vLife); vec3 g = normalize(vec3(sin(gx) * cos(vG.y), sin(vG.y) + (1. - vLife) * vSide * .35, cos(gx) * cos(vG.y)));
          float a = acos(clamp(dot(d, g), -1., 1.)); vec3 t = normalize(cross(vec3(0., 1., 0.), g)), b = cross(g, t); float th = atan(dot(d, b), dot(d, t));
          // a slit between two horny lids, low at the snout and high at the temple: ember inside, a thin upright pupil, no white, no round iris
          float out1 = vSide * d.x, ph = atan(d.y, max(d.z, .02)), wide = max(0., 1. - pow(abs(out1 - .24) / 1.02, 2.4)), mid = .06 + out1 * .42, half1 = .60 * wide; float up = mid + half1 * (1. - 1.75 * vG.z - .22 * step(.99, vG.z)), lo = mid - half1 * (.80 - 1.2 * vE.x);
          float lu = smoothstep(-.012, .012, ph - up), ll = smoothstep(-.012, .012, lo - ph); eLid = max(max(lu, ll), 1. - smoothstep(.0, .05, wide)); float px = d.x - sin(gx) * .8, pw = .060 * vG.w * (.35 + .65 * wide); ePup = 1. - smoothstep(pw, pw + .035, abs(px)); eIris = 1.;
          float k = clamp(abs(px) * 1.5, 0., 1.), fib = .5 + .5 * sin(px * 60. + sin(ph * 23.) * 1.5); vec3 iri = mix(vec3(1., .42, .035), vec3(.80, .075, .006), smoothstep(.05, .75, k)) * mix(.75, 1.1, fib);
          vec3 col = mix(iri * .35, vec3(.004), ePup); eGlow = iri * (1. - ePup) * 1.7 * vLife * vLife;
          float edge = max(1. - smoothstep(0., .13, abs(ph - up)), 1. - smoothstep(0., .11, abs(ph - lo))) * smoothstep(.0, .3, wide), fold = .5 + .5 * sin((ph - mid) * 17. + sin(d.x * 9.) * .8);
          vec3 lid = mix(vec3(.022, .013, .016), vec3(.085, .050, .050), fold * .7) * (.45 + .55 * smoothstep(-.9, .5, d.y)); lid = mix(lid, vec3(.105, .066, .050), edge * .6); float shade = smoothstep(.0, .16, up - ph) * .6 + .4; diffuseColor.rgb = mix(col * shade, lid, eLid); eGlow *= (1. - eLid) * shade;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.20, .85, eLid);')
        .replace('#include <emissivemap_fragment>', /* glsl */`{ vec3 n0 = normalize(vNormal); float c1 = smoothstep(.988, .995, dot(n0, normalize(vec3(-.30, .34, .88)))); totalEmissiveRadiance += eGlow * 1.35 * uEyeK + vec3(1., .80, .62) * c1 * .25 * (1. - eLid) * vLife; }`);
    };
    this.eyes = new THREE.Mesh(g, m); this.eyes.frustumCulled = false; this.eyes.receiveShadow = true; this.group.add(this.eyes); s.dispose();
  }
  buildBlobs(max) { // soft contact shade under every creature
    const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); g.setAttribute('position', p.attributes.position); g.setIndex(p.index); g.boundingSphere = new THREE.Sphere(v(), 1e4);
    this.blobA = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.blobB = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); g.setAttribute('iA', this.blobA); g.setAttribute('iB', this.blobB); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, fog: false,
      vertexShader: 'attribute vec4 iA; attribute vec2 iB; varying vec2 q; varying float a; void main(){ q = position.xz; a = iB.x; float c = cos(iA.w), s = sin(iA.w); vec2 r = vec2(position.x * .78, position.z) * iB.y; vec3 p = vec3(iA.x + r.x * c + r.y * s, iA.y + .025, iA.z - r.x * s + r.y * c); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); gl_Position.z -= .0006 * gl_Position.w; }',
      fragmentShader: 'varying vec2 q; varying float a; void main(){ float d = length(q); float k = (1. - smoothstep(.1, 1., d)); gl_FragColor = vec4(vec3(1. - k * k * a), 1.); }' });
    this.blobs = new THREE.Mesh(g, m); this.blobs.frustumCulled = false; this.blobs.renderOrder = 2; this.group.add(this.blobs);
  }
  add(trade, seed) { const used = new Set(this.bugs.map(b => b.row)); let r = 0; while (used.has(r)) r++; if (r >= this.max) return null; const b = new Bug(r, TRADES.includes(trade) ? trade : 'worker', seed); this.bugs.push(b); this.dirty = true; return b; }
  remove(b) { this.bugs = this.bugs.filter(x => x !== b); this.dirty = true; }
  layout() { for (const t of TRADES) this.mesh[t].setRows(this.bugs.filter(b => b.visible && b.trade === t).map(b => b.row)); const vis = this.bugs.filter(b => b.visible); vis.forEach((b, i) => { this.eyeRows.array[i] = b.row; }); this.eyeRows.needsUpdate = true; this.eyes.geometry.instanceCount = vis.length; this.eyes.visible = vis.length > 0; this.dirty = false; }

  update(time, dt, still = false) {
    if (this.dirty) this.layout(); let nb = 0;
    for (const b of this.bugs) { if (!b.visible) continue; this.pose(b, time, dt, still); const o = nb * 4; this.blobA.array.set([b.pos.x, b.pos.y, b.pos.z, b.yaw], o); this.blobB.array.set([.82 * clamp(1 - b.o.y / b.scale * 1.6) * b.shade, (.78 - .16 * clamp(b.p.fold)) * b.scale], nb * 2); nb++; }
    this.blobs.geometry.instanceCount = nb; this.blobA.needsUpdate = this.blobB.needsUpdate = true; this.pal.tex.needsUpdate = true;
  }
  /** the ground under one creature: the floor, the earth it has thrown up, and the pit it has dug */
  ground(b, x, z) { const y = this.high(x, z), P = b.o.pit; if (!P) return y; const q = pitAt(P, x, z); return y + q.up - q.down; }
  high(x, z) { return this.space ? this.space.high(x, z) : groundHeight(x, z); }
  /** Feet stand still on the floor until the body has moved on, then three of them step at a time. */
  walk(b, dt, still) {
    const S = b.scale, c = Math.cos(b.yaw), sn = Math.sin(b.yaw), p = b.p, F = b.feet ||= this.legs.map(() => ({ x: 0, y: 0, z: 0, u: 2, free: 1, sx: 0, sy: 0, sz: 0, d: .2 })); const fresh = F[0].u === 2;
    b.vel.set(b.pos.x - b.last.x, 0, b.pos.z - b.last.z); const jump = b.vel.length() > 1.2 * S; if (dt > 0) b.vel.multiplyScalar(jump ? 0 : 1 / dt); b.last.copy(b.pos); const spin = Math.abs(wrapA(b.yaw - (b.yaw0 ?? b.yaw))) / Math.max(dt, .001); b.yaw0 = b.yaw; const pace = Math.min(3, b.vel.length() / S + spin * .55), busy = pace > .06, D = clamp(.30 - .075 * pace, .13, .30);
    const wide = (1 + Math.max(0, p.low) * .30) * (1 - .40 * p.fold), err = [0, 0], up = [false, false];
    this.legs.forEach((L, i) => { const f = F[i], hold = b.holds?.[i]; let hx, hy, hz; if (hold) { hx = hold[0]; hy = hold[1]; hz = hold[2]; } else { const lx = L.f.x * wide * S, lz = L.f.z * (1 - .22 * p.fold) * S; const P = b.o.pit, oz = P ? b.o.z : 0; hx = b.pos.x + lx * c + (lz + oz) * sn; hz = b.pos.z - lx * sn + (lz + oz) * c; if (P && P.hole > .02) { const q = pitAt(P, hx, hz), m = q.edge * 1.16; if (q.r < m) { const u = m / Math.max(.05, q.r); hx = P.x + (hx - P.x) * u; hz = P.z + (hz - P.z) * u; } } hy = this.ground(b, hx, hz) + (P ? .030 * S * Math.min(1, P.lip / (.05 * S)) : 0); } f.hx = hx; f.hy = hy; f.hz = hz; f.hold = !!hold;
      if (fresh || jump || still) { f.x = hx; f.y = hy; f.z = hz; f.u = 1; } if (f.u < 1) up[L.grp] = true; err[L.grp] = Math.max(err[L.grp], Math.hypot(hx - f.x, hz - f.z, (hy - f.y) * .7)); });
    const lim = (busy ? .13 : .05) * S; for (const g of [b.turn, 1 - b.turn]) if (err[g] > lim && !up[0] && !up[1]) { this.legs.forEach((L, i) => { const f = F[i]; if (L.grp === g && Math.hypot(f.hx - f.x, f.hz - f.z, f.hy - f.y) > lim * .3) { f.u = 0; f.sx = f.x; f.sy = f.y; f.sz = f.z; f.d = f.hold ? .34 : D; up[g] = true; } }); if (up[g]) { b.turn = 1 - g; break; } }
    let sum = 0; for (let i = 0; i < 6; i++) { const f = F[i]; if (f.u < 1) { f.u = Math.min(1, f.u + dt / f.d); const e = f.u * f.u * (3 - 2 * f.u), lead = f.hold ? 0 : f.d * .85; const tx = f.hx + b.vel.x * lead, tz = f.hz + b.vel.z * lead, ty = f.hold ? f.hy : this.ground(b, tx, tz); f.x = f.sx + (tx - f.sx) * e; f.z = f.sz + (tz - f.sz) * e; f.y = f.sy + (ty - f.sy) * e + Math.sin(f.u * Math.PI) * (f.hold ? .20 : .11 + .03 * pace) * S; } sum += f.u < 1 ? f.sy : f.y; }
    return sum / 6;
  }
  pose(b, time, dt, still) {
    const s = b.seed, p = b.p, O = b.o, A = b.act; let mood = A || (b.moving && b.mood !== 'failed' ? 'walking' : b.mood); if (mood === 'done' && b.selected) mood = 'drowsy'; if (mood === 'failed') mood = 'dead'; const M = MOODS[mood] || MOODS.working, l = still ? 60 : b.rate || 4; const t = still ? s * 3.1 : time + s * 13.7;
    for (const k in M) p[k] = damp(p[k], M[k], l, dt);
    // blinking and gaze
    const asleep = mood === 'done' || mood === 'dead'; b.blink -= dt; let bl = 0; if (!still && !asleep) { if (b.blink < 0) { bl = 1 - Math.abs(clamp(-b.blink / .16) * 2 - 1); if (b.blink < -.16) b.blink = 1.6 + ((Math.sin(t * 91.7) + 1) * 2.1); } }
    let gx = Math.sin(t * .37) * .28 + Math.sin(t * 1.13) * .10, gy = Math.sin(t * .53 + 1) * .12, hy = Math.sin(t * .31) * .18, hp = 0; if (still || asleep) { gx *= .3; gy = 0; hy *= .2; }
    if (mood === 'quiet') { gy = .34 + Math.sin(t * .23) * .1; gx = Math.sin(t * .19) * .4; hy = Math.sin(t * .17) * .22; } if (mood === 'looking') { hy = Math.sin(t * 1.3) * .55; gx = Math.sin(t * 1.3 + .4) * .4; }
    if (b.look) { T.a.copy(b.look).sub(b.pos); const c = Math.cos(b.yaw), sn = Math.sin(b.yaw), lx = T.a.x * c - T.a.z * sn, lz = T.a.x * sn + T.a.z * c; const yw = Math.atan2(lx, lz), pt = Math.atan2(T.a.y - .5 * b.scale, Math.hypot(lx, lz)); if (Math.abs(yw) < 2.2) { hy = clamp(yw * .62, -.75, .75); gx = clamp(yw - hy, -.55, .55); hp = clamp(-pt * .5, -.5, .3); gy = clamp(pt + hp + .1, -.35, .45); } }
    p.headY = damp(p.headY, hy, 4, dt); p.gx = damp(p.gx, gx, 11, dt); p.gy = damp(p.gy, gy, 11, dt); p.hp2 = damp(p.hp2 || 0, hp, 4, dt);
    // work: claws tap in turn, a real step makes a hard strike
    b.strike = Math.max(0, b.strike - dt * 1.25); b.hit = Math.max(0, b.hit - dt * 1.2); b.select = damp(b.select, b.selected ? 1 : 0, 7, dt);
    const wk = still ? 0 : p.busy; const c0 = Math.sin(t * 2.5 * b.beat), c1 = Math.sin(t * 2.5 * b.beat + 2.4); const st = b.strike > 0 ? Math.sin((1 - b.strike) * Math.PI) * (1 - (1 - b.strike) * .3) : 0; const sw = Math.pow(Math.max(0, Math.sin(b.strike * Math.PI)), .7);
    // the feet decide how high the body stands
    const flying = O.y > .02 && !b.holds && !O.pit; let base = flying ? (b.feet = null, this.high(b.pos.x, b.pos.z)) : this.walk(b, dt, still); if (O.pit) base = this.high(b.pos.x, b.pos.z); b.pos.y = b.holds ? b.pos.y : still || !b.seated ? base : damp(b.pos.y, base, 9, dt); b.seated = !flying;
    const pace = clamp(b.vel.length() / b.scale / 1.1), breathe = still || mood === 'dead' ? 0 : Math.sin(b.air += dt * (asleep ? .95 : 2.1)), br = breathe * .009 * p.life; p.nap = damp(p.nap, asleep ? 1 : 0, 3, dt); if (!still) b.phase += dt * (.35 + pace) * 2.4 * (pace > .05 ? 1 : 0); const ph = b.phase * Math.PI;
    const by = br - p.low + pace * Math.abs(Math.sin(ph)) * .018 + st * .05, roll = pace * Math.sin(ph) * .035 + (still ? 0 : wk * Math.sin(t * 1.3 * b.beat) * .030), pit = p.pitch - st * .10 + sw * .06, jit = still ? 0 : O.shake;
    T.w.compose(T.a.set(b.pos.x + Math.sin(b.yaw) * O.z, b.pos.y + O.y, b.pos.z + Math.cos(b.yaw) * O.z), T.q.setFromEuler(T.e.set(0, b.yaw, 0, 'YXZ')), T.s.setScalar(b.scale));
    // body: turns about its own middle, whatever the legs do
    const B = this.bm, Pv = this.piv, X = b.fix, cl = O.curl, solid = !b.holds && !flying && O.through < 1 && (asleep || A || p.low > .08); let jaw = 1;
    const child = (i, par, ex, ey, ez, k = 1) => { const c = Pv[i]; T.m.makeRotationFromEuler(T.e.set(ex, ey, ez, 'YXZ')); if (k !== 1) T.m.scale(T.d.set(k, k, k)); T.m.setPosition(c.x, c.y, c.z); T.t.makeTranslation(-c.x, -c.y, -c.z); B[i].copy(B[par]).multiply(T.m).multiply(T.t); };
    const trunk = () => {
    T.b.makeRotationFromEuler(T.e.set(pit + O.pitch + jit * .10 * Math.sin(t * 47), jit * .16 * Math.sin(t * 39 + 1), roll + O.roll + jit * .34 * Math.sin(t * 43), 'YXZ')); T.b.setPosition(0, .42 + by + X.lift, 0); T.t.makeTranslation(0, -.42, 0); T.b.multiply(T.t);
    B[0].copy(T.b);
    child(1, 0, (still ? 0 : breathe * .025 * p.life) + p.chin * .08 + cl * .42 + p.nap * .10, pace * Math.sin(ph + .8) * .07 + (still ? 0 : wk * Math.sin(t * 1.3 * b.beat - .9) * .05), 0, 1 + breathe * (.012 + .018 * p.nap) * p.life);
    child(2, 0, p.headP - X.head + p.hp2 - (pit + O.pitch * .55) * .75 + (still ? 0 : wk * c0 * .05) + sw * .12 + cl * .25, p.headY + jit * .3 * Math.sin(t * 41), (mood === 'quiet' ? Math.sin(t * .21) * .10 + .06 : 0) - O.roll * .25);
    child(3, 2, p.jaw * .20 * jaw + (still ? 0 : wk * Math.max(0, Math.sin(t * 6.1)) * .05), 0, 0);
    for (const sd of [0, 1]) { const g = sd ? -1 : 1, up = 4 + sd * 2, tap = wk * (sd ? c1 : c0), hard = (b.side > 0) === (sd === 0) ? 1 : .25; const chin = p.chin * (sd === (s % 2 > 1 ? 1 : 0) ? 1 : .25), dv = (O.beat ?? t * 6.4) + sd * Math.PI, dg = still ? 0 : p.scoop, dU = dg * (.14 - .52 * Math.sin(dv)), dF = dg * (.20 - .66 * Math.sin(dv - .7)), af = X.arm[sd];
      child(up, 0, -p.armUp * .7 + tap * .13 - st * .42 * hard + sw * .42 * hard + p.armFold * .20 + chin * .10 + dU - af, g * (-p.armFold * .30 - chin * .28), g * (cl * .3 + (breathe * .02 + .22 * jit * Math.sin(t * 37)))); child(up + 1, up, tap * .20 - st * .50 * hard + sw * .55 * hard + p.armFold * .30 - chin * .38 + cl * .55 + dF - af * .35, g * (-p.armFold * .22 - chin * .35), 0); }
    for (const sd of [0, 1]) child(20 + sd, 2, (still ? 0 : Math.sin(t * 2.1 + sd) * .10 * p.life) + pace * .16, 0, (still ? 0 : Math.sin(t * 1.7 + sd * 2) * .09 * p.life));
    };
    // how deep the lowest point of these parts is under the floor it lies on, in body sizes
    const c1y = Math.cos(b.yaw), s1y = Math.sin(b.yaw), S = b.scale, H = this.hull[b.trade], dug = O.pit, under = list => { let m = -1; for (const i of list) { const P = H[i], e = B[i].elements; for (let k = 0; k < P.length; k += 3) { const x = P[k], y = P[k + 1], z = P[k + 2], X1 = e[0] * x + e[4] * y + e[8] * z + e[12], Y1 = e[1] * x + e[5] * y + e[9] * z + e[13], Z1 = e[2] * x + e[6] * y + e[10] * z + e[14], wx = b.pos.x + (X1 * c1y + Z1 * s1y) * S, wz = b.pos.z + (-X1 * s1y + Z1 * c1y) * S; let d; if (dug) { const q = pitAt(dug, wx + O.z * s1y, wz + O.z * c1y); d = (this.high(wx, wz) + q.up - q.down - b.pos.y - O.y) / S - Y1; if (q.r > q.edge && q.out < .4 * S) d = Math.min(d, q.out / S * 1.4 + .02); } else d = (this.high(wx, wz) - b.pos.y) / S - Y1; if (d > m) m = d; } } return m + .022; };
    trunk(); if (solid) { const hold = 1 - O.through, give = still ? 1 : Math.min(.5, dt * 5); jaw = 1 - clamp(p.low * 5 - .6);
      { trunk(); const d0 = under(TRUNK), dh = under(HEAD), a = [under(ARM0), under(ARM1)], room = d => Math.max(0, -d - .012) * give; X.lift = Math.max(0, X.lift - room(Math.max(d0, dh, a[0], a[1]))); X.head = Math.max(0, X.head - room(dh) * 2); for (const k of [0, 1]) X.arm[k] = Math.max(0, X.arm[k] - room(a[k]) * 1.4); trunk(); }
      for (let n = 0; n < 5; n++) { const d0 = under(TRUNK), dh = under(HEAD), a0 = under(ARM0), a1 = under(ARM1); if (d0 < .002 && dh < .002 && a0 < .002 && a1 < .002) break; if (d0 > 0) X.lift += d0 * hold; const rest = dh - Math.max(0, d0); if (rest > 0) { if (X.head < .8) X.head += rest * 2.6 * hold; else X.lift += rest * hold; } for (const [k, d] of [[0, a0], [1, a1]]) { const q = d - Math.max(0, d0); if (q > 0) { if (X.arm[k] < 1.3) X.arm[k] += q * 1.7 * hold; else X.lift += q * hold; } } trunk(); }
    } else if (X.lift + X.head + X.arm[0] + X.arm[1] > 1e-4) { const k = still ? 0 : Math.exp(-dt * 5); X.lift *= k; X.head *= k; X.arm[0] *= k; X.arm[1] *= k; }
    b.head.set(0, .56, .40).applyMatrix4(B[2]).applyMatrix4(T.w);
    // legs: two-bone reach to where the foot stands, or drawn in against the body
    T.i.copy(T.w).invert(); const F = b.feet;
    for (let i = 0; i < 6; i++) {
      const L = this.legs[i], bf = 8 + i * 2, q = CURL[i]; T.h.copy(L.h).applyMatrix4(B[0]); const own = b.holds === undefined || !b.holds ? 0 : b.holds[i] ? 0 : 1; const f = F?.[i]; if (f) f.free = damp(f.free ?? 0, own, still ? 60 : 7, dt); const tuck = Math.max(O.tuck, O.legs ? O.legs[i % 3] : 0, flying ? 1 : 0, f?.free && b.holds ? f.free : 0), low = q => (this.ground(b, b.pos.x + (q.x * c1y + (q.z + (dug ? O.z / S : 0)) * s1y) * S, b.pos.z + (-q.x * s1y + (q.z + (dug ? O.z / S : 0)) * c1y) * S) - b.pos.y - (dug ? O.y : 0)) / S;
      T.d.set(q[0] * (1 - cl * .35), q[1] - cl * .06, q[2] * (1 - cl * .30)); if (flying) { T.d.set(L.f.x * .74, .10, L.f.z * 1.02 - .06); } T.d.applyMatrix4(B[0]); if (f && !flying) { T.f.set(f.x, f.y, f.z).applyMatrix4(T.i); if (!still && pace < .05 && mood === 'working') { const u = (t * .45 + i * .37) % 1; if (u < .16) T.f.y += Math.sin(u / .16 * Math.PI) * .05 * wk; } if (cl > 0 && !still) T.f.y += 0; T.f.lerp(T.d, tuck); } else T.f.copy(T.d);
      const firm = !flying && !b.holds && (O.through <= 0 || (dug && tuck < .5)); if (tuck > .01 && firm) { const fl = low(T.f) + .060 * tuck; if (T.f.y < fl) T.f.y = fl; }
      T.d.copy(T.f).sub(T.h); let D = T.d.length(); const mx0 = (L.l1 + L.l2) * .998, mn = Math.abs(L.l1 - L.l2) * 1.02; if (D > mx0) { T.d.multiplyScalar(mx0 / D); D = mx0; T.f.copy(T.h).add(T.d); } else if (D < mn) { T.d.multiplyScalar(mn / (D || 1)); D = mn; T.f.copy(T.h).add(T.d); } T.d.divideScalar(D || 1);
      // folding in, a leg may pass close to its own hip: it swings there at a leg's speed
      const rd = (b.reach ||= [])[i] ||= T.d.clone(); if (tuck > 0 && !still) { const an = rd.angleTo(T.d), mx = 4.5 * dt; if (an > mx) { T.c.crossVectors(rd, T.d); if (T.c.lengthSq() < 1e-6) T.c.set(0, 0, 1).cross(rd); T.d.copy(rd).applyAxisAngle(T.c.normalize(), mx); T.f.copy(T.h).addScaledVector(T.d, D); const fl = firm ? low(T.f) + .02 : -9; if (T.f.y < fl) { T.f.y = fl; T.d.copy(T.f).sub(T.h); D = clamp(T.d.length(), mn, mx0); T.d.normalize(); T.f.copy(T.h).addScaledVector(T.d, D); } } } rd.copy(T.d);
      if (firm && tuck > 0 && L.l2 > L.l1) { const up = clamp((T.d.y - .05) / .3), Dm = mn + (Math.sqrt(L.l2 * L.l2 - L.l1 * L.l1) * 1.02 - mn) * up; if (D < Dm) { D = Dm; T.f.copy(T.h).addScaledVector(T.d, D); } } // foot above the hip: stay long enough that the knee is not pressed into the floor
      const ca = clamp((L.l1 * L.l1 + D * D - L.l2 * L.l2) / (2 * L.l1 * D), -1, 1), sa = Math.sqrt(1 - ca * ca); T.n.set(L.out * (.55 + .35 * clamp(p.fold) + .5 * tuck), 1, 0); if (tuck > 0) { T.c.copy(T.n).transformDirection(B[0]); T.n.lerp(T.c, Math.min(1, tuck * 1.5)); } T.n.addScaledVector(T.d, -T.n.dot(T.d)).normalize();
      T.k.copy(T.h).addScaledVector(T.d, ca * L.l1).addScaledVector(T.n, sa * L.l1); const sunk = firm ? clamp((low(T.k) + .07 - T.k.y) / .07) : 0; if (sunk > 0) { T.c.set(L.out * .25, 1, 0); T.c.addScaledVector(T.d, -T.c.dot(T.d)).normalize(); T.n.lerp(T.c, sunk).normalize(); }
      // a knee swings round, it never snaps to the other side
      const kn = (b.knee ||= [])[i] ||= T.n.clone(); if (tuck > 0 && !still) { kn.addScaledVector(T.d, -kn.dot(T.d)); if (kn.lengthSq() > 1e-4) { kn.normalize(); T.c.crossVectors(kn, T.n); const an = Math.atan2(T.c.dot(T.d), kn.dot(T.n)), go = Math.min(Math.abs(an), 5 * dt) * Math.sign(an); T.c.crossVectors(T.d, kn); T.n.copy(kn).multiplyScalar(Math.cos(go)).addScaledVector(T.c, Math.sin(go)).normalize(); } }
      if (firm && tuck > 0) { T.a.set(0, 1, 0).addScaledVector(T.d, -T.d.y); const uy = T.a.length(); if (uy > .05 && sa > .02) { T.a.divideScalar(uy); T.k.copy(T.h).addScaledVector(T.d, ca * L.l1).addScaledVector(T.n, sa * L.l1); const need = clamp((low(T.k) + .02 - T.h.y - T.d.y * ca * L.l1) / (sa * L.l1 * uy), -1, 1), has = T.n.dot(T.a); if (has < need) { T.c.crossVectors(T.d, T.a); const sd = T.n.dot(T.c) < 0 ? -1 : 1; T.n.copy(T.a).multiplyScalar(need).addScaledVector(T.c, sd * Math.sqrt(1 - need * need)); } } } // it slides along the floor, not through it
      kn.copy(T.n);
      T.k.copy(T.h).addScaledVector(T.d, ca * L.l1).addScaledVector(T.n, sa * L.l1); T.a.crossVectors(T.d, T.n).normalize();
      T.c.copy(T.k).sub(T.h).normalize(); hinge(L, L.d1, T.c, T.a); T.c.copy(L.h).applyQuaternion(T.q); T.m.setPosition(T.h.x - T.c.x, T.h.y - T.c.y, T.h.z - T.c.z); B[bf].copy(T.m);
      T.c.copy(T.f).sub(T.k).normalize(); hinge(L, L.d2, T.c, T.a); T.c.copy(L.k).applyQuaternion(T.q); T.m.setPosition(T.k.x - T.c.x, T.k.y - T.c.y, T.k.z - T.c.z); B[bf + 1].copy(T.m);
    }
    for (let i = 0; i < B.length; i++) { T.m.multiplyMatrices(T.w, B[i]); this.pal.setBone(b.row, i, T.m); }
    this.pal.setState(b.row, 0, p.glow * (1 + b.hit * .9) * (asleep ? 1 + breathe * .4 : 1), p.life, b.select, 0);
    this.pal.setState(b.row, 1, p.gx, p.gy, clamp(p.lidU + bl, 0, 1.05), p.pupil * (1 + b.strike * .25)); this.pal.setState(b.row, 2, p.lidL, 0, 0, 0); this.pal.setState(b.row, 3, b.soakTop, b.soak, b.wet, 0);
    if (dug && dug.hole > .01) { const l = O.legs || [0, 0, 0]; this.pal.setState(b.row, 4, dug.x, dug.z, dug.rx * dug.hole, dug.rz * dug.hole); this.pal.setState(b.row, 5, dug.yaw, this.high(dug.x, dug.z) + .014 + dug.lip * .6, dug.deep, dug.lean); this.pal.setState(b.row, 6, O.through, l[0], l[1], l[2]); } else this.pal.setState(b.row, 4, 0, 0, 0, 0);
  }
}
/** turns a part of a leg from its rest direction to `to`, with the joint's own axis kept: no spin round the bone. Leaves T.m and T.q */
const HX = v(), HM = new THREE.Matrix4(); function hinge(L, from, to, axis) { const a0 = L.axis ||= new THREE.Vector3().crossVectors(L.d2, L.d1).normalize(); HM.makeBasis(from, a0, HX.crossVectors(from, a0)).transpose(); T.m.makeBasis(to, axis, HX.crossVectors(to, axis)).multiply(HM); T.q.setFromRotationMatrix(T.m); }
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
