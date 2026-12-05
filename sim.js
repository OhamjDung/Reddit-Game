// Load Bearing — simulation core (no DOM). Level generation, world building, calibration.
// Works in the browser (window.LB) and in Node (globalThis.LB) as long as `planck` is global.
(function (root) {
  'use strict';
  const P = root.planck;

  const NODE_R = 0.18;
  const NODE_MASS = 1.5;
  const DT = 1 / 240;
  const VEL_IT = 24;
  const POS_IT = 12;
  const GRAVITY = -10;
  const CAP_BOTTOM = 0.02, CAP_TOP = 0.24, CAP_CHAMFER = 0.07;

  // Durability is shown by colour. factor = relative strength.
  const MATERIALS = [
    { id: 'wood',  name: 'Wood',  factor: 1.0, color: '#c9965b', width: 0.14, weight: 0.5 },
    { id: 'iron',  name: 'Iron',  factor: 1.8, color: '#9aa6b4', width: 0.17, weight: 0.33 },
    { id: 'steel', name: 'Steel', factor: 3.0, color: '#4fa8e0', width: 0.21, weight: 0.17 },
  ];

  // ---------- RNG ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function makeRng(seed) {
    const f = mulberry32(seed);
    return {
      f,
      range: (a, b) => a + (b - a) * f(),
      int: (a, b) => a + Math.floor(f() * (b - a + 1)),
      chance: (p) => f() < p,
      pick: (arr) => arr[Math.floor(f() * arr.length)],
    };
  }
  function pickMat(rng) {
    const x = rng.f(); let acc = 0;
    for (let i = 0; i < MATERIALS.length; i++) { acc += MATERIALS[i].weight; if (x < acc) return i; }
    return 0;
  }

  // ---------- Level builders ----------
  function builder(rng) {
    const nodes = [], members = [], keys = new Set();
    return {
      nodes, members,
      node(x, y, fixed, cap) { nodes.push({ x, y, fixed: !!fixed, cap: !!cap }); return nodes.length - 1; },
      member(a, b) {
        if (a === b) return;
        if (nodes[a].fixed && nodes[b].fixed) return;
        const k = a < b ? a + ',' + b : b + ',' + a;
        if (keys.has(k)) return;
        keys.add(k);
        members.push({ a, b, mat: pickMat(rng) });
      },
    };
  }

  function genBridge(rng) {
    const n = rng.int(5, 7);
    const pw = rng.range(1.6, 2.0);
    const W = n * pw;
    const h = rng.range(1.8, 2.6);
    const variant = rng.pick(['warren', 'arch', 'fish', 'pratt']);
    const x0 = -W / 2;
    const B = builder(rng);

    const top = [], bot = [];
    for (let i = 0; i <= n; i++) top.push(B.node(x0 + i * pw, 0, i === 0 || i === n, true));
    for (let i = 0; i <= n; i++) {
      const s = Math.sin(Math.PI * i / n);
      const f = variant === 'arch' ? 0.3 + 0.7 * s : variant === 'fish' ? 0.5 + 0.5 * s : 1;
      bot.push(B.node(x0 + i * pw + rng.range(-0.05, 0.05), -h * f, i === 0 || i === n, false));
    }
    for (let i = 0; i < n; i++) { B.member(top[i], top[i + 1]); B.member(bot[i], bot[i + 1]); }
    for (let i = 1; i < n; i++) if (variant !== 'warren' || rng.chance(0.55)) B.member(top[i], bot[i]);
    for (let i = 0; i < n; i++) {
      const d1 = rng.chance(0.8), d2 = rng.chance(0.8);
      if (d1 || !d2) B.member(top[i], bot[i + 1]);
      if (d2) B.member(bot[i], top[i + 1]);
    }
    for (let i = 0; i + 2 <= n; i++) {
      if (rng.chance(0.18)) B.member(top[i], bot[i + 2]);
      if (rng.chance(0.12)) B.member(bot[i], top[i + 2]);
    }
    const capTop = CAP_TOP;
    const ground = [
      { x: x0 - 14, y: -16, w: 14, h: 16 - 0.24 },
      { x: x0 + W, y: -16, w: 14, h: 16 - 0.24 },
    ];
    const names = { warren: 'Warren Deck', arch: 'Arch Span', fish: 'Fish-Belly Span', pratt: 'Pratt Deck' };
    return {
      kind: 'bridge', name: names[variant], nodes: B.nodes, members: B.members, ground,
      deckLeft: x0, deckRight: x0 + W, deckY: 0, capTop, spacing: pw, abyss: true,
    };
  }

  function genTower(rng) {
    const cols = rng.int(2, 3);
    const cw = rng.range(1.6, 2.0);
    const L = rng.int(3, 4);
    const lh = rng.range(1.3, 1.65);
    const taper = rng.chance(0.5) ? rng.range(0.04, 0.09) : 0;
    const B = builder(rng);
    const grid = [];
    for (let l = 0; l <= L; l++) {
      const row = [];
      const width = cols * cw * (1 - taper * l);
      for (let c = 0; c <= cols; c++) {
        const jitter = l === 0 ? 0 : rng.range(-0.06, 0.06);
        row.push(B.node(-width / 2 + (c * width) / cols + jitter, l * lh, l === 0, l === L));
      }
      grid.push(row);
    }
    for (let l = 0; l <= L; l++) {
      for (let c = 0; c <= cols; c++) {
        if (c < cols) B.member(grid[l][c], grid[l][c + 1]);
        if (l < L) B.member(grid[l][c], grid[l + 1][c]);
        if (l < L && c < cols) {
          const d1 = rng.chance(0.75), d2 = rng.chance(0.75);
          if (d1 || !d2) B.member(grid[l][c], grid[l + 1][c + 1]);
          if (d2) B.member(grid[l][c + 1], grid[l + 1][c]);
        }
      }
    }
    for (let l = 0; l + 2 <= L; l++) for (let c = 0; c <= cols; c++) {
      if (rng.chance(0.12) && c < cols) B.member(grid[l][c], grid[l + 2][c + 1]);
      if (rng.chance(0.12) && c > 0) B.member(grid[l][c], grid[l + 2][c - 1]);
    }
    const topRow = grid[L];
    const topY = L * lh;
    return {
      kind: 'tower', name: taper ? 'Tapered Tower' : 'Scaffold Tower', nodes: B.nodes, members: B.members,
      ground: [{ x: -30, y: -4, w: 60, h: 4 - 0.24 }],
      deckLeft: B.nodes[topRow[0]].x, deckRight: B.nodes[topRow[cols]].x, deckY: topY,
      capTop: topY + CAP_TOP, spacing: (B.nodes[topRow[cols]].x - B.nodes[topRow[0]].x) / cols, abyss: false,
    };
  }

  function polyArea(v) {
    let a = 0;
    for (let i = 0; i < v.length; i++) { const p = v[i], q = v[(i + 1) % v.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(a) / 2;
  }

  function genWeight(rng, spacing, structMass) {
    const ww = spacing * rng.range(1.35, 1.85);
    const hb = rng.range(0.32, 0.5);
    const parts = [[[-ww / 2, 0], [ww / 2, 0], [ww / 2, hb], [-ww / 2, hb]]];
    const style = rng.pick(['trap', 'tri', 'stack', 'dome', 'twin', 'slab']);
    const h2 = rng.range(0.35, 0.8);
    const ox = rng.range(-0.15, 0.15) * ww;
    if (style === 'trap') parts.push([[-ww * 0.42, hb], [ww * 0.42, hb], [ww * 0.24 + ox, hb + h2], [-ww * 0.24 + ox, hb + h2]]);
    if (style === 'tri') parts.push([[-ww * 0.38, hb], [ww * 0.38, hb], [ox, hb + h2 * 1.2]]);
    if (style === 'stack') { const w2 = ww * rng.range(0.35, 0.6) / 2; parts.push([[ox - w2, hb], [ox + w2, hb], [ox + w2, hb + h2], [ox - w2, hb + h2]]); }
    if (style === 'dome') {
      const r = ww * 0.36, v = [];
      for (let k = 0; k <= 6; k++) { const a = (Math.PI * k) / 6; v.push([ox + r * Math.cos(a), hb + r * 0.85 * Math.sin(a)]); }
      parts.push(v);
    }
    if (style === 'twin') {
      const w2 = ww * 0.15;
      for (const cx of [-ww * 0.27, ww * 0.27]) parts.push([[cx - w2, hb], [cx + w2, hb], [cx + w2, hb + h2], [cx - w2, hb + h2]]);
    }
    if (style === 'slab') parts[0] = [[-ww / 2, 0], [ww / 2, 0], [ww / 2, hb * 1.8], [-ww / 2, hb * 1.8]];
    const area = parts.reduce((s, p) => s + polyArea(p), 0);
    const mass = structMass * rng.range(1.2, 1.7);
    return { parts, width: ww, mass, density: mass / area };
  }

  function generateLevel(seed) {
    const rng = makeRng(seed);
    const lvl = rng.chance(0.6) ? genBridge(rng) : genTower(rng);
    const dyn = lvl.nodes.filter((n) => !n.fixed).length;
    lvl.capHalf = lvl.spacing * 0.46;
    lvl.weight = genWeight(rng, lvl.spacing, dyn * NODE_MASS);
    const half = lvl.weight.width / 2;
    const lo = lvl.deckLeft + half - lvl.spacing * 0.25;
    const hi = lvl.deckRight - half + lvl.spacing * 0.25;
    lvl.rangeMin = Math.min(lo, hi); lvl.rangeMax = Math.max(lo, hi);
    if (lo > hi) lvl.rangeMin = lvl.rangeMax = (lvl.deckLeft + lvl.deckRight) / 2;
    lvl.weight.startX = (lvl.rangeMin + lvl.rangeMax) / 2 + rng.range(-0.3, 0.3) * (lvl.rangeMax - lvl.rangeMin);
    lvl.weight.baseY = lvl.capTop + 0.005;
    lvl.seed = seed;
    calibrate(lvl);
    return lvl;
  }

  // ---------- World ----------
  function buildWorld(lvl, weightX) {
    const world = new P.World({ gravity: new P.Vec2(0, GRAVITY) });
    const g = world.createBody();
    for (const r of lvl.ground) {
      g.createFixture(new P.Box(r.w / 2, r.h / 2, new P.Vec2(r.x + r.w / 2, r.y + r.h / 2), 0), { friction: 0.8 });
    }
    const nodeDensity = NODE_MASS / (Math.PI * NODE_R * NODE_R);
    const bodies = lvl.nodes.map((n) => {
      const b = world.createBody({ type: n.fixed ? 'static' : 'dynamic', position: new P.Vec2(n.x, n.y), linearDamping: 0.05, fixedRotation: true });
      b.createFixture(new P.Circle(NODE_R), { density: nodeDensity, friction: 0.8, filterGroupIndex: -1 });
      if (n.cap) {
        // Flat deck plate riding on the node so the weight always has a near-continuous surface.
        const hw = lvl.capHalf, c = CAP_CHAMFER;
        const v = [[-hw, CAP_BOTTOM], [hw, CAP_BOTTOM], [hw, CAP_TOP - c], [hw - c, CAP_TOP], [-hw + c, CAP_TOP], [-hw, CAP_TOP - c]];
        b.createFixture(new P.Polygon(v.map((q) => new P.Vec2(q[0], q[1]))), { density: 0, friction: 0.6, filterGroupIndex: -1 });
      }
      return b;
    });
    const joints = lvl.members.map((m) => {
      const a = bodies[m.a], b = bodies[m.b];
      return world.createJoint(new P.DistanceJoint({ frequencyHz: 0, dampingRatio: 0 }, a, b, a.getPosition(), b.getPosition()));
    });
    const weight = world.createBody({
      type: 'dynamic', position: new P.Vec2(weightX, lvl.weight.baseY), angularDamping: 1.5, linearDamping: 0.05,
    });
    for (const part of lvl.weight.parts) {
      weight.createFixture(new P.Polygon(part.map((p) => new P.Vec2(p[0], p[1]))), { density: lvl.weight.density, friction: 0.6 });
    }
    return { world, bodies, joints, weight };
  }

  function step(sim) { sim.world.step(DT, VEL_IT, POS_IT); }

  // Weight handling: pick up (ghost, carries no load), hover, and set down gently.
  const HOVER_LIFT = 0.9, HOVER_SPEED = 7;
  function clampX(lvl, x) { return Math.max(lvl.rangeMin, Math.min(lvl.rangeMax, x)); }
  function setWeightSensor(w, on) { for (let f = w.getFixtureList(); f; f = f.getNext()) f.setSensor(on); }
  function liftWeight(sim) {
    const w = sim.weight;
    setWeightSensor(w, true);
    w.setType('kinematic');
    w.setLinearVelocity(new P.Vec2(0, 0));
    w.setAngularVelocity(0);
  }
  // Deck surface height under a footprint centred at x (highest plate it overlaps).
  function deckHeightAt(sim, lvl, x) {
    const half = lvl.weight.width / 2;
    let y = -Infinity;
    lvl.nodes.forEach((n, i) => {
      if (!n.cap) return;
      const p = sim.bodies[i].getPosition();
      if (p.x + lvl.capHalf > x - half && p.x - lvl.capHalf < x + half) y = Math.max(y, p.y + CAP_TOP);
    });
    return y === -Infinity ? lvl.capTop : y;
  }
  // Move the lifted weight toward targetX; call once per substep. Returns remaining distance.
  function hoverWeight(sim, lvl, targetX) {
    const w = sim.weight, p = w.getPosition();
    const tx = clampX(lvl, targetX);
    const dx = tx - p.x, stepX = Math.max(-HOVER_SPEED * DT, Math.min(HOVER_SPEED * DT, dx));
    const ty = lvl.capTop + HOVER_LIFT;
    const ny = p.y + (ty - p.y) * 0.08;
    w.setTransform(new P.Vec2(p.x + stepX, ny), w.getAngle() * 0.9);
    return dx - stepX;
  }
  function placeWeight(sim, lvl, x) {
    const w = sim.weight, cx = clampX(lvl, x);
    w.setTransform(new P.Vec2(cx, deckHeightAt(sim, lvl, cx) + 0.01), 0);
    w.setType('dynamic');
    setWeightSensor(w, false);
    w.setLinearVelocity(new P.Vec2(0, 0));
    w.setAngularVelocity(0);
    w.setGravityScale(0);
    w.setAwake(true);
  }
  // Lower the load gradually after placing (call each substep): gravity ramps 0 -> 1 over ~0.4 s.
  function easeWeight(sim) {
    const w = sim.weight, g = w.getGravityScale();
    if (g < 1) { w.setGravityScale(Math.min(1, g + DT / 0.4)); w.setAwake(true); }
  }

  function jointForce(j) { return j.getReactionForce(1 / DT).length(); }

  // Strength is scaled so the intact structure survives the weight at any reachable spot with ~25% headroom.
  function calibrate(lvl) {
    const span = lvl.rangeMax - lvl.rangeMin;
    const xs = span > 0.01 ? Array.from({ length: 7 }, (_, k) => lvl.rangeMin + (span * k) / 6) : [lvl.rangeMin];
    const maxF = lvl.members.map(() => 0);
    const settle = Math.round(0.8 / DT), measure = Math.round(0.4 / DT);
    for (const x of xs) {
      const sim = buildWorld(lvl, x);
      for (let s = 0; s < settle + measure; s++) {
        step(sim);
        if (s >= settle) sim.joints.forEach((j, i) => { const f = jointForce(j); if (f > maxF[i]) maxF[i] = f; });
      }
    }
    let K = 0;
    lvl.members.forEach((m, i) => { K = Math.max(K, maxF[i] / MATERIALS[m.mat].factor); });
    K = K / 0.55;
    lvl.members.forEach((m, i) => { m.strength = MATERIALS[m.mat].factor * K; m.calLoad = maxF[i]; });
    lvl.maxStrength = MATERIALS[MATERIALS.length - 1].factor * K;
  }

  root.LB = {
    NODE_R, CAP_BOTTOM, CAP_TOP, CAP_CHAMFER, DT, MATERIALS, hashStr, makeRng, generateLevel, buildWorld, step, jointForce, liftWeight, hoverWeight, placeWeight, easeWeight,
  };
})(typeof window !== 'undefined' ? window : globalThis);
