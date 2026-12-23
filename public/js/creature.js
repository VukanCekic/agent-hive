// Loads the sculpted meshes and draws them: one wet-chitin material with baked occlusion, thickness and
// cavity, driven by a bone palette texture so a whole trade of bugs is a single draw call.
import * as THREE from '../vendor/three.module.min.js';

export async function loadSculpt(url) {
  const res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const b = await res.arrayBuffer(), hl = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl)));
  let o = 4 + hl; const n = h.n, pad = v => (v + 3) & ~3, take = (T, c) => { const a = new T(b, o, c); o += pad(a.byteLength); return a; };
  const q = take(Uint16Array, n * 4), p = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) p[i * 3 + j] = h.lo[j] + q[i * 4 + j] / 65535 * (h.hi[j] - h.lo[j]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(take(Int8Array, n * 4), 4, true));
  g.setAttribute('aAux', new THREE.BufferAttribute(take(Uint8Array, n * 4), 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(take(Uint8Array, n * 4), 4, true));
  if (h.skin) { g.setAttribute('aBone', new THREE.BufferAttribute(take(Uint8Array, n * 4), 4, false)); g.setAttribute('aWeight', new THREE.BufferAttribute(take(Uint8Array, n * 4), 4, true)); }
  if (h.uv) g.setAttribute('aUv', new THREE.BufferAttribute(take(Uint16Array, n * 2), 2, true));
  g.setIndex(new THREE.BufferAttribute(take(h.wide ? Uint32Array : Uint16Array, h.t * 3), 1)); g.userData = h; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  return g;
}

/** A model's fine surface: one grey picture with four fields (normal x, normal y, occlusion, tone), packed on the graphics
 *  card into a single small texture with mip levels. Grey keeps every field sharp, which colour compression would not. */
let packer = null;
export async function loadSkin(renderer, url, max = 4096, tile = false) {
  const img = new Image(); img.src = url; await img.decode(); const n = Math.min(img.width / 2, max), src = new THREE.Texture(img); src.minFilter = src.magFilter = THREE.LinearFilter; src.generateMipmaps = false; src.colorSpace = THREE.NoColorSpace; src.flipY = false; src.needsUpdate = true;
  packer ||= (() => { const m = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 q; uniform sampler2D t; void main(){ vec2 h = q * .5, e = .5 / vec2(textureSize(t, 0)); vec2 a = clamp(h, e, .5 - e); gl_FragColor = vec4(texture2D(t, a).r, texture2D(t, a + vec2(.5, 0.)).r, texture2D(t, a + vec2(0., .5)).r, texture2D(t, a + vec2(.5)).r); }' }), s = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q); return { m, s, c: new THREE.Camera() }; })();
  const rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: tile ? 8 : 4, ...(tile ? { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping } : {}) }); packer.m.uniforms.t.value = src; const old = renderer.getRenderTarget(), tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); renderer.render(packer.s, packer.c); renderer.setRenderTarget(old); renderer.toneMapping = tm; src.dispose(); return rt.texture;
}

/** Bone matrices and per-creature state for many creatures, in one float texture. */
export class Palette {
  constructor(bones, rows) {
    this.nb = bones.length; this.rows = rows; this.w = this.nb * 3 + 7; this.data = new Float32Array(this.w * rows * 4);
    this.tex = new THREE.DataTexture(this.data, this.w, rows, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
  }
  setBone(row, bone, m) { const e = m.elements, d = this.data, o = (row * this.w + bone * 3) * 4; d[o] = e[0]; d[o + 1] = e[4]; d[o + 2] = e[8]; d[o + 3] = e[12]; d[o + 4] = e[1]; d[o + 5] = e[5]; d[o + 6] = e[9]; d[o + 7] = e[13]; d[o + 8] = e[2]; d[o + 9] = e[6]; d[o + 10] = e[10]; d[o + 11] = e[14]; }
  /** slot 0: glow, life(0 dead..1), select, flash | slot 1: gaze yaw, pitch, lid, pupil | slot 2: lower lid, then unused | slot 3: soak height (world), soak, wet, spare
   *  slots 4 to 6: the hole it digs. middle x, z, reach across, along | turn, height of the ground, depth, lean | on its way through, and which pairs of legs are drawn in */
  setState(row, slot, a, b, c, e) { const o = (row * this.w + this.nb * 3 + slot) * 4, d = this.data; d[o] = a; d[o + 1] = b; d[o + 2] = c; d[o + 3] = e; }
}

export const PALETTE_GLSL = nb => /* glsl */`
  uniform highp sampler2D uBones; attribute float iRow;
  mat4 boneAt(float b) { int x = int(b + .5) * 3, y = int(iRow + .5); vec4 r0 = texelFetch(uBones, ivec2(x, y), 0), r1 = texelFetch(uBones, ivec2(x + 1, y), 0), r2 = texelFetch(uBones, ivec2(x + 2, y), 0);
    return mat4(r0.x, r1.x, r2.x, 0., r0.y, r1.y, r2.y, 0., r0.z, r1.z, r2.z, 0., r0.w, r1.w, r2.w, 1.); }
  vec4 stateAt(int s) { return texelFetch(uBones, ivec2(${nb * 3} + s, int(iRow + .5)), 0); }
  vec3 squeeze(vec3 p, float bone) { vec4 h0 = stateAt(4); if (h0.z < .001) return p; vec4 h1 = stateAt(5), h2 = stateAt(6); float on = 1.; if (bone > 7.5 && bone < 19.5) { float r = mod(floor((bone - 8.) * .5 + .01), 3.); on = r < .5 ? h2.y : r < 1.5 ? h2.z : h2.w; }
    float d = h1.y - p.y, k = smoothstep(-.02 - .05 * h2.x, .04 - .03 * h2.x, d) * on; if (k <= 0.) return p; float s = clamp(d / max(.05, h1.z), 0., 1.), c = cos(h1.x), n = sin(h1.x); vec2 m = h0.xy + vec2(n, c) * h1.w * s, q = p.xz - m, l = vec2(q.x * c - q.y * n, q.x * n + q.y * c), e = l / (h0.zw * .88 * (1. - .30 * s * s)); float r = length(e); if (r < .72) return p; float f = mix(1., (.72 + .28 * tanh((r - .72) / .28)) / r, k); l *= f; p.xz = m + vec2(l.x * c + l.y * n, -l.x * n + l.y * c); return p; }`;
const SKIN = /* glsl */`mat4 SK = boneAt(aBone.x) * aWeight.x; if (aWeight.y > 0.) SK += boneAt(aBone.y) * aWeight.y; if (aWeight.z > 0.) SK += boneAt(aBone.z) * aWeight.z; if (aWeight.w > 0.) SK += boneAt(aBone.w) * aWeight.w;`;

export const shared = { uTime: { value: 0 }, tChitin: { value: null }, tFlesh: { value: null }, uPulse: { value: 0 }, uHeart: { value: 0 }, uEyeK: { value: 1 }, tHigh: { value: null } };

/** the floor's own skin creeping up a body, and the slime on a newborn */
const SOAK = /* glsl */`if (vEx.y > 0.) { float h = vWy + (hF - .5) * .30 + (hC - .5) * .08; skK = vEx.y * (1. - smoothstep(vEx.x - .03, vEx.x + .05, h)); skE = vEx.y * exp(-pow((h - vEx.x) * 13., 2.)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.013, .008, .026), vec3(.15, .06, .21), smoothstep(.52, .84, hF)), skK); }
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .55 + vec3(.012, .034, .003) * (.5 + hF), vEx.z);`;

/** Wet organic surface. opts: palette (skinned + instanced) or none, scale = detail tiling, look overrides */
export function chitinMaterial(opts = {}) {
  const P = opts.palette, k = opts.look || {};
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .5, metalness: 0, clearcoat: opts.coat ?? 1, clearcoatRoughness: opts.coatRough ?? .16, envMapIntensity: opts.env ?? 1, side: opts.side ?? THREE.FrontSide });
  const U = {
    ...shared, ...(opts.uniforms || {}), uScale: { value: opts.scale || 3 }, uBump: { value: opts.bump ?? .9 }, uFleshScale: { value: opts.fleshScale || (opts.scale || 3) * .32 },
    cChitin: { value: new THREE.Color(k.chitin || '#1b1218') }, cChitin2: { value: new THREE.Color(k.chitin2 || '#5a4038') }, cFlesh: { value: new THREE.Color(k.flesh || '#58206e') }, cBone: { value: new THREE.Color(k.bone || '#cdb389') }, cGlow: { value: new THREE.Color(k.glow || '#7dff2e') }, cRim: { value: new THREE.Color(k.rimColor || '#6f7dff') }, cSel: { value: new THREE.Color('#5dff3a') },
    uGlow: { value: k.glowAmt ?? 5 }, uSss: { value: k.sss ?? 1 }, uRim: { value: k.rim ?? 1 }, uBack: { value: new THREE.Vector3(0, 5, -20) }, uBreath: { value: 0 }, uState: { value: new THREE.Vector4(1, 1, 0, 0) },
  };
  if (P) U.uBones = { value: P.tex }; const K = opts.skin; if (K) U.tSkin = { value: K };
  m.userData.u = U; m.customProgramCacheKey = () => 'chitin' + (P ? P.nb : 'static') + (opts.key || '') + (K ? 'skin' : '');
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aAux, aMat; varying vec4 vAux, vMat; varying vec3 vBind, vBx, vBy, vBz, vBindN; varying vec4 vSt; ${P ? 'varying vec4 vEx; varying float vWy; attribute vec4 aBone, aWeight;' + PALETTE_GLSL(P.nb) : `
      #ifdef USE_INSTANCING
        attribute vec4 iState;
      #else
        uniform vec4 uState;
      #endif
`}
 ${K ? 'attribute vec2 aUv; varying vec2 vSkin;' : ''} ${opts.vertexHead || ''}`)
      .replace('#include <beginnormal_vertex>', `${P ? SKIN + 'mat3 SR = mat3(SK); vec3 objectNormal = normalize(SR * normal.xyz); vSt = stateAt(0); vEx = stateAt(3);' : `
          #ifdef USE_INSTANCING
            mat3 SR = mat3(modelMatrix) * mat3(instanceMatrix); vSt = iState;
          #else
            mat3 SR = mat3(modelMatrix); vSt = uState;
          #endif
          vec3 objectNormal = normal.xyz; ${opts.vertexTurn || ''}`}
        ${K ? 'vSkin = aUv;' : ''} vBindN = normal.xyz; vAux = aAux; vMat = aMat; vBind = position; { mat3 V3 = mat3(viewMatrix); vBx = V3 * SR[0]; vBy = V3 * SR[1]; vBz = V3 * SR[2]; }`)
      .replace('#include <begin_vertex>', `vec3 transformed = ${P ? 'squeeze((SK * vec4(position, 1.)).xyz, aBone.x); vWy = transformed.y' : 'position'}; ${opts.vertexMove || ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 sp = reflectedLight.directSpecular; float l = max(sp.r, max(sp.g, sp.b)); reflectedLight.directSpecular = sp * (1.3 / max(1.3, l)); clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(.8)); } // a flat shell facing the lamp must not turn into a white mirror highlight
`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vAux, vMat; varying vec3 vBind, vBx, vBy, vBz, vBindN; varying vec4 vSt; ${P ? 'varying vec4 vEx; varying float vWy; float skK = 0., skE = 0.;' : ''}
      uniform sampler2D tChitin, tFlesh; uniform float uScale, uFleshScale, uBump, uTime, uGlow, uSss, uRim, uPulse, uHeart, uBreath; uniform vec3 cChitin, cChitin2, cFlesh, cBone, cGlow, cRim, cSel, uBack;
      vec3 hvH; ${K ? 'varying vec2 vSkin; uniform sampler2D tSkin; vec4 skT;' : ''} vec3 hvGrad; float hvFlesh, hvBone, hvGlow, hvChit, gK;
      ${opts.fragmentHead || ''}`)
      .replace('#include <color_fragment>', /* glsl */`
        vec4 M = vMat / max(dot(vMat, vec4(1.)), .2); ${K ? 'skT = texture2D(tSkin, vSkin); M *= M * (.35 + 1.3 * skT.aaaa * vec4(-.5, .4, 1., .5) + vec4(.65, 0., 0., .3)); M = max(M, 0.); M /= max(dot(M, vec4(1.)), .01);' : ''} hvChit = M.x; hvFlesh = M.y; hvBone = M.z; hvGlow = M.w; gK = 1.; ${opts.glowMask || ''}
        vec3 bw = pow(abs(normalize(vBindN)), vec3(5.)); bw /= bw.x + bw.y + bw.z; vec3 q = vBind * uScale, qf = vBind * uFleshScale;
        vec3 cx = texture2D(tChitin, q.zy).rgb, cy = texture2D(tChitin, q.xz).rgb, cz = texture2D(tChitin, q.xy).rgb; vec3 fx = texture2D(tFlesh, qf.zy).rgb, fy = texture2D(tFlesh, qf.xz).rgb, fz = texture2D(tFlesh, qf.xy).rgb;
        float hC = cx.b * bw.x + cy.b * bw.y + cz.b * bw.z, hF = fx.b * bw.x + fy.b * bw.y + fz.b * bw.z;
        vec3 gC = vec3(0., cx.g - .5, cx.r - .5) * bw.x + vec3(cy.r - .5, 0., cy.g - .5) * bw.y + vec3(cz.r - .5, cz.g - .5, 0.) * bw.z;
        vec3 gF = vec3(0., fx.g - .5, fx.r - .5) * bw.x + vec3(fy.r - .5, 0., fy.g - .5) * bw.y + vec3(fz.r - .5, fz.g - .5, 0.) * bw.z;
        float soft = clamp(hvFlesh + hvGlow, 0., 1.); hvGrad = (gC * (1. - soft * .8) * (.62 - hvBone * .30) + gF * (.35 + soft)) * uBump;
        float edge = smoothstep(.55, .80, vAux.z), cav = 1. - smoothstep(.22, .50, vAux.z);
        vec3 chit = mix(cChitin, cChitin2, clamp(smoothstep(.35, .85, vAux.w) * .55 + edge * .55 + (hC - .5) * .5, 0., 1.)); chit = mix(chit, cBone * .30, edge * edge * edge * .16 * (1. - soft));
        vec3 fle = cFlesh * mix(.45, 1.25, hF) * mix(.7, 1.1, vAux.w); vec3 bon = cBone * mix(.55, 1.05, smoothstep(.25, .8, hC * .6 + vAux.w * .5)) * mix(vec3(1.), vec3(.42, .27, .30), cav * .8 + (1. - vAux.x) * .4);
        vec3 alb = chit * hvChit + fle * hvFlesh + bon * hvBone + cGlow * .35 * hvGlow * clamp(gK, .10, 1.); alb = mix(alb, vec3(dot(alb, vec3(.4, .4, .2))) * vec3(.55, .53, .62), (1. - vSt.y) * .8);
        ${K ? 'alb *= mix(.30, 1.75, smoothstep(.08, .95, skT.a)) * mix(.55, 1., skT.b); hvGrad *= .42;' : ''} diffuseColor.rgb = alb; ${P ? SOAK : ''} ${opts.fragmentColor || ''}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(.36 * hvChit + .34 * hvFlesh + .48 * hvBone + .30 * hvGlow + (.5 - hC) * .30 ${K ? '+ (.5 - skT.a) * .35 + (1. - skT.b) * .25' : ''} + (1. - vSt.y) * .3, .08, 1.); ${P ? 'roughnessFactor = mix(roughnessFactor, .17, max(skK, vEx.z * .75));' : ''}`)
        .replace('#include <normal_fragment_maps>', (K ? `{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vSkin), s1 = dFdy(vSkin); vec3 a1 = cross(q1, normal), a0 = cross(normal, q0), T = a1 * s0.x + a0 * s1.x, B = a1 * s0.y + a0 * s1.y; float tl = dot(T, T), bl = dot(B, B); vec2 k = (skT.xy * 2. - 1.) * faceDirection; if (tl > 0. && bl > 0.) { T *= inversesqrt(tl); B *= inversesqrt(bl); normal = normalize(T * k.x + B * k.y + normal * sqrt(max(.04, 1. - dot(k, k)))); } }\n` : '') + 'normal = normalize(normal + (vBx * hvGrad.x + vBy * hvGrad.y + vBz * hvGrad.z) * faceDirection);')
      .replace('#include <clearcoat_normal_fragment_begin>', '#ifdef USE_CLEARCOAT\n vec3 clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, .30));\n#endif')
      .replace('#include <emissivemap_fragment>', /* glsl */`
        { vec3 V = normalize(vViewPosition), Lb = normalize((viewMatrix * vec4(uBack, 1.)).xyz + vViewPosition); float nv = clamp(dot(normal, V), 0., 1.), thin = 1. - vAux.y, ao = vAux.x;
          float beat = .72 + .28 * uPulse; float life = vSt.y;
          totalEmissiveRadiance += cGlow * hvGlow * uGlow * gK * vSt.x * beat * (.35 + .9 * hF) * mix(.5, 1.25, nv) * life;
          float tr = pow(clamp(dot(-V, normalize(Lb - normal * .25)), 0., 1.), 3.); float wrap = clamp(dot(normal, Lb) * .6 + .4, 0., 1.);
          vec3 sssC = mix(cFlesh * ${K ? 'mix(.7, 4.2, skT.a * skT.a)' : '2.4'}, cGlow, clamp(hvGlow * 1.5, 0., .7)); float open = clamp(hvFlesh + hvGlow * .5 + hvChit * .015 + hvBone * .10, 0., 1.);
          totalEmissiveRadiance += sssC * uSss * open * (thin * thin * (tr * 1.5 + .05) * (.25 + 1.5 * hF * hF + .5 * hC) + wrap * thin * .16 + .012) * mix(.4, 1., ao) * mix(.35, 1., life);
          float fr = pow(1. - nv, 3.5); totalEmissiveRadiance += cRim * uRim * fr * ao * (.15 + .85 * wrap) * .30 * mix(.3, 1., life);
          totalEmissiveRadiance += (cSel * fr * .42 + cSel * .004) * vSt.z + cGlow * vSt.w * (.25 + fr) * 1.2;
          ${P ? 'totalEmissiveRadiance *= 1. - skK * .96; totalEmissiveRadiance += vec3(.34, .10, .96) * skE * (.10 + .55 * smoothstep(.5, .8, hF));' : ''}
          ${opts.fragmentGlow || ''} }`)
      .replace('#include <aomap_fragment>', /* glsl */`
        { float ao = vAux.x * mix(.72, 1., hF * .5 + hC * .5) ${K ? '* skT.b' : ''}; reflectedLight.indirectDiffuse *= ao; reflectedLight.directDiffuse *= mix(.55, 1., ao);
          float so = clamp(pow(clamp(dot(geometryNormal, geometryViewDir), 0., 1.) + ao, 2.) - 1. + ao, 0., 1.); reflectedLight.indirectSpecular *= so * ao; reflectedLight.directSpecular *= mix(.25, 1., ao);
          #ifdef USE_CLEARCOAT
            clearcoatSpecularIndirect *= so * ao; clearcoatSpecularDirect *= mix(.2, 1., ao);
          #endif
        }`);
  };
  return m;
}
export function depthMaterial(P, opts = {}) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); const U = { ...shared, ...(P ? { uBones: { value: P.tex } } : {}), ...(opts.uniforms || {}) };
  m.customProgramCacheKey = () => 'chitinDepth' + (P ? P.nb : 'static') + (opts.key || '');
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${P ? 'attribute vec4 aBone, aWeight;' + PALETTE_GLSL(P.nb) : ''} ${opts.vertexHead || ''}`).replace('#include <begin_vertex>', P ? SKIN + 'vec3 transformed = squeeze((SK * vec4(position, 1.)).xyz, aBone.x);' : `vec3 transformed = position; ${opts.vertexMove || ''}`); };
  return m;
}
/** One draw call for every row in `rows`. */
export function instanced(geo, material, depth, max) {
  const g = new THREE.InstancedBufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); g.userData = geo.userData;
  const a = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iRow', a); g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; if (depth) { mesh.customDepthMaterial = depth; mesh.castShadow = true; } mesh.receiveShadow = true;
  mesh.setRows = rows => { rows.forEach((r, i) => { a.array[i] = r; }); a.needsUpdate = true; g.instanceCount = rows.length; mesh.visible = rows.length > 0; };
  return mesh;
}
