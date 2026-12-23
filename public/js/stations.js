// Six living buildings, one per kind of work. They light up when real work happens in them.
import * as THREE from '../vendor/three.module.min.js';
import { loadSculpt, loadSkin, chitinMaterial, shared } from './creature.js';
import { ROLE_COLOR } from './bugs.js';
import { FOG_GLSL } from './core.js';
export const TRACKS = ['scout', 'builder', 'tester', 'reviewer', 'planner', 'worker'];
export const TRACK_NAMES = { scout: 'Scout', builder: 'Build', tester: 'Test', reviewer: 'Review', planner: 'Plan', worker: 'General' };
const DRAW = 'totalEmissiveRadiance += cGlow * uFlash * hvGlow * .9;';

function pool([x, y, z, r]) { // acid: slow swirls, bubbles that swell and pop
  const g = new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), m = new THREE.ShaderMaterial({ fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: shared.uTime, uEnergy: { value: 0 }, uHit: { value: 0 }, tFlesh: shared.tFlesh },
    vertexShader: 'varying vec2 q; varying vec3 vFogView; void main(){ q = position.xz; vec4 mv = modelViewMatrix * vec4(position, 1.); vFogView = mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `varying vec2 q; varying vec3 vFogView; uniform float uTime, uEnergy, uHit; uniform sampler2D tFlesh; ${FOG_GLSL} float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ float t = uTime * .05; vec3 a = texture2D(tFlesh, q * .32 + vec2(t, -t * .6)).rgb, b = texture2D(tFlesh, q.yx * .55 - vec2(t * .7, t)).rgb; float w = a.b * .6 + b.b * .4, r = length(q) / ${r.toFixed(2)}; float k = .42 + .58 * uEnergy + uHit * .5;
        vec3 c = mix(vec3(.02, .10, .004), vec3(.20, .92, .03), smoothstep(.15, .75, w)) * k; c += vec3(.55, 1., .20) * pow(smoothstep(.55, .85, w), 2.) * .55 * k; float bub = 0.; for (int i = 0; i < 2; i++) { vec2 s = q * (4.2 + float(i) * 2.3) + float(i) * 7.3, id = floor(s), f = fract(s) - .5; float ph = fract(uTime * (.22 + .25 * h(id)) + h(id + 3.)), R = .36 * smoothstep(0., .8, ph) * step(h(id + 9.), .30 + .35 * uEnergy); float d = length(f - (vec2(h(id + 1.), h(id + 2.)) - .5) * .3); bub += (smoothstep(R, R - .06, d) * .22 + smoothstep(.06, .0, abs(d - R)) * .75 * step(.02, R)) * (1. - smoothstep(.86, 1., ph)); }
        c += vec3(.50, 1., .22) * bub * (.35 + .65 * k); c *= smoothstep(1.02, .82, r) * .85 + .15; gl_FragColor = vec4(hiveFog(c * 1.15, vFogView), 1.); }` });
  const p = new THREE.Mesh(g, m); p.position.set(x, y, z); return p;
}
export class Stations {
  static async load(renderer) { const [g, k] = await Promise.all([Promise.all(TRACKS.map(t => loadSculpt(`assets/st-${t}.bin`))), Promise.all(TRACKS.map(t => loadSkin(renderer, `assets/st-${t}-skin.webp`)))]); return new Stations(g, k); }
  constructor(geos, skins) {
    this.group = new THREE.Group(); this.list = TRACKS.map((t, k) => { const geo = geos[k], U = { uEnergy: { value: 0 }, uFlash: { value: 0 } };
      const mat = chitinMaterial({ key: 'station', skin: skins[k], uniforms: U, scale: 1.7, fleshScale: .55, bump: 1.05, coat: .8, coatRough: .22, fragmentHead: 'uniform float uEnergy, uFlash;', glowMask: 'gK = .22 + .78 * uEnergy;', fragmentGlow: DRAW, look: { chitin: '#241820', chitin2: '#6b4b40', flesh: '#57206f', bone: '#d8bf92', glow: ROLE_COLOR[t], glowAmt: 1.9, sss: .5, rim: .75 } });
      const g = new THREE.Group(), mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); this.group.add(g); const s = { track: t, group: g, U, energy: 0, target: .3, flash: 0, top: geo.userData.top }; if (geo.userData.pool) { s.pool = pool(geo.userData.pool); g.add(s.pool); } return s; });
    this.by = Object.fromEntries(this.list.map(s => [s.track, s]));
  }
  hit(track) { const s = this.by[track]; if (s) s.flash = 1; }
  update(t, dt) { for (const s of this.list) { s.energy += (s.target - s.energy) * Math.min(1, dt * 1.6); s.flash = Math.max(0, s.flash - dt * 1.6); s.U.uEnergy.value = s.energy; s.U.uFlash.value = s.flash; if (s.pool) { s.pool.material.uniforms.uEnergy.value = s.energy; s.pool.material.uniforms.uHit.value = s.flash; } } }
}
