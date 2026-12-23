// Turns the live state into a scene: who sits where, who walks, hatches, strikes, lies down, digs in or dies.
// The big moments are scenes of their own (acts.js); where there is room is decided by space.js and seats.js.
import * as THREE from '../vendor/three.module.min.js';
import { groundHeight } from './world.js';
import { TRACKS } from './stations.js';
import { ROLE_COLOR } from './bugs.js';
import { shared } from './creature.js';
import { Space, BODY, circles, overlap, NX, NZ } from './space.js';
import { Seats, LAYOUTS, SIZES } from './seats.js';
import { Egg, Hatch, Rise, Dig, Call, Bed, Die, Wither } from './acts.js';
import { highTexture } from './soil.js';
export { LAYOUTS };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 10007) / 10007; };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const REST = 240000;                                   // a finished one sleeps this long, then digs itself away for good
const SLEEPERS = { wide: 14, portrait: 6 };            // more than this many asleep: the one that slept longest goes first
const RUN = s => s === 'working' || s === 'quiet';

export class Hive {
  /** o: scene, swarm, queen, stations, eggs, shells, sac, statics, conduits, bursts, clods, soil, marks, bars, zeds, waveU, pads, camPos, still, now */
  constructor(o) {
    Object.assign(this, o); this.ent = new Map(); this.husks = []; this.retired = new Set(); this.gazeT = 0; this.wave = { r: 99, k: 0 }; this.energy = new Array(6).fill(0); this.time = 0; this.first = true; this.mode = null; this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(); this.colors = Object.fromEntries(TRACKS.map(t => [t, new THREE.Color(ROLE_COLOR[t])]));
    const S = this.space = this.swarm.space = new Space(), put = (mesh, m) => { const g = mesh.geometry; S.stamp(S.base, g.attributes.position.array, g.index.array, m.elements); }, at = this.M.makeScale(this.queen.scale, this.queen.scale, this.queen.scale).setPosition(this.queen.pos); put(this.queen.mesh, at); put(this.sac, at); if (this.statics) { const { ribs, roots } = this.statics, m = new THREE.Matrix4(); for (let i = 0; i < ribs.count; i++) { ribs.getMatrixAt(i, m); put(ribs, m); } put(roots, m.makeTranslation(roots.position.x, roots.position.y, roots.position.z)); }
  }
  setLayout(name) {
    if (this.mode === name) return; this.mode = name; const L = this.L = LAYOUTS[name];
    for (const s of this.stations.list) { const [x, z] = L.at[s.track]; s.group.position.set(x, groundHeight(x, z) + .02, z); s.group.scale.setScalar(L.st); s.group.rotation.y = -x * .04; }
    this.conduits.build(V(0, 0, -5.4), TRACKS.map(t => V(L.at[t][0], 0, L.at[t][1])), name === 'portrait'); if (this.pads) TRACKS.forEach((t, i) => this.pads[i].set(L.at[t][0], L.at[t][1], 2.1 * L.st, 0));
    const S = this.space, id = new THREE.Matrix4(); S.clear(); for (const s of this.stations.list) { const m = s.group.children[0], g = m.geometry; s.group.updateMatrixWorld(true); S.stamp(S.now, g.attributes.position.array, g.index.array, m.matrixWorld.elements); } { const g = this.conduits.mesh.geometry; S.stamp(S.now, g.attributes.position.array, g.index.array, id.elements); } S.finish(); shared.tHigh.value?.dispose(); shared.tHigh.value = highTexture(S, NX, NZ);
    this.seats = new Seats(S, L); const all = [...this.ent.values()]; this.husks = []; for (const e of all) { e.seat = null; e.walk = null; e.act?.end(); e.act = null; if (e.leaving) { this.drop(e); continue; } if (e.egg) { e.egg = null; this.lay(e, true); } else if (e.bug) this.settleAt(e); }
  }

  // ---------- room for everybody ----------
  /** everything somebody else holds: places, eggs, empty shells */
  taken(me, sleepers = true) { const o = []; for (const e of this.ent.values()) { if (e === me || (e.leaving && e.act?.T < 2)) continue; if (e.seat && (sleepers || e.seat.kind !== 'rest')) o.push(e.seat.c); if (e.egg) o.push([[e.egg.pos.x, e.egg.pos.z, e.egg.reach]]); if (e.act instanceof Hatch) o.push([[e.act.land.x, e.act.land.z, .46 * e.full]]); if (e.bug?.visible && (e.walk || e.act instanceof Die || e.act instanceof Dig || e.act instanceof Call)) o.push(circles(e.bug.pos.x, e.bug.pos.z, e.bug.yaw, e.bug.scale)); } for (const g of this.husks) o.push([[g.pos.x, g.pos.z, g.reach]]); return o; }
  /** a place to work: at its own building while there is room, else on open floor, smaller only in a crowd */
  workSeat(e) {
    const taken = this.taken(e), born = e.k; for (let k = born ?? 0; k < SIZES.length; k++) { const q = this.seats.work(e.a.track, k).find(q => this.seats.free(q.c, taken)) || this.seats.spare(k).find(q => this.seats.free(q.c, taken)); if (q) { e.k = k; e.full = this.L.bug * SIZES[k]; e.seat = q; return true; } }
    e.k = SIZES.length - 1; e.full = this.L.bug * SIZES[e.k]; const l = this.seats.spare(e.k), q = l[Math.floor(hash(e.key) * l.length)]; e.seat = { ...q, crowded: true }; return true;
  }
  /** a place to sleep near by; without one the longest sleeper goes, and if nobody sleeps, this one goes itself */
  bedSeat(e) {
    const asleep = [...this.ent.values()].filter(q => q !== e && q.seat?.kind === 'rest' && !q.leaving && q.key !== this.sel).sort((a, b) => (a.a.endedAt || 0) - (b.a.endedAt || 0)); e.k ??= 0; e.full ??= this.L.bug * SIZES[e.k]; const full = asleep.length >= SLEEPERS[this.mode], taken = this.taken(e), from = e.bug?.pos || V(...[this.L.at[e.a.track][0], 0, this.L.at[e.a.track][1] + 2]);
    const l = this.seats.rest(e.k).filter(q => this.seats.free(q.c, taken)).map(q => ({ q, d: Math.hypot(q.x - from.x, q.z - from.z) + hash(e.key + q.x) * 1.2 + 4 * Math.max(0, 1.7 - this.space.dist(q.x, q.z)) })).sort((a, b) => a.d - b.d), wide = l.find(({ q }) => this.seats.free([[q.x, q.z, 1.02 * e.full]], taken)), best = wide || l[0];
    if ((full || !best) && asleep.length) this.retire(asleep.find(q => q.bug && !q.act) || asleep[0]); if (!best) return false; e.seat = { ...best.q, tight: !wide }; return true;
  }
  nest(e) { const used = this.taken(e), l = this.seats.nests(), r = .42 * this.L.egg * .74; return l.find(n => this.seats.free([[n.x, n.z, r * (n.tier > 1.5 ? 1.5 : 1)]], used)) || l.find(n => this.seats.free([[n.x, n.z, r]], used)) || l[Math.floor(hash(e.key) * l.length)]; }
  /** where a newborn lands: free floor beside its egg, on the way to its work */
  landing(e) {
    const g = e.egg, r = .40 * e.full, taken = this.taken(e), to = Math.atan2(e.seat.x - g.pos.x, e.seat.z - g.pos.z); let best = null; for (const d of [1.05, 1.3, 1.6, 2.0]) for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, x = g.pos.x + Math.sin(a) * d, z = g.pos.z + Math.cos(a) * d; if (this.space.dist(x, z) < r + .05 || !this.seats.seen(x, z, r) || !this.seats.free([[x, z, r]], taken)) continue; const c = Math.abs(wrap(a - to)) + d * 1.4 - Math.cos(a) * .4; if (!best || c < best.c) best = { x, z, c }; } return best || { x: g.pos.x, z: g.pos.z + 1.1 };
  }
  rim(g, a) { const s = g.s * g.swell, q = this.shells.userData.rim(a, g.open, g.turn); return { r: q.r * s, y: q.y * s, a: q.a, top: (this.shells.userData.top - .06 * g.open) * s }; }
/** the living floor around a hole. at: how far ahead of the body its middle is; everything else in body sizes, open 0..1 */
  hole(e, S, at, o) { const b = e.bug, p = { x: b.pos.x + Math.sin(b.yaw) * at * S, z: b.pos.z + Math.cos(b.yaw) * at * S, rx: .98 * S, rz: 1.10 * S, yaw: b.yaw, hole: .50 * o.open, deep: o.deep * S, lean: o.lean * S, mound: o.mound * S, lip: o.lip * S, a: o.a, seed: e.seed, wet: .1, glow: .1 }; b.o.pit = p; this.soil?.add(p, p); }

  // ---------- coming and going ----------
  lay(e, old) { const n = this.nest(e), y = groundHeight(n.x, n.z) - .02; e.egg = new Egg(V(n.x, y, n.z), this.L.egg * (.64 + .10 * hash(e.key)) * (n.tier < 1.1 ? .86 : 1), e.seed); if (old) e.egg.age = 9; e.eggPos = e.egg.pos; e.eggT = 1; if (!old) { this.queen.lay = 1; this.layT = 0; } }
  give(e) { if (e.bug) return true; e.bug = this.swarm.add(e.a.track, e.seed); if (!e.bug) return false; e.bug.scale = e.full; return true; }
  /** in its place at once, without a scene */
  settleAt(e) { const done = e.a.status === 'done'; if (!(done ? this.bedSeat(e) : this.workSeat(e)) || !this.give(e)) { this.drop(e); return false; } const b = e.bug, q = e.seat; b.scale = e.full; b.pos.set(q.x, this.space.high(q.x, q.z), q.z); b.yaw = q.yaw; b.plant(); b.moving = false; b.visible = true; b.wet = 0; e.asleep = e.called = done; b.mood = e.a.status; return true; }
  drop(e) { if (e.bug) this.swarm.remove(e.bug); this.ent.delete(e.key); }
  begin(e, act) { e.act?.end(); e.act = act; e.walk = null; if (e.bug) e.bug.moving = false; }
  retire(e) { this.retired.add(e.key); this.leave(e); }
  leave(e, pace = 1) { if (e.leaving) return; e.leaving = true; e.seat = null; if (!e.bug || this.still || (e.egg && !e.bug.visible)) { if (e.egg) { e.egg.cracked = true; e.egg.tau = Math.max(e.egg.tau, 14); this.husks.push(e.egg); e.egg = null; } this.drop(e); return; } if (e.act instanceof Die) return; this.begin(e, new Dig(this, e, pace)); }

  /** who belongs in the scene: everything open, and what finished a short while ago (or is selected). The dead are only seen dying. */
  shown(a) { if (a.status === 'waiting' || RUN(a.status)) return true; const e = this.ent.get(a.key); if (a.status === 'failed') return !!e && !e.gone && !e.leaving; return a.key === this.sel || (!this.retired.has(a.key) && this.now() - (a.endedAt || 0) < REST); }
  apply(v = this.view) {
    if (!v) return; const first = this.first, swap = !first && v.chat?.key !== this.chat, was0 = this.view?.chat, still = this.still, quiet = first || still; this.first = false; this.view = v; this.chat = v.chat?.key; const live = new Set(), news = []; if (swap) this.retired.clear();
    const list = first || swap ? v.agents.slice().sort((a, b) => (b.endedAt || 9e15) - (a.endedAt || 9e15)) : v.agents; let beds = 0;
    for (const a of list) { if ((first || swap) && a.status === 'done' && a.key !== this.sel && this.shown(a) && ++beds > SLEEPERS[this.mode]) this.retired.add(a.key); if (!this.shown(a)) continue; live.add(a.key); let e = this.ent.get(a.key); if (!e || e.leaving) { if (e) this.drop(e); if (a.status === 'failed') continue; this.ent.set(a.key, e = { key: a.key, a, prev: null, seed: hash(a.key) * 10, eggT: 0, eggPos: V(), seat: null, act: null, walk: null, k: null }); } else { e.prev = e.a; e.a = a; } news.push(e); }
    for (const [k, e] of [...this.ent]) if (!live.has(k) && !e.leaving) this.leave(e, swap ? 4.4 : 1);
    let mover = null;
    for (const e of news) { const a = e.a, was = e.prev?.status, b = e.bug;
      if (a.status === 'waiting') { if (b) { this.swarm.remove(b); e.bug = null; e.act = null; } if (!e.egg) this.lay(e, first || swap); continue; }
      if (!b) { if (a.status === 'failed') { if (e.egg && !still) { if (!(e.act instanceof Wither)) this.begin(e, new Wither(this, e)); } else this.drop(e); continue; }
        const quick = this.now() - (a.startedAt || 0) < 90000, hatch = !quiet && !swap && (was === 'waiting' || quick);
        if (!hatch) { if (this.settleAt(e) && !quiet) { e.wait = swap ? 1.35 + hash(e.key) * .8 : 0; /* the last chat leaves the floor first */ this.begin(e, new Rise(this, e, swap ? 3.4 : 6.4)); } }
        else { if (!e.egg) this.lay(e); this.workSeat(e); if (!this.give(e)) continue; e.hatchIn = was === 'waiting' ? .1 : 1.7; e.bug.visible = false; e.act = null; e.bornAt = this.time; mover = e; } e.bug && (e.bug.mood = a.status); continue; }
      b.mood = a.status; if (b.trade !== a.track) { b.trade = a.track; this.swarm.dirty = true; if (RUN(a.status) && !e.act) { e.seat = null; } } // its kind of work became known
      if (e.prev && was !== a.status) { if (a.status === 'done' || a.status === 'failed') { e.doneAt = this.time; mover = e; } if (RUN(a.status) && was === 'done') { e.asleep = e.called = false; e.seat = null; b.plant(); } if (still) { if (a.status === 'failed') this.drop(e); else { e.seat = null; this.settleAt(e); } continue; } if (!e.act) this.next(e); else if (a.status === 'failed' && !(e.act instanceof Die) && !(e.act instanceof Hatch)) this.begin(e, null), this.next(e); }
      if (e.prev && a.steps > (e.prev.steps ?? 0) && RUN(a.status)) { this.stations.hit(a.track); this.conduits.pulse(TRACKS.indexOf(a.track)); if (!e.act && !e.walk) { b.strike = 1; b.hit = Math.max(b.hit, .6); b.side = -b.side; e.sparkAt = this.time + .38; } if (!mover && this.time - this.gazeT > 2.4) mover = e; }
    }
    if (mover) { this.gazeT = this.time; this.watch = mover; this.queen.excite = Math.max(this.queen.excite, mover.a.status === 'working' ? .35 : .9); }
    // the queen is the main agent: she strikes on her own real steps and turns to you when it is your turn
    const c = v.chat; this.queen.mood = c ? c.status : 'done'; if (c && was0 && !swap && c.steps > (was0.steps ?? 0)) { this.queen.strike = 1; this.queen.side = -this.queen.side; this.queen.excite = Math.max(this.queen.excite, .55); this.pulse(.45); } if (swap) { this.pulse(1); this.queen.excite = 1; this.watch = null; }
    this.solo = !v.agents.some(a => this.shown(a));
    TRACKS.forEach((t, i) => { const l = v.agents.filter(a => a.track === t), w = l.filter(a => a.status === 'working').length, q = l.filter(a => a.status === 'quiet').length, en = w ? 1 : q ? .55 : .12; this.stations.by[t].target = en; this.energy[i] = w ? .55 + .15 * Math.min(3, w) : q ? .3 : 0; if (this.pads) this.pads[i].w = en; });
  }
  /** what a creature does once it is free again */
  next(e) {
    const b = e.bug, a = e.a; if (!b || e.leaving || e.act) return; e.walk = null; b.moving = false;
    if (a.status === 'failed') return this.begin(e, new Die(this, e));
    if (a.status === 'done') { if (!e.called) { e.called = true; return this.begin(e, new Call(this, e)); } if (e.asleep) return; if (e.seat?.kind !== 'rest' && !this.bedSeat(e)) return this.retire(e); if (Math.hypot(b.pos.x - e.seat.x, b.pos.z - e.seat.z) > .12) return this.go(e); e.asleep = true; return this.begin(e, new Bed(this, e, e.seat.tight)); }
    if (e.seat?.kind !== 'work') this.workSeat(e); if (Math.hypot(b.pos.x - e.seat.x, b.pos.z - e.seat.z) > .10 || Math.abs(wrap(b.yaw - e.seat.yaw)) > .15) this.go(e);
  }

  // ---------- walking ----------
  bodies(me) { const o = []; for (const e of this.ent.values()) { if (e === me) continue; if (e.bug?.visible && !(e.act instanceof Hatch) && (e.bug.o.y > -.5 || e.act instanceof Rise)) { const b = e.bug; o.push({ e, c: e.asleep && !e.act ? [[b.pos.x, b.pos.z, .72 * b.scale]] : circles(b.pos.x, b.pos.z, b.yaw, b.scale), on: !!e.walk }); } if (e.act instanceof Hatch) o.push({ e, c: [[e.act.land.x, e.act.land.z, .46 * e.full]], on: false, spot: true }); if (e.egg) o.push({ e, c: [[e.egg.pos.x, e.egg.pos.z, e.egg.reach]], on: false }); } for (const g of this.husks) if (g.tau < 17) o.push({ e: null, c: [[g.pos.x, g.pos.z, g.reach]], on: false }); return o; }
  /** how deep this body is inside anything, at this place: 0 or less = free */
  hits(e, x = e.bug.pos.x, z = e.bug.pos.z, yaw = e.bug.yaw, s = e.bug.scale) { const c = circles(x, z, yaw, s); let m = -this.space.room(x, z, yaw, s); for (const o of this.near) if (o.e !== e) { const q = o.c[0]; if (Math.hypot(q[0] - x, q[1] - z) < 4) m = Math.max(m, overlap(c, o.c)); } return m; }
  /** what this body touches where it is now: how deep, for each neighbour and for the walls */
  feel(e) { const b = e.bug, c = circles(b.pos.x, b.pos.z, b.yaw, b.scale), m = new Map([[null, -this.space.room(b.pos.x, b.pos.z, b.yaw, b.scale)]]); for (const o of this.near) if (o.e !== e) { const v = overlap(c, o.c); if (v > 0) m.set(o, v); } return m; }
  /** would it go deeper into any single one of them there? One contact never excuses another. */
  worse(e, was, x, z, yaw) { const b = e.bug, c = circles(x, z, yaw, b.scale), deep = (k, v) => v > .012 && v > (was.get(k) || 0) + 1e-4; if (deep(null, -this.space.room(x, z, yaw, b.scale))) return true; for (const o of this.near) if (o.e !== e && Math.hypot(o.c[0][0] - x, o.c[0][1] - z) < 4 && deep(o, overlap(c, o.c))) return true; return false; }
  /** tells the others where this one is now */
  moved(e) { const b = e.bug; for (const o of this.near) if (o.e === e && !o.spot && o.c.length === 3) o.c = circles(b.pos.x, b.pos.z, b.yaw, b.scale); }
  go(e, wary) {
    const b = e.bug, q = e.seat, S = b.scale, r = .60 * S, fx = Math.sin(b.yaw), fz = Math.cos(b.yaw); let back = 0; if (this.space.room(b.pos.x, b.pos.z, b.yaw, S) < .22) for (const d of [.7, .45, .25]) if (this.space.room(b.pos.x - fx * d * S, b.pos.z - fz * d * S, b.yaw, S) > .02) { back = d * S; break; }
    const from = { x: b.pos.x - fx * back, z: b.pos.z - fz * back }, others = this.bodies(e).filter(o => wary || !o.on).flatMap(o => o.c); let door = q; if (q.kind === 'work') for (const d of [.8, .5]) { const x = q.x - Math.sin(q.yaw) * d * S, z = q.z - Math.cos(q.yaw) * d * S; if (this.space.room(x, z, q.yaw, S) > -.02 && this.seats.free([[x, z, r]], others.map(c => [c]))) { door = { x, z }; break; } }
    const way = this.space.path(from, door, r, others); if (!way) return this.tunnel(e); if (door !== q) way.push({ x: q.x, z: q.z }); e.walk = { way, i: 0, back, best: 1e9, stall: 0, stuck: 0, tries: wary ? 1 : 0 }; b.moving = true;
  }
  /** no way through on foot: under the floor instead, never through anybody */
  tunnel(e) { this.begin(e, new Dig(this, e, 1.9)); e.under = true; }
  step(e, dt) {
    const b = e.bug, w = e.walk, S = b.scale, q = e.seat; if (!q) { e.walk = null; b.moving = false; return this.next(e); }
    const top = 1.12 * Math.sqrt(S), x0 = b.pos.x, z0 = b.pos.z, y0 = b.yaw, was = this.feel(e); w.v ??= 0; let want = 0, turn = 0;
    if (w.back > 0) { w.v += (-.62 * Math.sqrt(S) - w.v) * Math.min(1, dt * 4); w.back += w.v * dt; if (w.back <= 0) w.v = 0; }
    else { let p = w.way[w.i]; while (w.i < w.way.length - 1 && Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < .28 * S) p = w.way[++w.i]; const dx = p.x - b.pos.x, dz = p.z - b.pos.z, D = Math.hypot(dx, dz), last = w.i === w.way.length - 1; let left = D; for (let i = w.i; i < w.way.length - 1; i++) left += Math.hypot(w.way[i + 1].x - w.way[i].x, w.way[i + 1].z - w.way[i].z);
      if (last && D < .07) { const dy = wrap(q.yaw - b.yaw); if (Math.abs(dy) < .04 || q.kind === 'rest') { if (q.kind === 'work') { b.pos.x = q.x; b.pos.z = q.z; } e.walk = null; b.moving = false; return this.next(e); } turn = dy; want = 0; b.pos.x += dx * Math.min(1, dt * 4); b.pos.z += dz * Math.min(1, dt * 4); }
      else { turn = wrap(Math.atan2(dx, dz) - b.yaw); if (last && D < .35 && Math.abs(turn) > 1.2) { b.pos.x += dx * Math.min(1, dt * 2.5); b.pos.z += dz * Math.min(1, dt * 2.5); turn = 0; } else want = Math.min(top, .22 + left * 1.1) * Math.max(0, Math.cos(clamp(turn, -1.5, 1.5))) ** 2; }
      if (left < w.best - .06) { w.best = left; w.stall = 0; } else if ((w.stall += dt) > 3.2) return this.tunnel(e);
      for (const o of this.near) if (o.on && o.e !== e && o.e.key < e.key) { const h = [[b.pos.x + Math.sin(b.yaw) * .75 * S, b.pos.z + Math.cos(b.yaw) * .75 * S, .62 * S]]; if (overlap(h, o.c) > 0) { want = 0; w.stall -= dt * .6; } } // let the other one pass first
      w.v += (want - w.v) * Math.min(1, dt * 3.5); }
    w.r = (w.r ?? 0) + (clamp(turn * 3.2, -1.9, 1.9) - (w.r ?? 0)) * Math.min(1, dt * 7); b.yaw += w.r * dt; b.pos.x += Math.sin(b.yaw) * w.v * dt; b.pos.z += Math.cos(b.yaw) * w.v * dt; this.clear(e, dt);
    // no step may lead into somebody: turn without walking, walk without turning, or wait; then look for another way, at last go under
    if (this.worse(e, was, b.pos.x, b.pos.z, b.yaw)) { const x1 = b.pos.x, z1 = b.pos.z, y1 = b.yaw; if (!this.worse(e, was, x1, z1, y0)) { b.yaw = y0; w.r = 0; } else if (!this.worse(e, was, x0, z0, y1)) { b.pos.x = x0; b.pos.z = z0; w.v *= .6; } else { b.pos.x = x0; b.pos.z = z0; b.yaw = y0; w.v *= .6; w.r = 0; } if ((w.stuck += dt) > .9) { if (w.tries) return this.tunnel(e); this.go(e, true); } } else w.stuck = Math.max(0, w.stuck - dt * .5);
    this.moved(e);
  }
  /** pushes a walker out of whatever it touches */
  clear(e, dt) { const b = e.bug, S = b.scale, cap = 1.6 * dt, x0 = b.pos.x, z0 = b.pos.z, spot = f => [b.pos.x + Math.sin(b.yaw) * f * S, b.pos.z + Math.cos(b.yaw) * f * S]; for (let n = 0; n < 2; n++) { for (const [f, r] of BODY) for (const o of this.near) { if (o.e === e) continue; const [x, z] = spot(f); for (const [qx, qz, qr] of o.c) { const dx = x - qx, dz = z - qz, D = Math.hypot(dx, dz) || .01, v = qr + r * S - D; if (v > 0) { const k = Math.min(v * (o.on ? .5 : 1), cap); b.pos.x += dx / D * k; b.pos.z += dz / D * k; } } }
      for (const [f, r] of BODY) { const [x, z] = spot(f), d = this.space.dist(x, z) - r * S; if (d < 0) { const [ax, az] = this.space.away(x, z), k = Math.min(-d, .1); b.pos.x += ax * k; b.pos.z += az * k; } } } // walls have the last word
    const mx = b.pos.x - x0, mz = b.pos.z - z0, l = Math.hypot(mx, mz), most = 2.4 * dt; if (l > most) { b.pos.x = x0 + mx / l * most; b.pos.z = z0 + mz / l * most; } }
  /** Everything that is inside something else right now. For checks in the browser console, __hive.hive.touching(): [who, what, how deep]. */
  touching(min = .03) { const o = [], l = this.bodies(null).filter(q => q.spot ? false : q.e?.bug ? q.e.bug.o.y > -.05 && !(q.e.act instanceof Rise) && !(q.e.act instanceof Dig) && !(q.e.act instanceof Die) : true); for (const q of l) if (q.e?.bug && q.c.length === 3) { const b = q.e.bug, r = this.space.room(b.pos.x, b.pos.z, b.yaw, b.scale); if (r < -min) o.push([q.e.key, 'wall', -r]); } for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { if (l[i].e && l[i].e === l[j].e) continue; const v = overlap(l[i].c, l[j].c); if (v > min) o.push([l[i].e?.key || 'husk', l[j].e?.key || 'husk', v]); } return o; }

  pulse(k) { this.wave.r = 0; this.wave.k = k; }
  positionOf(key) { const e = this.ent.get(key); return !e ? null : e.bug?.visible ? e.bug.pos : e.egg ? e.egg.pos : e.bug ? e.bug.pos : null; }
  sizeOf(key) { const e = this.ent.get(key); return e?.bug?.visible ? Math.max(e.bug.scale, .7) : .8; }
  select(key) { this.sel = key; this.apply(); const f = key && this.positionOf(key); for (const e of this.ent.values()) if (e.bug) { e.bug.selected = e.key === key; e.bug.near = !!f && e.bug.pos.distanceTo(f) < 2.4; } this.swarm.dirty = true; }

  update(t, dt) {
    this.time = t; const still = this.still, calm = still ? 5 : t, now = this.now?.() ?? 0, list = [...this.ent.values()]; this.soil?.begin(); this.near = this.bodies(null);
    for (const e of list) { const b = e.bug; if (e.egg) { e.egg.step(dt); if (!e.act && b && !b.visible && (e.hatchIn -= dt) <= 0) { if (still) { this.husks = []; e.egg = null; e.eggT = 0; this.settleAt(e); } else if (e.a.status === 'failed') { this.swarm.remove(b); e.bug = null; this.begin(e, new Wither(this, e)); } else this.begin(e, new Hatch(this, e, this.landing(e))); } }
      if (e.act) { if (e.wait > 0) { e.wait -= dt; if (b) { b.visible = false; this.swarm.dirty = true; } if (e.wait <= 0 && b) { b.visible = true; this.swarm.dirty = true; } continue; }
        if (e.act.step(dt)) { const a = e.act; a.end(); e.act = null; if (a instanceof Wither || e.leaving) { this.drop(e); continue; } if (a instanceof Die) { e.gone = true; e.seat = null; this.drop(e); continue; } if (e.under) { e.under = false; const q = e.seat, S1 = e.full ?? b?.scale, rest = q?.kind === 'rest'; let yaw = q?.yaw;
          // it comes up full grown, so it needs the room of a grown one: another way round, else another place, and a finished one rather stays down than comes up inside somebody
          if (q && b) { yaw = (rest ? [0, .8, -.8, 1.6, -1.6, 2.4, -2.4, 3.1] : [0]).map(d => q.yaw + d).find(y => this.hits(e, q.x, q.z, y, S1) <= .01); if (yaw === undefined) { const h = e.held || 0; e.held = h + dt; if (e.held < 6) { if (Math.floor(e.held) > Math.floor(h)) rest ? this.bedSeat(e) : this.workSeat(e); e.under = true; e.act = a; continue; } if (rest) { this.retired.add(e.key); this.drop(e); continue; } yaw = q.yaw; } }
          e.held = 0; if (q && b) { b.pos.set(q.x, this.space.high(q.x, q.z), q.z); b.yaw = yaw; b.plant(); b.visible = true; this.swarm.dirty = true; const S = b.scale; e.full ??= S; this.begin(e, new Rise(this, e, 4.6)); this.near = this.bodies(null); continue; } } if (b) { b.plant(); this.next(e); } } }
      else if (b) { if (e.walk) this.step(e, dt); else if (b.visible && e.a.status !== 'waiting' && !e.seat && !e.leaving) this.next(e); }
      if (!b) continue; if (!(e.act instanceof Hatch) && !(e.act instanceof Rise)) { b.wet = Math.max(0, b.wet - dt * .09); if (b.scale < e.full - .002 && !e.leaving && !(e.act instanceof Die)) { const s = Math.min(e.full, b.scale + dt * .11), c = circles(b.pos.x, b.pos.z, b.yaw, s); if (this.space.room(b.pos.x, b.pos.z, b.yaw, s) > -.01 && !this.near.some(o => o.e !== e && overlap(o.c, c) > .01)) { b.scale = s; this.moved(e); } } }
      if (e.sparkAt && t > e.sparkAt) { e.sparkAt = 0; if (e.a.status === 'working' && !e.walk && !e.act) { const c = this.colors[e.a.track]; this.bursts?.fire(V(b.pos.x + Math.sin(b.yaw) * .80 * b.scale, b.pos.y + .30 * b.scale, b.pos.z + Math.cos(b.yaw) * .80 * b.scale), 6, .9, [c.r, c.g, c.b], .45); } }
      b.look = this.sel === e.key && !e.act ? this.camPos : null; }
    // eggs: whole ones, and those in pieces
    const E = this.eggs, U = E.userData, H = this.shells, W = H?.userData; let ne = 0, nh = 0; const body = (g, q, k = 1) => { const s = g.s * g.swell * Math.max(.01, g.grown) * k; this.Q.setFromEuler(this.E.set(0, g.turn, 0)); this.Q.premultiply(q.setFromEuler(this.E.set(g.sway[1] * .9, 0, -g.sway[0] * .9))); this.M.compose(V(g.pos.x, g.pos.y - g.sink * 1.05 * g.s, g.pos.z), this.Q, V(s, s, s)); return s; }, tq = this.tq ||= new THREE.Quaternion();
    const whole = (e, g) => { if (ne >= 160) return; e.eggScale = body(g, tq); E.setMatrixAt(ne, this.M); U.st.setXYZW(ne, g.life, g.life, this.sel === e.key ? 1 : 0, 0); U.ph.setX(ne, g.seed); ne++; }, broken = (g, sel) => { if (!H || nh >= H.instanceMatrix.count) return; body(g, tq); H.setMatrixAt(nh, this.M); W.st.setXYZW(nh, g.life, 1 - sm(0, .5, g.tau), sel ? 1 : 0, 0); W.ph.setX(nh, g.seed); W.a.setXYZW(nh, g.tau, g.crack, g.open, g.creep); W.b.setXYZW(nh, g.seen, g.light, g.knock, g.seed); nh++; };
    for (const e of this.ent.values()) if (e.egg) { const g = e.egg; if (g.cracked) broken(g, this.sel === e.key); else whole(e, g); const a = Math.max(.75 * (1 - sm(0, 2.2, g.age)), .9 * g.wet) * g.life; if (a > .01) this.soil?.add(g.pos, { rx: g.s * (.62 + .45 * g.wet), lip: .03, a, wet: 1, glow: -1, seed: g.seed, churn: .25 }); }
    this.husks = this.husks.filter(g => { g.step(dt); g.light = Math.max(0, g.light - dt * .05); g.sink = sm(15, 21, g.tau); g.open = Math.min(1.7, g.open + dt * .06); broken(g, false); this.soil?.add(g.pos, { rx: g.s * (1.05 + .1 * g.sink), lip: .04 + .05 * Math.sin(g.sink * 3.1), a: .9 * (1 - sm(19.5, 22.5, g.tau)), wet: 1, glow: -1 + g.sink, seed: g.seed, churn: .25 + g.sink }); return g.tau < 22.5; });
    E.count = ne; E.visible = ne > 0; E.instanceMatrix.needsUpdate = U.st.needsUpdate = U.ph.needsUpdate = true; if (H) { H.count = nh; H.visible = nh > 0; H.instanceMatrix.needsUpdate = W.st.needsUpdate = W.ph.needsUpdate = W.a.needsUpdate = W.b.needsUpdate = true; } this.soil?.end();
    // rings on the floor and signs of life above: the bar is full right after a real step and drains over two silent minutes
    this.marks.begin(); this.bars.begin(); this.zeds?.begin(); for (const e of this.ent.values()) { const s = e.a.status, on = this.sel === e.key; if (e.leaving) continue; if (!e.bug?.visible) { if (on && e.egg) this.marks.add(e.egg.pos, .62 * this.L.egg, 0, 1); continue; } const b = e.bug, r = .82 * b.scale; if (e.asleep && !on && (!e.act || b.act === 'done')) this.zeds?.sleep(b.head, b.scale, still ? 1.4 : t, e.seed); if (on && !(e.act instanceof Die)) this.marks.add(b.pos, r, 0, 1);
      if (RUN(s) && !(e.act instanceof Rise)) this.bars.add(b.pos, (e.act instanceof Hatch ? 1.7 : 1.18) * b.scale + b.o.y, e.a.lastActivityAt ? clamp(1 - (now - e.a.lastActivityAt) / 120000) : 0, 1); } if (this.queen.mood === 'idle' || this.sel === 'queen') this.marks.add(this.queenFoot ||= V(this.queen.pos.x, groundHeight(this.queen.pos.x, this.queen.pos.z), this.queen.pos.z + .5), 3.5, this.queen.mood === 'idle' ? 1 : 0, still ? .8 : .6 + .4 * Math.sin(t * 3)); const qc = this.view?.chat; if (qc && RUN(qc.status)) this.bars.add(this.queenBar ||= V(this.queen.pos.x, 0, this.queen.pos.z), 8.6, qc.lastActivityAt ? clamp(1 - (now - qc.lastActivityAt) / 120000) : 0, 1.5); this.marks.end(); this.bars.end(); this.zeds?.end();
    // the queen looks at whoever moved last
    const w = this.sel && this.ent.get(this.sel) || this.watch, wp = w && this.ent.get(w.key) && this.positionOf(w.key); this.queen.lookAt(wp && (this.sel || still || t - this.gazeT < 12) ? wp : this.queen.mood === 'idle' ? this.camPos : null);
    if (this.layT !== undefined && this.layT < 1) { this.layT += dt * .42; this.sac.userData.bulge(this.layT); } else this.sac.userData.bulge(0);
    this.wave.r += dt * 5.2; this.waveU.uWave.value = this.wave.r; this.waveU.uWaveK.value = still ? 0 : this.wave.k * clamp(1 - this.wave.r / 20); this.conduits.update(still ? 8 : dt, this.energy);
    const step = still ? 8 : dt; this.stations.update(calm, step, still); this.queen.update(t, step, still); this.swarm.update(t, step, still); /* reduced motion: every change lands at once */
  }
}
