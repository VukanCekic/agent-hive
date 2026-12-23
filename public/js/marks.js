// Flat signs in the scene: rings on the floor and segmented bars above whoever is working. One draw call each.
import * as THREE from '../vendor/three.module.min.js';
const COLORS = 'vec3 col(float k){ return k < .5 ? vec3(.10, 1., .16) : k < 1.5 ? vec3(1., .48, .05) : vec3(.42, .34, .95); }';
class Flat {
  constructor(max, attrs, vs, fs, uniforms = {}, depthTest = true) { this.max = max; const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.setAttribute('position', p.attributes.position); g.setIndex(p.index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); g.instanceCount = 0;
    this.a = attrs.map(([n, c]) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(max * c), c); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); return b; }); this.u = uniforms;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest, uniforms, vertexShader: vs, fragmentShader: fs })); this.mesh.frustumCulled = false; }
  begin() { this.n = 0; }
  end() { this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const b of this.a) b.needsUpdate = true; }
}
export class Marks extends Flat { // kind 0 selected, 1 your turn
  constructor(max = 64) { super(max, [['iP', 4], ['iK', 2]], 'attribute vec4 iP; attribute vec2 iK; varying vec2 q, k; void main(){ q = position.xy; k = iK; gl_Position = projectionMatrix * viewMatrix * vec4(iP.x + q.x * iP.w, iP.y + .07, iP.z - q.y * iP.w, 1.); gl_Position.z -= .0012 * gl_Position.w; }', `varying vec2 q, k; ${COLORS} void main(){ float r = length(q), w = fwidth(r); float l = smoothstep(w * 2.2, w * .8, abs(r - .90)); float in1 = smoothstep(.45, .90, r) * step(r, .90) * (k.x > .5 ? .07 : .20); gl_FragColor = vec4(col(k.x) * (k.x > 1.5 ? .55 : 1.1), (l + in1) * k.y); }`); this.mesh.renderOrder = 3; }
  add(p, r, kind, a) { if (this.n >= this.max) return; this.a[0].setXYZW(this.n, p.x, p.y, p.z, r); this.a[1].setXY(this.n, kind, a); this.n++; }
}
export class Bars extends Flat {
  constructor(max = 160) { const u = { uPx: { value: 900 }, uUnit: { value: 1 } }; super(max, [['iP', 4], ['iF', 1]], `attribute vec4 iP; attribute float iF; uniform float uPx, uUnit; varying vec2 q; varying float f, n; void main(){ q = position.xy * .5 + .5; f = iF; n = iP.w > 1.2 ? 9. : 6.; vec4 v = viewMatrix * vec4(iP.xyz, 1.); float s = -v.z / uPx * uUnit; v.xy += position.xy * vec2(n * 2.35, 2.6) * s; gl_Position = projectionMatrix * v; }`,
    'varying vec2 q; varying float f, n; void main(){ float x = q.x * n, c = fract(x), i = floor(x); float seg = step(.14, c) * step(c, .86) * step(.24, q.y) * step(q.y, .76); float on = step(i + .5, f * n + .001); vec3 g = f > .45 ? vec3(.12, 1., .14) : f > .16 ? vec3(1., .62, .05) : vec3(1., .16, .08); gl_FragColor = vec4(mix(vec3(.004), mix(vec3(.03, .035, .03), g * (.75 + .5 * q.y), on), seg), .92); }', u, false); this.mesh.renderOrder = 6; }
  add(p, h, fill, size) { if (this.n >= this.max) return; this.a[0].setXYZW(this.n, p.x, p.y + h, p.z, size); this.a[1].setX(this.n, fill); this.n++; }
}
/** Zs that drift up from a sleeper, one after the other, growing and fading */
export class Zeds extends Flat {
  constructor(max = 120) { const u = { uPx: { value: 900 }, uUnit: { value: 1 } }; super(max, [['iP', 4], ['iZ', 2]], 'attribute vec4 iP; attribute vec2 iZ; uniform float uPx, uUnit; varying vec2 q; varying float a; void main(){ a = iZ.x; vec4 v = viewMatrix * vec4(iP.xyz, 1.); float s = max(iP.w, -v.z / uPx * uUnit * 7. * iZ.y), c = cos(.16 + iZ.y * .1), n = sin(.16 + iZ.y * .1); q = position.xy * 1.25; vec2 p = position.xy * 1.25; v.xy += vec2(p.x * c - p.y * n, p.x * n + p.y * c) * s; gl_Position = projectionMatrix * v; }',
    'varying vec2 q; varying float a; float bar(vec2 p, vec2 b, vec2 c){ vec2 d = c - b; return length(p - b - d * clamp(dot(p - b, d) / dot(d, d), 0., 1.)); } void main(){ float d = min(min(bar(q, vec2(-.62, .72), vec2(.62, .72)), bar(q, vec2(.62, .72), vec2(-.62, -.72))), bar(q, vec2(-.62, -.72), vec2(.62, -.72))), w = fwidth(d); float k = 1. - smoothstep(.15 - w, .15 + w, d), o = 1. - smoothstep(.30 - w, .32 + w, d); gl_FragColor = vec4(mix(vec3(.010, .006, .030), vec3(.80, .70, 1.) * 1.15, k), o * a); }', u, true); this.mesh.renderOrder = 5; }
  /** p: the head, S: body size, t: time, seed: so that no two breathe alike */
  sleep(p, S, t, seed) { for (let i = 0; i < 3 && this.n < this.max; i++) { const u = (t * .22 + seed * .37 + i / 3) % 1, a = Math.min(1, u * 6) * Math.min(1, (1 - u) * 2.6); this.a[0].setXYZW(this.n, p.x + (.10 + .34 * u + .07 * Math.sin(u * 9 + seed)) * S, p.y + (.16 + .95 * u) * S, p.z, (.055 + .085 * u) * S); this.a[1].setXY(this.n, a, .5 + u); this.n++; } }
}
