// Renderer, light environment, coloured fog and the post chain.
import * as THREE from '../vendor/three.module.min.js';
import { FullScreenQuad } from '../vendor/jsm/postprocessing/Pass.js';

/* Fog is part of the look: black depth that turns violet towards the glow behind the queen,
   with a low layer of mist on the floor. Shared by every material. */
export const FOG_GLSL = /* glsl */`
  vec3 hiveFogColor(vec3 w) { vec3 d = (w - vec3(0.0, 7.0, -14.5)) * vec3(1.0, 0.9, 0.8); return vec3(0.0040, 0.0036, 0.0085) + vec3(0.036, 0.020, 0.085) * exp(-dot(d, d) * 0.026); }
  vec3 hiveFog(vec3 color, vec3 viewPos) {
    vec3 w = cameraPosition + viewPos * mat3(viewMatrix);
    float back = max(-w.z - 8.3, 0.0), side = max(abs(w.x) - 7.5, 0.0);
    float f = 1.0 - exp(-pow(back * 0.27 + side * 0.070, 1.7));
    float mist = exp(-max(w.y, 0.0) * 0.55) * smoothstep(-5.0, -15.0, w.z) * 0.35; f = clamp(f + mist * (1.0 - f), 0.0, 1.0);
    return mix(color, hiveFogColor(w), f);
  }`;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogView;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogView = mvPosition.xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogView;\n${FOG_GLSL}\n#endif`;
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = hiveFog(gl_FragColor.rgb, vFogView);\n#endif';

export function createRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  r.outputColorSpace = THREE.LinearSRGBColorSpace; // the final pass grades and encodes
  r.toneMapping = THREE.NoToneMapping;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.shadowMap.autoUpdate = false;
  r.setClearColor(0x000000, 1);
  return r;
}

/* Reflections: a dark room with a cold overhead strip, a violet wall behind and two thin edge lights.
   This is what makes wet chitin read as wet. */
export function createEnvironment(renderer) {
  const s = new THREE.Scene();
  const panel = (w, h, pos, color, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 d; void main(){ vec3 n = normalize(d); float up = n.y*.5+.5;
      vec3 c = mix(vec3(.012,.009,.020), vec3(.042,.044,.070), smoothstep(.4,1.,up)); c += vec3(.20,.10,.52) * pow(max(dot(n, normalize(vec3(0.,.28,-1.))),0.), 7.); gl_FragColor = vec4(c,1.); }`,
  }));
  s.add(dome);
  panel(11, 2.2, [-7, 17, 6], '#eaf0ff', 6.4);
  panel(4, 9, [17, 9, 8], '#9fb8ff', 2.0);
  panel(1.0, 15, [-19, 6, -3], '#7a4dff', 9);
  panel(1.0, 15, [19, 7, -6], '#3f8cff', 7);
  panel(14, 1.0, [0, 3.0, 20], '#ffcf9a', 1.3);
  const g = new THREE.PMREMGenerator(renderer); const rt = g.fromScene(s, 0.012, 0.1, 100); g.dispose();
  s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt.texture;
}

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mat = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, fog: false, ...extra });

export class Post {
  constructor(renderer, { samples = 4, levels = 6, reduced = false } = {}) {
    this.r = renderer; this.levels = levels; this.samples = samples; this.reduced = reduced; this.mips = [];
    this.quad = new FullScreenQuad();
    this.down = mat(/* glsl */`
      varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 S(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; if (first > .5) { c = min(c, vec3(24.)); float b = max(c.r, max(c.g, c.b)); float k = smoothstep(.95, 3.2, b); c *= k / (1. + b * .10); } return c; }
      void main(){ vec3 e = S(vec2(0.)); vec3 a = S(vec2(-2.,-2.)) + S(vec2(2.,-2.)) + S(vec2(-2.,2.)) + S(vec2(2.,2.)); vec3 b = S(vec2(0.,-2.)) + S(vec2(-2.,0.)) + S(vec2(2.,0.)) + S(vec2(0.,2.)); vec3 c = S(vec2(-1.,-1.)) + S(vec2(1.,-1.)) + S(vec2(-1.,1.)) + S(vec2(1.,1.));
        gl_FragColor = vec4(e * .125 + a * .03125 + b * .0625 + c * .125, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = mat(/* glsl */`
      varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec4 d = px.xyxy * vec4(1.,1.,-1.,0.); vec3 s = texture2D(t, vUv).rgb * 4.; s += (texture2D(t, vUv - d.xy).rgb + texture2D(t, vUv - d.zy).rgb + texture2D(t, vUv + d.zy).rgb + texture2D(t, vUv + d.xy).rgb);
        s += 2. * (texture2D(t, vUv + d.zw).rgb + texture2D(t, vUv + d.xw).rgb + texture2D(t, vUv - d.wy).rgb + texture2D(t, vUv + d.wy).rgb); gl_FragColor = vec4(s / 16. * k, 1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    this.final = mat(/* glsl */`
      varying vec2 vUv; uniform sampler2D tScene, tBloom; uniform float uBloom, uExposure, uTime, uGrain, uAspect, uFade, uDim;
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 tone(vec3 c){ // filmic on the peak, so a strong colour stays itself and only the hottest cores go pale
        c = max(c, 0.); float p = max(c.r, max(c.g, c.b)) + 1e-5; float m = p * (2.35 * p + .05) / (p * (2.30 * p + .62) + .10);
        vec3 k = c / p; float hot = smoothstep(2.2, 16., p); k = mix(k, vec3(1.), hot * .72); vec3 per = c * (2.35 * c + .05) / (c * (2.30 * c + .62) + .10); return mix(k * m, per, .30); }
      void main(){
        vec2 q = vUv - .5; float r2 = dot(q, q);
        vec2 ca = q * r2 * .0045; vec3 c;
        c.g = texture2D(tScene, vUv).g; c.r = texture2D(tScene, vUv + ca).r; c.b = texture2D(tScene, vUv - ca).b;
        vec3 b = texture2D(tBloom, vUv).rgb; c = c + b * uBloom;
        vec2 v = q * vec2(mix(1., uAspect, .35), 1.); float vig = 1. - smoothstep(.16, .98, dot(v, v) * 2.4) * .72; c *= vig * uExposure * uFade;
        c = tone(c);
        float l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, 1.06); c = mix(c, c * c * (3. - 2. * c), .22);
        c = pow(max(c, 0.), vec3(1. / 2.2)); c = max(c, vec3(.014, .013, .020));
        float n = h(gl_FragCoord.xy + fract(uTime) * 511.) + h(gl_FragCoord.yx * 1.3 + fract(uTime * 1.7) * 277.) - 1.; c += n * uGrain * (1.15 - l); c *= uDim;
        gl_FragColor = vec4(c, 1.); }`,
      { tScene: { value: null }, tBloom: { value: null }, uBloom: { value: .62 }, uExposure: { value: 1.0 }, uTime: { value: 0 }, uGrain: { value: .010 }, uAspect: { value: 1 }, uFade: { value: 1 }, uDim: { value: 1 } });
  }
  setSize(w, h) { // drawing buffer pixels
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.rt?.dispose(); this.mips.forEach(m => m.dispose()); this.mips = [];
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthBuffer: true, stencilBuffer: true, resolveDepthBuffer: false, resolveStencilBuffer: false }); // the stencil leaves the floor out where something digs
    let a = w, b = h; for (let i = 0; i < this.levels; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); }
    this.final.uniforms.uAspect.value = w / h;
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.quad.render(this.r); }
  render(scene, camera, time) {
    const r = this.r; r.autoClear = true; r.setRenderTarget(this.rt); r.render(scene, camera); r.autoClear = false;
    let src = this.rt; const d = this.down.uniforms, u = this.up.uniforms;
    for (let i = 0; i < this.levels; i++) { d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.first.value = i === 0 ? 1 : 0; this.pass(this.down, this.mips[i]); src = this.mips[i]; }
    for (let i = this.levels - 1; i > 0; i--) { u.t.value = this.mips[i].texture; u.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); u.k.value = [0, .75, .85, .95, 1.05, 1.0, 1.0][i]; this.pass(this.up, this.mips[i - 1]); }
    const f = this.final.uniforms; f.tScene.value = this.rt.texture; f.tBloom.value = this.mips[0].texture; f.uTime.value = this.reduced ? 0 : (Math.floor(time * 24) / 24) % 97; this.pass(this.final, null); r.autoClear = true;
  }
}
