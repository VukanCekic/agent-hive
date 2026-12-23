// The big moments of a creature, each a small scene with its own clock: hatching, climbing out of the floor,
// calling when the work is done, lying down, digging itself away, and dying.
// step(dt) moves the scene on and returns true when it is over.
import * as THREE from '../vendor/three.module.min.js';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, bell = (a, b, x) => Math.sin(clamp((x - a) / (b - a)) * Math.PI), TAU = Math.PI * 2, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const AMBER = [.30, .62, .05], V = (x, y, z) => new THREE.Vector3(x, y, z);
const calm = b => { Object.assign(b.o, { y: 0, z: 0, pitch: 0, roll: 0, shake: 0, tuck: 0, curl: 0, legs: null, beat: null, through: 0, pit: null }); b.act = null; b.rate = 0; b.holds = null; b.soak = 0; b.shade = 1; };
class Act { constructor(H, e) { this.H = H; this.e = e; this.t = 0; this.p = 0; } step(dt) { this.p = this.t; this.t += dt; return this.play(this.t, dt, this.e.bug); } hit(at) { return this.p < at && this.t >= at; } end() { if (this.e.bug) calm(this.e.bug); } }

/** An egg: how it sways, cracks and empties. Lives on as a husk after its creature has left. */
export class Egg {
  constructor(pos, s, seed) { this.pos = pos; this.s = s; this.seed = seed; this.turn = -1.25 + (seed * 3.7 % 1) * .9; /* the first crack faces the viewer */ this.age = 0; this.tau = 0; this.open = 0; this.crack = 0; this.want = 0; this.creep = 0; this.seen = 1; this.light = 1; this.knock = 0; this.sway = [0, 0, 0, 0]; this.sink = 0; this.swell = 1; this.cracked = false; this.life = 1; this.wet = 0; }
  bump(a, k) { this.sway[2] += Math.sin(a) * k; this.sway[3] += Math.cos(a) * k; this.knock = Math.min(1, this.knock + k * .5); }
  step(dt) { this.age += dt; if (this.cracked) this.tau += dt; const w = this.sway; for (const i of [0, 1]) { w[i + 2] += (-150 * w[i] - 8.5 * w[i + 2]) * dt; w[i] += w[i + 2] * dt; } this.crack += (this.want - this.crack) * Math.min(1, dt * 11); this.knock = Math.max(0, this.knock - dt * 4.5); }
  get grown() { const t = clamp(this.age / 1.5); return 1 + 2.1 * Math.pow(t - 1, 3) + 1.1 * Math.pow(t - 1, 2); }
  get reach() { return .42 * this.s; }
}

const TURN = .95, LEAP = 9.15; // how far it turns on the rim, and when it jumps
const KNOCKS = [[.7, .10], [1.5, .22], [2.15, .37], [2.7, .52], [3.15, .67], [3.55, .81], [3.9, .92], [4.25, 1.02]];
/** The shape inside creeps round and knocks; every knock drives the crack further round the shell. The top falls away,
 *  the newborn pulls itself up, walks once round the rim, shakes itself dry, and jumps down. */
export class Hatch extends Act {
  constructor(H, e, land) { super(H, e); const g = this.g = e.egg, b = e.bug; this.land = land; this.dir = Math.atan2(land.x - g.pos.x, land.z - g.pos.z); this.side = e.seed > 5 ? 1 : -1; this.baby = e.full * .46; g.cracked = true; b.visible = false; H.swarm.dirty = true; b.scale = this.baby; b.pos.copy(g.pos); b.yaw = this.dir - this.side * TURN; b.wet = 1; b.holds = [null, null, null, null, null, null]; b.o.tuck = 1; b.act = 'inside'; b.shade = 0; }
  play(t, dt, b) {
    const { H, g, baby } = this, s = g.s * g.swell;
    g.swell = 1 + .13 * sm(0, 3.6, t); g.creep = TAU * 1.12 * (sm(.3, 1.5, t) * .22 + sm(1.6, 2.7, t) * .34 + sm(2.75, 4.2, t) * .44); g.seen = 1 - sm(3.5, 4.2, t); g.open = sm(3.8, 5.2, t) * .85 + sm(LEAP - .15, LEAP + .45, t) * .4; g.light = 1 - .62 * sm(5.2, 9.5, t); g.wet = sm(1.4, 5, t);
    KNOCKS.forEach(([at, c], i) => { if (this.hit(at)) { g.want = c; const a = g.creep + g.turn; g.bump(a, .9 + i * .16); H.bursts?.fire(V(g.pos.x + Math.sin(a) * .3 * s, g.pos.y + .55 * s, g.pos.z + Math.cos(a) * .3 * s), 3 + i, .55, AMBER, .5); if (i > 4) H.clods?.fire(V(g.pos.x, g.pos.y + .7 * s, g.pos.z), 3, .8, 1); } });
    if (t < 3.6) return false; if (!b.visible) { b.visible = true; H.swarm.dirty = true; b.plant(); }
    // up and out: three pulls with a breath between them
    const u = .36 * sm(4.7, 5.35, t) + .32 * sm(5.75, 6.35, t) + .32 * sm(6.7, 7.4, t), top = H.rim(g, 0).top, y0 = g.pos.y + .50 * s, y1 = g.pos.y + top + .29 * baby, go = LEAP, fly = .62;
    if (t < go) {
      b.pos.x = g.pos.x; b.pos.z = g.pos.z; b.act = u < .05 ? 'inside' : u < .985 ? 'climbing' : t > LEAP - .5 ? 'crouch' : 'looking'; b.rate = 5; b.o.pitch = -1.28 * (1 - sm(.42, 1, u)) + (u > .05 && u < .98 ? .10 * Math.sin(t * 7) * bell(4.7, 7.4, t) : 0); b.pos.y = y0 + (y1 - y0) * u + baby * (.42 * (1 - Math.cos(b.o.pitch)) * 0) - .42 * baby + .15 * baby * sm(.0, .4, u) * (1 - u) - (t > LEAP - .5 ? .05 * baby * sm(LEAP - .5, LEAP - .15, t) : 0);
      b.yaw = this.dir - this.side * TURN * (1 - sm(7.3, 8.15, t)); b.o.shake = bell(LEAP - 1.2, LEAP - .45, t) * .9; if (t > LEAP - 1.15 && t < LEAP - .55 && Math.random() < dt * 26) H.bursts?.fire(b.pos.clone().setY(b.pos.y + .5 * baby), 2, 1.3, AMBER, .5); b.wet = 1 - .45 * sm(LEAP - 1.15, LEAP - .45, t); if (this.hit(5.0) || this.hit(5.95) || this.hit(6.9)) g.bump(b.yaw, .7);
      H.swarm.legs.forEach((L, i) => { const row = i % 3, on = u > [.12, .55, .86][row]; if (!on) { b.holds[i] = null; return; } const r = H.rim(g, b.yaw + Math.atan2(L.f.x, L.f.z * .9)); b.holds[i] = [g.pos.x + Math.sin(r.a) * r.r, g.pos.y + r.y + .01, g.pos.z + Math.cos(r.a) * r.r]; }); b.o.tuck = 0; b.o.curl = .95 * (1 - sm(.30, .85, u)); b.scale = baby * (.80 + .20 * sm(.1, .8, u)); return false;
    }
    if (b.holds) { b.holds = null; b.o.curl = 0; b.scale = baby; this.from = b.pos.clone(); g.bump(this.dir + Math.PI, 1.5); b.act = 'flying'; b.rate = 12; }
    const f = clamp((t - go) / fly), L = this.land, gy = H.space.high(L.x, L.z); if (f < 1) { b.pos.x = this.from.x + (L.x - this.from.x) * f; b.pos.z = this.from.z + (L.z - this.from.z) * f; const y = this.from.y + (gy - this.from.y) * f + 4 * .34 * f * (1 - f); b.o.y = Math.max(.03, y - H.space.high(b.pos.x, b.pos.z)); b.o.pitch = -.30 + .62 * f; b.shade = f; return false; }
    if (this.hit(go + fly) || !this.down) { this.down = true; b.o.y = 0; b.o.pitch = 0; b.shade = 1; b.plant(); b.p.low = .26; b.act = 'looking'; b.rate = 4; H.clods?.fire(V(L.x, gy + .04, L.z), 10, .9, .7); this.e.eggT = 0; H.husks.push(g); this.e.egg = null; }
    return t > go + fly + .75;
  }
  end() { super.end(); const e = this.e; if (e.egg) { H_drop(this.H, e); } }
}
const H_drop = (H, e) => { H.husks.push(e.egg); e.egg = null; e.eggT = 0; e.bug.visible = true; H.swarm.dirty = true; };

/** the way a body slides into its hole: along its own back, d body sizes deep */
const slide = (b, S, d) => { b.o.z = Math.cos(b.o.pitch) * d * S; b.o.y = -Math.sin(b.o.pitch) * d * S; };
/** strokes: how far the digging has come at u, stroke by stroke. k: strokes done, i: which one, g: 0..1 in steps */
const strokes = (u, a, z, n) => { const k = clamp((u - a) / (z - a)) * n, i = Math.min(n - 1, Math.floor(k)); return { k, i, f: k - i, g: Math.min(1, (i + sm(.40, .85, k - i)) / n) }; };
/** Up out of the floor. The ground trembles; claws break it from below, stroke by stroke, and the hole grows; the head comes out
 *  and looks round; then three pulls, with a pair of legs set on the rim after each; it steps clear, comes down level and shakes. */
export class Rise extends Act {
  constructor(H, e, T = 6.4) { super(H, e); this.T = T; this.n = T < 4 ? 3 : 5; const b = e.bug; this.S = e.full; b.scale = this.S; b.act = 'breaking'; b.p.armFold = .05; b.p.armUp = .55; b.shade = 0; this.place(b, 0, -1.08, 0); b.o.legs = [1, 1, 1]; b.o.through = 1; }
  /** e: how far along its back the middle of the body is above the hole, land: 0 upright in the hole .. 1 standing */
  place(b, u, e, land) { const P = 1.05, p = P * (1 - land), z = -.50 + e * Math.cos(P), y = e * Math.sin(P); b.o.pitch = -p; b.o.z = z * (1 - land) * this.S; b.o.y = (y - .42) * (land > 0 ? Math.sin(p) / Math.sin(P) : 1) * this.S; }
  play(t, dt, b) {
    const u = t / this.T, S = this.S, o = b.o, H = this.H, d = strokes(u, .08, .40, this.n), sx = Math.sin(b.yaw), cx = Math.cos(b.yaw), hole = (y, q = 0) => V(b.pos.x - sx * .50 * S + cx * q * S, b.pos.y + y, b.pos.z - cx * .50 * S - sx * q * S), land = sm(.81, .94, u), shut = sm(.85, .985, u);
    this.place(b, u, -1.08 + .20 * sm(.08, .14, u) + .40 * d.g + .05 * bell(.42, .52, u) + .33 * sm(.52, .60, u) + .55 * sm(.63, .72, u) + .55 * sm(.74, .83, u), land); b.act = u < .42 ? 'breaking' : u < .50 ? 'looking' : u < .84 ? 'climbing' : 'looking'; b.rate = 6; o.beat = d.k * Math.PI;
    o.legs = [1 - sm(.53, .61, u), 1 - sm(.65, .73, u), 1 - sm(.77, .85, u)]; o.through = 1 - sm(.80, .92, u); o.shake = bell(.92, 1, u) * .6; b.shade = sm(.7, .95, u); b.soak = 1 - sm(.62, .9, u); b.soakTop = b.pos.y - .06 * S;
    if (u < .08 && Math.random() < dt * 16) H.clods?.fire(hole(.03, (Math.random() - .5) * .6), 1, .7, 0, null, 1.6); if (u < .40 && d.f > .5 && this.last !== d.i && u > .08) { this.last = d.i; H.clods?.fire(hole(.06, d.i % 2 ? .15 : -.15), 14, 1.2, 0, null, 2.2); } for (const at of [.53, .65, .76]) if (this.hit(at * this.T)) H.clods?.fire(hole(.08), 8, 1, 0, null, 2);
    if (u > .92 && u < .985 && Math.random() < dt * 30) H.clods?.fire(V(b.pos.x, b.pos.y + .45 * S, b.pos.z), 2, .9, 0, null, 1.4);
    H.hole(this.e, S, -.50, { open: (.42 * sm(.08, .15, u) + .58 * d.g) * (1 - shut), deep: .10 + .35 * sm(.08, .15, u) + 1.10 * d.g, lean: -.42 * d.g, mound: .09 * sm(0, .07, u) * (1 - d.g) + .06 * bell(.85, 1.02, u), lip: .11 * d.g * (1 - .8 * shut), a: sm(0, .05, u) * (1 - sm(.95, 1, u)) }); return u >= 1;
  }
}
/** Down into the floor. It lowers its head, digs with one claw after the other and throws the earth out behind; every
 *  stroke makes the hole wider and deeper, the feet step back to the rim. Then it goes in head first and the hole falls in. */
export class Dig extends Act {
  constructor(H, e, pace = 1) { super(H, e); this.T = 7.2 / pace; this.S = e.bug.scale; this.n = pace > 3 ? 2 : pace > 1.5 ? 5 : 9; }
  play(t, dt, b) {
    const u = t / this.T, S = this.S, o = b.o, H = this.H, a = .09, z = .60, d = strokes(u, a, z, this.n), g = d.g, sx = Math.sin(b.yaw), cx = Math.cos(b.yaw); b.act = 'digging'; b.rate = 6; o.beat = d.k * Math.PI;
    if (u > a && u < z && d.f > .55 && this.last !== d.i) { this.last = d.i; const sd = d.i % 2 ? 1 : -1; H.clods?.fire(V(b.pos.x + (sx * .30 + cx * .12 * sd) * S, b.pos.y + .10, b.pos.z + (cx * .30 - sx * .12 * sd) * S), 18, 1.7, 0, b.yaw + Math.PI - sd * .6, 2.6); }
    const jolt = u < z ? bell(.45, .95, d.f) * sm(a, a + .03, u) : 0, dive = sm(z, z + .15, u), s = .40 * sm(z + .06, z + .15, u) + .50 * sm(z + .16, z + .24, u) + 1.15 * sm(z + .25, z + .36, u);
    o.pitch = .10 * sm(0, a, u) + .36 * g * (1 - dive) + .04 * jolt + 1.12 * dive; slide(b, S, s); o.y -= .05 * S * (g + jolt * .4) * (1 - dive); o.through = sm(z + .02, z + .10, u); o.legs = [sm(z + .02, z + .09, u), sm(z + .08, z + .16, u), sm(z + .15, z + .23, u)]; o.shake = .07 * bell(z + .06, z + .36, u) * Math.abs(Math.sin(t * 9));
    b.shade = 1 - sm(z, z + .25, u); b.soak = sm(.25, .55, u); b.soakTop = b.pos.y - .06 * S; if (u > z + .365 && b.visible) { b.visible = false; H.swarm.dirty = true; }
    if (u > z + .02 && u < z + .34 && Math.random() < dt * 40) H.clods?.fire(V(b.pos.x + sx * .1 * S, b.pos.y + .08, b.pos.z + cx * .1 * S), 3, 1.5, 0, b.yaw + Math.PI, 2.3); const shut = sm(z + .335, .985, u); if (this.hit((z + .35) * this.T)) H.clods?.fire(V(b.pos.x + sx * .30 * S, b.pos.y + .05, b.pos.z + cx * .30 * S), 16, .9, 0, null, 2.8);
    H.hole(this.e, S, .30, { open: (.50 * sm(0, .10, g) + .50 * g) * (1 - shut), deep: .05 + 1.45 * Math.pow(g, 1.3), lean: .45 * g, mound: .10 * shut * (1 - sm(.95, 1, u)), lip: .13 * g * (1 - .75 * shut), a: sm(a, a + .06, u) * (1 - sm(.93, 1, u)) }); return u >= 1;
  }
}
/** The work is done: it rears up and calls, and its result runs home to the queen as a light in the vein. */
export class Call extends Act { play(t, dt, b) { b.act = 'calling'; b.rate = 3.4; if (this.hit(.5)) { this.H.conduits.home(this.e.a.track); this.H.stations.hit(this.e.a.track); b.hit = 1; } b.o.shake = bell(.5, 1.5, t) * .10; return t > 2.0; } }
/** Turns round once like a dog in its bed, folds its legs, puts its head down. */
export class Bed extends Act {
  constructor(H, e, tight) { super(H, e); const d = wrap(e.seat.yaw - e.bug.yaw); this.from = e.bug.yaw; this.by = tight ? d : d + (d > 0 ? 1 : -1) * TAU * (Math.abs(d) > 2.2 ? 0 : 1); this.T = Math.max(.6, Math.abs(this.by) / 1.75); }
  play(t, dt, b) { if (t < this.T) { const y = this.from + this.by * sm(-.08, 1.02, t / this.T); if (this.H.worse(this.e, this.H.feel(this.e), b.pos.x, b.pos.z, y)) { if ((this.held = (this.held || 0) + dt) > 2.5) this.T = this.t; /* no room to turn: it lies down as it stands */ else this.t -= dt; b.act = 'looking'; return false; } b.yaw = y; this.H.moved(this.e); b.act = 'walking'; b.rate = 4; return false; } b.act = t < this.T + 1.5 ? 'drowsy' : 'done'; b.rate = 1.9; return t > this.T + 3.2; }
}

/** Hurt, it staggers, its legs give way, it falls on its side and draws them in. Then the floor opens under it,
 *  creeps up over the body, takes it down in slow swallows, and closes. */
export class Die extends Act {
  constructor(H, e) { super(H, e); const b = e.bug; this.S = b.scale; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), R = k => H.space.dist(b.pos.x + c * k * b.scale, b.pos.z - s * k * b.scale); this.side = R(.7) > R(-.7) ? -1 : 1; b.moving = false; }
  play(t, dt, b) {
    const S = this.S, H = this.H, o = b.o; b.rate = 3; b.act = t < .7 ? 'hurt' : t < 1.55 ? 'dying' : t < 2.1 ? 'hurt' : t < 3.0 ? 'dying' : 'dead'; if (t > 1.5 && t < 2.1) b.rate = 2;
    o.shake = .8 * Math.exp(-t * 5) + .05 * bell(1.5, 2.3, t); const fall = clamp((t - 2.55) / .62); o.roll = Math.sin(t * 3.0) * .13 * bell(.3, 2.7, t) + this.side * (.66 * fall * fall + (t > 3.17 ? .07 * Math.sin((t - 3.17) * 11) * Math.exp(-(t - 3.17) * 6) : 0)); o.pitch = -.08 * bell(0, .8, t) + .05 * fall;
    if (this.hit(3.15)) { H.clods?.fire(V(b.pos.x, b.pos.y + .05, b.pos.z), 14, .8, 1); H.pulse(.35); } o.tuck = sm(3.1, 5.0, t); o.curl = sm(3.3, 5.6, t);
    const w = clamp((t - 7.9) / 3.5), down = clamp(sm(0, 1, w)), wide = sm(4.2, 6.8, t); o.y = -1.02 * S * down; b.shade = 1 - sm(7.5, 9.5, t); b.soak = sm(4.4, 5.2, t); b.soakTop = b.pos.y + S * (-.06 + 1.02 * sm(4.7, 7.9, t)) * (1 - .9 * down);
    H.soil?.add(b.pos, { rx: S * (.55 + .55 * wide) * (1 - .2 * sm(11, 12.4, t)), rz: S * (.65 + .68 * wide) * (1 - .2 * sm(11, 12.4, t)), yaw: b.yaw, lip: S * .05 * wide * (1 - sm(8, 11.5, t)), mound: S * (.20 * sm(5.6, 9.4, t) * (1 - sm(9.8, 12.3, t))), a: sm(4.0, 5.2, t) * (1 - sm(11.4, 12.6, t)), wet: 1, glow: .9 * bell(5, 11.8, t), seed: this.e.seed, churn: wide * (1 - sm(10.8, 12.2, t)) });
    if (t > 11.45 && b.visible) { b.visible = false; H.swarm.dirty = true; } if (this.hit(11.4)) H.pulse(.5); return t > 12.6;
  }
}
/** An agent that failed before it hatched: the light goes out and the floor takes the egg back. */
export class Wither extends Act { play(t, dt) { const g = this.e.egg; if (!g) return true; g.life = 1 - sm(0, 1.6, t); g.sink = sm(2.0, 6.5, t); this.H.soil?.add(g.pos, { rx: g.s * (.5 + .4 * sm(1, 3, t)), lip: .05 * g.s, a: sm(1, 2.4, t) * (1 - sm(6.2, 7.4, t)), wet: 1, glow: .5 * bell(1, 7, t), seed: g.seed, churn: .7 }); return t > 7.4; } end() { this.e.egg = null; this.e.eggT = 0; } }
