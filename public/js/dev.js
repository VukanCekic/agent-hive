// Close-up test views: ?view=bugs and ?view=props (?view=queen is in main.js). Not used by the live page.
import * as THREE from '../vendor/three.module.min.js';
import { createEnvironment } from './core.js';
import { chitinMaterial, shared } from './creature.js';
import { Swarm, TRADES } from './bugs.js';
import { Queen } from './queen.js';
import { Stations } from './stations.js';
import { makeGround, loadFloor, groundHeight } from './world.js';
import { makeEggs } from './egg.js';
export async function devView(view, { scene, camera, renderer, q }) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#17131f' })); ground.receiveShadow = true; if (view === 'bugs') { const U = { uWave: { value: 99 }, uWaveK: { value: 0 }, uQueen: { value: new THREE.Vector3(0, 0, -30) }, uPads: { value: Array.from({ length: 6 }, (_, i) => new THREE.Vector4((i % 3 - 1) * 2.0, i < 3 ? -1.2 : 1.1, 1.5, .8)) } }; scene.add(makeGround(U, await loadFloor(renderer))); }
  const upd = [];
  if (view === 'bugs') {
    const sw = await Swarm.load(renderer, 24); scene.add(sw.group); const mood = q.get('mood'); const moods = ['working', 'quiet', 'done', 'failed', 'working', 'done'];
    TRADES.forEach((t, i) => { const b = sw.add(t, i * 1.37 + .4); b.pos.set([-1.95, .1, 2.1, -1.75, -.35, 1.45][i], 0, i < 3 ? -1.35 : [.55, 1.15, .75][i - 3]); b.pos.y = groundHeight(b.pos.x, b.pos.z); b.yaw = (i % 3 - 1) * -.35 + (q.has('back') ? Math.PI : q.has('side') ? Math.PI / 2 : .35); b.mood = mood || moods[i]; b.near = true; if (q.has('lookcam')) b.look = camera.position; b.speed = +q.get('speed') || 0; });
    if (q.get('one')) sw.bugs.forEach((b, i) => { b.visible = b.trade === q.get('one'); b.pos.set(0, 0, 0); });
    upd.push((t, dt) => sw.update(t, dt));
    const d = +q.get('d') || (q.get('one') ? 3.1 : 6.5), a = (+q.get('a') || 0) * Math.PI / 180, e = (+q.get('e') || 22) * Math.PI / 180; const c = new THREE.Vector3(0, q.get('one') ? .42 : .30, q.get('one') ? 0 : .1); camera.position.set(c.x + Math.sin(a) * Math.cos(e) * d, c.y + Math.sin(e) * d, c.z + Math.cos(a) * Math.cos(e) * d); camera.lookAt(c); camera.fov = 34; camera.updateProjectionMatrix();
  }
  if (view === 'props') {
    const S = await Stations.load(renderer); const U = { uWave: { value: 99 }, uWaveK: { value: 0 }, uQueen: { value: new THREE.Vector3(0, 0, -30) }, uPads: { value: Array.from({ length: 6 }, (_, i) => new THREE.Vector4((i % 3 - 1) * 3.2, i < 3 ? -2.6 : .6, 2, 1)) } }; scene.add(S.group, makeGround(U, await loadFloor(renderer))); S.list.forEach((s, i) => { s.group.position.set((i % 3 - 1) * 3.2, 0, i < 3 ? -2.6 : .6); s.target = 1; }); upd.push((t, dt) => S.update(t, dt));
    const eg = await makeEggs(8, renderer); for (let i = 0; i < 5; i++) { eg.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(-2.2 + i * 1.1, 0, 3.0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i), new THREE.Vector3(1, 1, 1))); eg.userData.st.setXYZW(i, 1, 1, 0, 0); eg.userData.ph.setX(i, i * .37); } eg.count = 5; scene.add(eg);
    const d = +q.get('d') || 12, e = (+q.get('e') || 34) * Math.PI / 180; camera.position.set(0, .5 + Math.sin(e) * d, -.2 + Math.cos(e) * d); camera.lookAt(0, .5, -.2); camera.fov = 38; camera.updateProjectionMatrix();
  }
  if (view === 'bake') { // pictures of our own models for the interface: window.__shot(...) returns a PNG on a plain background
    const sw = await Swarm.load(renderer, 24); const Q = await Queen.load(renderer), eg = await makeEggs(1, renderer); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; scene.fog = null; camera.near = .05;
    TRADES.forEach((t, i) => { const b = sw.add(t, i * 1.37 + .4); b.mood = 'working'; b.near = true; }); eg.setMatrixAt(0, new THREE.Matrix4()); eg.userData.st.setXYZW(0, 1, 1, 0, 0); eg.count = 1; scene.add(sw.group, Q.group, eg); sw.blobs.visible = false; Q.pos.set(0, 0, 0); const cache = {};
    shared.uEyeK.value = .30; window.__shot = async (what, name, w, h, bg, o = {}) => { sw.group.visible = what === 'unit'; Q.group.visible = what === 'queen'; eg.visible = what === 'egg'; for (const k in cache) cache[k].visible = false; if (what === 'frame') { if (!cache[name]) { const { loadSculpt, loadSkin } = await import('./creature.js'); cache[name] = new THREE.Mesh(await loadSculpt(o.url), chitinMaterial({ key: 'frame', skin: await loadSkin(renderer, o.url.replace('.bin', '-skin.webp')), scale: o.scale || 5, fleshScale: 1.6, bump: 1.15, coat: .9, coatRough: .22, look: { chitin: '#2a1b22', chitin2: '#7d5846', flesh: '#5d2570', bone: '#e6cd9d', sss: .5, rim: .35 } })); scene.add(cache[name]); } cache[name].visible = true; }
      sw.bugs.forEach(b => { b.visible = b.trade === name; b.pos.set(0, 0, 0); b.yaw = o.yaw ?? .5; b.look = o.look ? camera.position : null; b.speed = 0; }); sw.dirty = true; for (let i = 0; i < 40; i++) sw.update(1.3 + i * .02, .02); if (what === 'queen') for (let i = 0; i < 30; i++) Q.update(1.3 + i * .02, .02);
      let c = camera; if (o.ortho) { const H = o.ortho, W = H * w / h; c = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, .1, 60); } else { c.clearViewOffset(); c.aspect = w / h; c.fov = o.fov || 30; c.updateProjectionMatrix(); } c.position.set(...o.from); c.lookAt(...(o.at || [0, .5, 0])); c.updateMatrixWorld();
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.toneMappingExposure = o.exposure || 1; renderer.shadowMap.needsUpdate = true; scene.background = new THREE.Color(bg); renderer.setRenderTarget(null); renderer.render(scene, c); return renderer.domElement.toDataURL('image/png'); };
    window.__bakeReady = true; upd.length = 0;
  }
  return (t, dt) => upd.forEach(f => f(t, dt));
}
