// The queen: breathing, watching whoever moved last, her brood sacs flare at real events.
import * as THREE from '../vendor/three.module.min.js';
import { loadSculpt, loadSkin, Palette, chitinMaterial, depthMaterial, instanced } from './creature.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt)), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const PARENT = [-1, 0, 1, 2, 3, 4, 5, 6, 6, 2, 9, 2, 11, 2, 13, 2, 15];

export class Queen {
  static async load(renderer) { const [g, k] = await Promise.all([loadSculpt('assets/queen.bin'), loadSkin(renderer, 'assets/queen-skin.webp')]); return new Queen(g, k); }
  constructor(geo, skin) {
    const M = geo.userData; this.meta = M; this.piv = M.bones.map(b => V(...b)); this.pal = new Palette(M.bones, 1); this.group = new THREE.Group(); this.pos = V(); this.yaw = 0; this.scale = 1;
    this.mat = chitinMaterial({ palette: this.pal, skin, scale: 1.9, fleshScale: .42, bump: .80, coat: 1, coatRough: .12, look: { chitin: '#241820', chitin2: '#6e4f42', flesh: '#6a1f8c', bone: '#dcc295', glow: '#79f52c', glowAmt: 1.7, sss: .9, rim: 1.0 } });
    this.mesh = instanced(geo, this.mat, depthMaterial(this.pal), 1); this.mesh.setRows([0]); this.group.add(this.mesh);
    this.q = { x: 0, y: 0 }; this.gaze = null; this.excite = 0; this.lay = 0; this.mood = 'done'; this.rest = 1; this.strike = 0; this.side = 1; this.B = M.bones.map(() => new THREE.Matrix4()); this.bow = 0;
    this.headPos = V(); this.eyes = this.makeEyes(M.eyes); this.group.add(this.eyes);
  }
  makeEyes(list) { // six almond eyes that ride on the head bone
    const g = new THREE.BufferGeometry(), S = new THREE.SphereGeometry(1, 20, 14), n = S.attributes.position.count, p = [], l = [], idx = []; const m = new THREE.Matrix4(), a = V();
    list.forEach((e, k) => { m.compose(V(...e.p).addScaledVector(V(...e.n), -e.r * .30), new THREE.Quaternion().setFromEuler(new THREE.Euler(.75, .1 * e.s, .22 * e.s)), V(e.r * .92, e.r * .92, e.r * 1.6)); for (let i = 0; i < n; i++) { a.fromBufferAttribute(S.attributes.position, i); l.push(a.x, a.y, a.z); a.applyMatrix4(m); p.push(a.x, a.y, a.z); } for (const i of S.index.array) idx.push(i + k * n); });
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('l', new THREE.Float32BufferAttribute(l, 3)); g.setIndex(idx); g.computeVertexNormals();
    const mt = new THREE.ShaderMaterial({ uniforms: { uB: { value: 1 }, uLid: { value: 0 } }, vertexShader: 'attribute vec3 l; varying vec3 vN, vP, vL; void main(){ vL = l; vN = normalMatrix * normal; vec4 mv = modelViewMatrix * vec4(position, 1.); vP = mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vN, vP, vL; uniform float uB, uLid; void main(){ vec3 n = normalize(vN), v = normalize(-vP); float f = max(dot(n, v), 0.); vec3 c = mix(vec3(.16, .42, .01), vec3(.62, 1., .10), pow(f, 1.6)) * mix(.9, 2.6, pow(f, 3.)); c += vec3(.9, 1., .6) * pow(f, 9.) * 1.1; c *= mix(.04, 1., smoothstep(.10, .24, abs(vL.x + vL.z * .0))); float s = pow(max(dot(n, normalize(vec3(-.4, .55, .7))), 0.), 60.); c = c * uB + vec3(s); c *= smoothstep(-.02, .02, vL.y * .5 + .75 - uLid * 1.6); gl_FragColor = vec4(c, 1.); }' });
    const mesh = new THREE.Mesh(g, mt); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; return mesh;
  }
  lookAt(p) { this.gaze = p ? p.clone() : null; }
  update(time, dt, still) {
    const t = still ? 2 : time, q = this.q, B = this.B, P = this.piv; this.excite = Math.max(0, this.excite - dt * .8); this.lay = Math.max(0, this.lay - dt * .45); this.rest = damp(this.rest, this.mood === 'done' ? 1 : this.mood === 'quiet' ? .45 : 0, 1.5, dt); this.strike = still ? 0 : Math.max(0, this.strike - dt * 1.15); const st = Math.sin(this.strike * Math.PI) * (this.strike > 0 ? 1 : 0), wk = this.mood === 'working' && !still ? 1 : 0;
    let ty = still ? 0 : Math.sin(t * .23) * .18, tp = .06; if (this.gaze) { const d = this.gaze.clone().sub(this.pos), c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = d.x * c - d.z * s, z = d.x * s + d.z * c; ty = clamp(Math.atan2(x, z), -1.0, 1.0); tp = clamp(Math.atan2(6.7 * this.scale - d.y, Math.hypot(x, z)) - .42, -.2, .38); }
    q.x = damp(q.x, tp, 1.6, dt); q.y = damp(q.y, ty, 1.6, dt); const br = still ? 0 : Math.sin(t * .95), br2 = still ? 0 : Math.sin(t * .95 - .7), ly = Math.sin(this.lay * Math.PI);
    const W = new THREE.Matrix4().compose(this.pos, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.yaw), V(this.scale, this.scale, this.scale)); const E = new THREE.Euler(), M = new THREE.Matrix4(), T = new THREE.Matrix4();
    const R = (i, x, y, z, dy = 0) => { E.set(x, y, z, 'YXZ'); M.makeRotationFromEuler(E); M.setPosition(P[i].x, P[i].y + dy, P[i].z); T.makeTranslation(-P[i].x, -P[i].y, -P[i].z); M.multiply(T); B[i].multiplyMatrices(i ? B[PARENT[i]] : W, M); };
    R(0, 0, 0, 0); R(1, -.012 * br, q.y * .06, .010 * Math.sin(t * .41) * (still ? 0 : 1)); R(2, .020 * br - ly * .05, q.y * .08, 0, .035 * br);
    R(3, -.02 * br2 + q.x * .10, q.y * .14, 0); R(4, .018 * br2 + q.x * .14, q.y * .16, 0); R(5, q.x * .20, q.y * .18, 0); R(6, q.x * .55 + .02 * br2 + this.rest * .34 + st * .10, q.y * .28, (still ? 0 : Math.sin(t * .33) * .03) - q.y * .06); R(7, .03 + .05 * this.excite, 0, 0); R(8, -.018 * br2 - .05 * this.excite, 0, 0);
    for (const s of [1, -1]) { const o = s > 0 ? 0 : 2, w = still ? 0 : Math.sin(t * .6 + s); const hit = st * (s === this.side ? 1 : .18), tap = wk * Math.sin(t * 2.3 + s * 1.3) * .05; R(9 + o, .018 * br - .05 * this.excite - hit * .16 + tap + this.rest * .12, 0, s * (.022 * br + .05 * this.excite)); R(10 + o, -.02 * w - .09 * this.excite + hit * .62 + tap * 1.4 + this.rest * .16, 0, s * (.018 * w - .03 * br)); R(13 + o, .03 * br2, 0, s * .012 * w); R(14 + o, .02 * w - .10 * this.excite, s * -.03 * w, 0); }
    for (let i = 0; i < B.length; i++) this.pal.setBone(0, i, B[i]); this.pal.setState(0, 0, .85 + .25 * br + this.excite * .9 + ly * .6, 1, 0, 0); this.pal.tex.needsUpdate = true;
    this.eyes.matrix.copy(B[6]); this.eyes.matrixWorldNeedsUpdate = true; this.eyes.material.uniforms.uB.value = .85 + .15 * br + this.excite * .8; { const k = still ? 9 : (t * .21) % 1 / .21; this.eyes.material.uniforms.uLid.value = k < .28 ? Math.sin(k / .28 * Math.PI) : 0; } this.headPos.set(0, 6.7, 1.2).applyMatrix4(B[6]); this.corePos = (this.corePos || V()).set(0, 4.62, 1.2).applyMatrix4(B[2]);
  }
}
