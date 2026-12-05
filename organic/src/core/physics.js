// 2D rod-network physics using XPBD with small steps
// (Macklin et al. 2019, "Small Steps in Physics Simulation"; Mueller et al. 2020 for contacts/friction).
// Each rod has a stretch constraint; each joint has angle constraints between neighbouring rods,
// which is what makes the network a stiff-but-springy frame instead of a floppy linkage.
// Load in a rod = axial stress + bending stress, read from the constraint multipliers.

export const PHYS_DEFAULTS = {
  g: 9.8,
  dt: 1 / 60,
  substeps: 48,
  E: 4e6,            // stretch stiffness per unit thickness
  bendE: 1.2e6,      // bending stiffness (scaled by t^3); low enough that strands visibly flex and share load
  density: 1.0,
  boulderMassRatio: 1.0, // boulder mass relative to the whole structure
  damping: 1.2,      // velocity damping per second
  friction: 1.2,
  creakTime: 0.35,   // seconds a rod may stay overloaded before it snaps
  utilSmooth: 0.25,  // per-step smoothing of displayed/used load
  creakSoften: 1.5,  // how much softer a creaking rod gets
  debrisLife: 3.0,   // seconds before broken pieces fade out
};

const TAU = Math.PI * 2;
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

// The flat ground (y < 0) as a solid box. Scenes add cliffs, walls and ceilings as more boxes.
export const FLOOR = [{ x0: -1e3, x1: 1e3, y0: -1e3, y1: 0 }];

export class World {
  constructor(build, boulder, params = {}, terrain = FLOOR) {
    this.terrain = terrain;
    this.p = { ...PHYS_DEFAULTS, ...params };
    const P = this.p;
    this.parts = build.particles.map((q) => ({ x: q.x, y: q.y, px: q.x, py: q.y, vx: 0, vy: 0, m: 0, w: 0, anchor: q.anchor, debris: false }));
    this.rods = build.rods.map((r, i) => {
      const a = this.parts[r.a], b = this.parts[r.b];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      return { id: i, a: r.a, b: r.b, L, t: r.t, branch: r.branch, hidden: !!r.hidden, mass: r.hidden ? 0 : P.density * L * r.t, alive: true, debris: false, debrisAge: 0,
        lam: 0, axial: 0, mA: 0, mB: 0, util: 0, utilS: 0, sA: 0, sB: 0, share: 0, shareS: 0, creak: 0, strength: 1 };
    });
    this.branches = build.branches.map((b) => ({ ...b, removed: false, mass: 0 }));
    for (const r of this.rods) { this.parts[r.a].m += r.mass / 2; this.parts[r.b].m += r.mass / 2; if (r.branch >= 0) this.branches[r.branch].mass += r.mass; }
    for (const q of this.parts) q.w = q.anchor || q.m === 0 ? 0 : 1 / q.m;
    this.totalMass = this.rods.reduce((s, r) => s + r.mass, 0);
    this.buildAngles();
    const bm = this.totalMass * P.boulderMassRatio;
    this.boulder = { x: boulder.x, y: boulder.y, px: boulder.x, py: boulder.y, vx: 0, vy: 0, r: boulder.r, m: bm, w: 1 / bm, rot: 0, contact: 0, lastContactStep: 0, held: false };
    this.step = 0;
    this.sigma = 1; // strength scale, set by calibration
    this.events = []; // {type, ...} drained by renderer
    this.breakEnabled = true;
    this.removedMass = 0;
  }

  buildAngles() {
    const inc = this.parts.map(() => []);
    this.rods.forEach((r) => { if (r.alive) { inc[r.a].push(r.id); inc[r.b].push(r.id); } });
    this.angles = [];
    this.inc = inc;
    inc.forEach((list, j) => {
      if (list.length < 2) return;
      const pj = this.parts[j];
      const items = list.map((ri) => { const r = this.rods[ri]; const o = r.a === j ? r.b : r.a; const q = this.parts[o]; return { ri, o, ang: Math.atan2(q.y - pj.y, q.x - pj.x) }; });
      items.sort((u, v) => u.ang - v.ang);
      // skip the largest angular gap, constrain the remaining consecutive pairs
      let gapI = 0, gap = -1;
      for (let k = 0; k < items.length; k++) {
        const nx = items[(k + 1) % items.length];
        let d = nx.ang - items[k].ang; if (k === items.length - 1) d += TAU;
        if (d > gap) { gap = d; gapI = k; }
      }
      for (let s = 1; s < items.length; s++) {
        const u = items[(gapI + s) % items.length], v = items[(gapI + s + 1) % items.length];
        this.angles.push({ j, a: u.o, b: v.o, ra: u.ri, rb: v.ri, rest: wrap(u.ang - v.ang), lam: 0, alive: true });
      }
    });
  }

  rodComp(r) {
    const soft = 1 + this.p.creakSoften * Math.min(1, r.creak / this.creakSteps());
    return (r.L / (this.p.E * r.t)) * soft;
  }
  angleComp(c) {
    const ra = this.rods[c.ra], rb = this.rods[c.rb];
    const t = ra.hidden ? rb.t : rb.hidden ? ra.t : Math.min(ra.t, rb.t), L = 0.5 * (ra.L + rb.L);
    const soft = 1 + this.p.creakSoften * Math.min(1, Math.max(ra.creak, rb.creak) / this.creakSteps());
    return (L / (this.p.bendE * t * t * t)) * soft;
  }
  creakSteps() { return Math.max(1, Math.round(this.p.creakTime / this.p.dt)); }

  // ---- one fixed frame ----
  tick() {
    const P = this.p, n = P.substeps, h = P.dt / n;
    for (const r of this.rods) { r.axial = 0; r.mA = 0; r.mB = 0; r.sA = 0; r.sB = 0; }
    for (let s = 0; s < n; s++) this.substep(h, s === n - 1);
    this.step++;
    this.afterTick();
  }

  substep(h, last) {
    const P = this.p, g = P.g, parts = this.parts, B = this.boulder;
    const damp = Math.max(0, 1 - P.damping * h);
    for (const q of parts) {
      q.px = q.x; q.py = q.y;
      if (q.w === 0) continue;
      q.vy -= g * h; q.vx *= damp; q.vy *= damp;
      q.x += q.vx * h; q.y += q.vy * h;
    }
    B.px = B.x; B.py = B.y;
    if (!B.held) { B.vy -= g * h; B.vx *= damp; B.vy *= damp; B.x += B.vx * h; B.y += B.vy * h; }
    const h2 = h * h;
    // stretch
    for (const r of this.rods) {
      if (!r.alive) continue;
      const a = parts[r.a], b = parts[r.b];
      const wsum = a.w + b.w; if (wsum === 0) continue;
      let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 1e-9; dx /= d; dy /= d;
      const C = d - r.L;
      const at = this.rodComp(r) / h2;
      const dl = -C / (wsum + at);
      a.x -= a.w * dl * dx; a.y -= a.w * dl * dy;
      b.x += b.w * dl * dx; b.y += b.w * dl * dy;
      if (last) r.axial = dl / h2; // >0 compression-ish sign not needed; magnitude used
    }
    // bending
    for (const c of this.angles) {
      if (!c.alive) continue;
      const RA = this.rods[c.ra], RB = this.rods[c.rb];
      if (!RA.alive || !RB.alive) { c.alive = false; continue; }
      const j = parts[c.j], a = parts[RA.a === c.j ? RA.b : RA.a], b = parts[RB.a === c.j ? RB.b : RB.a];
      const ax = a.x - j.x, ay = a.y - j.y, bx = b.x - j.x, by = b.y - j.y;
      const la = ax * ax + ay * ay, lb = bx * bx + by * by; if (la < 1e-12 || lb < 1e-12) continue;
      const C = wrap(Math.atan2(ay, ax) - Math.atan2(by, bx) - c.rest);
      const gax = -ay / la, gay = ax / la; // d(phiA)/d(a)
      const gbx = by / lb, gby = -bx / lb;  // -d(phiB)/d(b)
      const gjx = -gax - gbx, gjy = -gay - gby;
      const wsum = a.w * (gax * gax + gay * gay) + b.w * (gbx * gbx + gby * gby) + j.w * (gjx * gjx + gjy * gjy);
      if (wsum === 0) continue;
      const at = this.angleComp(c) / h2;
      const dl = -C / (wsum + at);
      a.x += a.w * dl * gax; a.y += a.w * dl * gay;
      b.x += b.w * dl * gbx; b.y += b.w * dl * gby;
      j.x += j.w * dl * gjx; j.y += j.w * dl * gjy;
      if (last) {
        const M = Math.abs(dl / h2);
        const ra = this.rods[c.ra], rb = this.rods[c.rb];
        if (ra.a === c.j) ra.mA += M; else ra.mB += M;
        if (rb.a === c.j) rb.mA += M; else rb.mB += M;
        // the same twist with its direction: the joint turns one rod one way and its neighbour the other way
        const Ms = dl / h2;
        if (ra.a === c.j) ra.sA += Ms; else ra.sB += Ms;
        if (rb.a === c.j) rb.sA -= Ms; else rb.sB -= Ms;
      }
    }
    // boulder vs structure rods
    let touching = false;
    if (!B.held) for (const r of this.rods) {
      if (!r.alive || r.debris || r.hidden) continue;
      const a = parts[r.a], b = parts[r.b];
      const ex = b.x - a.x, ey = b.y - a.y; const l2 = ex * ex + ey * ey || 1e-9;
      let s = ((B.x - a.x) * ex + (B.y - a.y) * ey) / l2; s = s < 0 ? 0 : s > 1 ? 1 : s;
      const cx = a.x + ex * s, cy = a.y + ey * s;
      let nx = B.x - cx, ny = B.y - cy; const d = Math.hypot(nx, ny);
      const rad = B.r + r.t * 0.5;
      if (d >= rad || d < 1e-9) continue;
      nx /= d; ny /= d; touching = true;
      const C = d - rad;
      const wa = a.w * (1 - s) * (1 - s), wb = b.w * s * s, wsum = B.w + wa + wb;
      const dl = -C / wsum;
      B.x += B.w * dl * nx; B.y += B.w * dl * ny;
      a.x -= a.w * (1 - s) * dl * nx; a.y -= a.w * (1 - s) * dl * ny;
      b.x -= b.w * s * dl * nx; b.y -= b.w * s * dl * ny;
      // static/dynamic friction on the tangential slip during this substep
      const rvx = (B.x - B.px) - ((1 - s) * (a.x - a.px) + s * (b.x - b.px));
      const rvy = (B.y - B.py) - ((1 - s) * (a.y - a.py) + s * (b.y - b.py));
      const tn = rvx * -ny + rvy * nx; // tangential slip
      const maxF = P.friction * Math.abs(dl);
      const corr = Math.abs(tn) < maxF ? tn : Math.sign(tn) * maxF;
      const dt2 = -corr / wsum, tx = -ny, ty = nx;
      B.x += B.w * dt2 * tx; B.y += B.w * dt2 * ty;
      a.x -= a.w * (1 - s) * dt2 * tx; a.y -= a.w * (1 - s) * dt2 * ty;
      b.x -= b.w * s * dt2 * tx; b.y -= b.w * s * dt2 * ty;
    }
    if (touching) B.lastContactStep = this.step;
    // solid terrain: push pieces out along the shortest way, and let them barely slide along the surface
    for (const T of this.terrain) {
      for (const q of parts) {
        if (q.w === 0 || q.x <= T.x0 || q.x >= T.x1 || q.y <= T.y0 || q.y >= T.y1) continue;
        const dl = q.x - T.x0, dr = T.x1 - q.x, db = q.y - T.y0, dt = T.y1 - q.y, m = Math.min(dl, dr, db, dt);
        if (m === dt) { q.y = T.y1; q.x -= (q.x - q.px) * 0.8; }
        else if (m === db) { q.y = T.y0; q.x -= (q.x - q.px) * 0.8; }
        else if (m === dl) { q.x = T.x0; q.y -= (q.y - q.py) * 0.8; }
        else { q.x = T.x1; q.y -= (q.y - q.py) * 0.8; }
      }
      // the stone touching any rock means the structure failed to hold it
      const cx = Math.max(T.x0, Math.min(T.x1, B.x)), cy = Math.max(T.y0, Math.min(T.y1, B.y));
      const ex = B.x - cx, ey = B.y - cy, d = Math.hypot(ex, ey);
      if (d < B.r) {
        if (d > 1e-9) { B.x = cx + (ex / d) * B.r; B.y = cy + (ey / d) * B.r; } else B.y = T.y1 + B.r;
        B.x -= (B.x - B.px) * 0.5; B.grounded = true;
      }
    }
    // velocities
    const ih = 1 / h;
    for (const q of parts) { if (q.w === 0) continue; q.vx = (q.x - q.px) * ih; q.vy = (q.y - q.py) * ih; }
    if (!B.held) { B.vx = (B.x - B.px) * ih; B.vy = (B.y - B.py) * ih; B.rot -= (B.x - B.px) / B.r; }
  }

  // ---- loads, creaking and breaking ----
  // util  = how close a rod is to breaking (stress / strength; 1 = breaks)
  // share = how much of the stone's weight passes through it (force carried / stone weight; 1 = all of it)
  afterTick() {
    const P = this.p;
    const W = this.boulder.m * P.g || 1;
    for (const r of this.rods) {
      if (!r.alive) continue;
      if (r.hidden) continue;
      if (r.debris) { r.debrisAge += P.dt; if (r.debrisAge > P.debrisLife) r.alive = false; continue; }
      const t = r.t;
      const stress = Math.abs(r.axial) / t + 6 * Math.max(r.mA, r.mB) / (t * t);
      r.util = stress / (this.sigma * r.strength);
      r.utilS += (r.util - r.utilS) * P.utilSmooth;
      // sideways force from bending: what is left after the twists at the two ends cancel, over the length
      r.share = Math.hypot(r.axial, (r.sA + r.sB) / Math.max(r.L, 0.3)) / W;
      r.shareS += (r.share - r.shareS) * P.utilSmooth;
    }
    if (!this.breakEnabled) return;
    const cs = this.creakSteps();
    const snaps = [];
    for (const r of this.rods) {
      if (!r.alive || r.debris || r.hidden) continue;
      if (r.utilS > 1) { if (r.creak === 0) this.events.push({ type: 'creak', rod: r.id }); r.creak++; if (r.creak >= cs) snaps.push(r); }
      else if (r.creak > 0) r.creak = Math.max(0, r.creak - 2);
    }
    if (snaps.length) {
      // the worst one goes first; others re-evaluate next frame
      snaps.sort((u, v) => v.utilS - u.utilS);
      const r = snaps[0];
      const end = r.mA >= r.mB ? r.a : r.b;
      this.sever(r.id, end, 'snap');
      this.updateConnectivity();
    }
  }

  // Detach rod `ri` from particle `j` by giving the rod its own copy of that particle.
  sever(ri, j, cause) {
    const r = this.rods[ri]; if (!r.alive) return;
    const q = this.parts[j];
    if (!(r.a === j || r.b === j)) return;
    const half = r.mass / 2;
    const np = { x: q.x, y: q.y, px: q.px, py: q.py, vx: q.vx, vy: q.vy, m: half, w: 1 / half, anchor: false, debris: false };
    const ni = this.parts.length; this.parts.push(np);
    q.m -= half; if (!q.anchor) q.w = q.m > 1e-9 ? 1 / q.m : 0;
    if (r.a === j) { r.a = ni; r.brokenA = true; } else { r.b = ni; r.brokenB = true; }
    r.creak = 0;
    // a wound on what stays behind, unless the joint has nothing left on it
    const ang = Math.atan2(this.parts[r.a === ni ? r.b : r.a].y - q.y, this.parts[r.a === ni ? r.b : r.a].x - q.x);
    (this.scars ||= []).push({ j, ang, t: r.t });
    for (const c of this.angles) if (c.alive && c.j === j && (c.ra === ri || c.rb === ri)) c.alive = false;
    // a joint that lost a constraint between two remaining rods: rebuild that joint's constraints
    this.rebuildJoint(j);
    this.events.push({ type: cause, rod: ri, x: q.x, y: q.y, t: r.t });
  }

  rebuildJoint(j) {
    const keep = this.angles.filter((c) => c.alive && c.j === j);
    const list = this.rods.filter((r) => r.alive && (r.a === j || r.b === j)).map((r) => r.id);
    if (list.length < 2) return;
    // already fully constrained?
    if (keep.length >= list.length - 1) return;
    for (const c of keep) c.alive = false;
    const pj = this.parts[j];
    const items = list.map((ri) => { const r = this.rods[ri]; const o = r.a === j ? r.b : r.a; const q = this.parts[o]; return { ri, o, ang: Math.atan2(q.y - pj.y, q.x - pj.x) }; });
    items.sort((u, v) => u.ang - v.ang);
    let gapI = 0, gap = -1;
    for (let k = 0; k < items.length; k++) { let d = items[(k + 1) % items.length].ang - items[k].ang; if (k === items.length - 1) d += TAU; if (d > gap) { gap = d; gapI = k; } }
    // rest angles: keep the angles they were built with where possible, otherwise current
    for (let s = 1; s < items.length; s++) {
      const u = items[(gapI + s) % items.length], v = items[(gapI + s + 1) % items.length];
      const old = keep.find((c) => (c.ra === u.ri && c.rb === v.ri));
      this.angles.push({ j, a: u.o, b: v.o, ra: u.ri, rb: v.ri, rest: old ? old.rest : wrap(u.ang - v.ang), lam: 0, alive: true });
    }
  }

  // Player cut: remove a whole branch (free it at both ends).
  cutBranch(bi) {
    const br = this.branches[bi]; if (!br || br.removed) return false;
    const rods = br.rods.map((i) => this.rods[i]).filter((r) => r.alive && !r.debris);
    if (!rods.length) return false;
    const first = rods[0], lastR = rods[rods.length - 1];
    const [e0, e1] = br.ends;
    if (first.a === e0 || first.b === e0) this.sever(first.id, e0, 'cut');
    if (lastR.a === e1 || lastR.b === e1) this.sever(lastR.id, e1, 'cut');
    this.updateConnectivity();
    return true;
  }

  updateConnectivity() {
    const parts = this.parts;
    const adj = parts.map(() => []);
    for (const r of this.rods) if (r.alive && !r.debris) { adj[r.a].push(r.b); adj[r.b].push(r.a); }
    const seen = new Uint8Array(parts.length); const st = [];
    parts.forEach((q, i) => { if (q.anchor) { seen[i] = 1; st.push(i); } });
    while (st.length) { const i = st.pop(); for (const j of adj[i]) if (!seen[j]) { seen[j] = 1; st.push(j); } }
    let newly = 0;
    for (const r of this.rods) {
      if (!r.alive || r.debris) continue;
      if (!seen[r.a] && !seen[r.b]) { r.debris = true; r.debrisAge = 0; this.removedMass += r.mass; newly++; parts[r.a].debris = parts[r.b].debris = true; }
    }
    for (const br of this.branches) if (!br.removed && br.rods.every((i) => this.rods[i].debris || !this.rods[i].alive)) br.removed = true;
    if (newly) this.events.push({ type: 'debris', count: newly });
    return newly;
  }

  removedFraction() { return this.removedMass / this.totalMass; }

  kinetic() {
    let k = 0;
    for (const q of this.parts) if (q.w && !q.debris) k += q.m * (q.vx * q.vx + q.vy * q.vy);
    const B = this.boulder; k += B.m * (B.vx * B.vx + B.vy * B.vy);
    return k / (this.totalMass * (1 + this.p.boulderMassRatio));
  }

  anyCreaking() { return this.rods.some((r) => r.alive && !r.debris && !r.hidden && r.creak > 0); }

  snapshot() { return structuredClone({ parts: this.parts, rods: this.rods, angles: this.angles, branches: this.branches, boulder: this.boulder, step: this.step, removedMass: this.removedMass, sigma: this.sigma }); }
  restore(s) { const c = structuredClone(s); Object.assign(this, c); this.events = []; }
}
