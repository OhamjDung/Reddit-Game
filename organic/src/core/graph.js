// Shared graph helpers for both generators.
// A raw graph is { nodes:[{x,y,anchor,t}], edges:[{a,b,t}] } in world units, y up, ground at y=0.
// build() turns it into physics input: particles, rods and branches.
// A "branch" is a run of rods between two junctions (or a junction and a free tip).
// It is the unit the player taps.

export function segIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1x = bx - ax, d1y = by - ay, d2x = dx - cx, d2y = dy - cy;
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-12) return false;
  const s = ((cx - ax) * d2y - (cy - ay) * d2x) / den;
  const u = ((cx - ax) * d1y - (cy - ay) * d1x) / den;
  return s > 1e-6 && s < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}

export function adjacency(g) {
  const adj = g.nodes.map(() => []);
  g.edges.forEach((e, i) => { adj[e.a].push(i); adj[e.b].push(i); });
  return adj;
}

// Remove nodes that are not connected to an anchor, and edges that touch them.
export function keepGrounded(g) {
  const adj = adjacency(g);
  const seen = new Uint8Array(g.nodes.length);
  const stack = [];
  g.nodes.forEach((n, i) => { if (n.anchor) { seen[i] = 1; stack.push(i); } });
  while (stack.length) {
    const i = stack.pop();
    for (const ei of adj[i]) { const e = g.edges[ei]; const j = e.a === i ? e.b : e.a; if (!seen[j]) { seen[j] = 1; stack.push(j); } }
  }
  return compact(g, (i) => seen[i]);
}

export function compact(g, keepNode) {
  const map = new Int32Array(g.nodes.length).fill(-1);
  const nodes = [];
  g.nodes.forEach((n, i) => { if (keepNode(i)) { map[i] = nodes.length; nodes.push(n); } });
  const edges = [];
  for (const e of g.edges) if (map[e.a] >= 0 && map[e.b] >= 0 && e.a !== e.b) edges.push({ ...e, a: map[e.a], b: map[e.b] });
  return { nodes, edges };
}

// Tidy a graph after edges were removed: drop strands that end in open air (a node with one edge that is
// neither an anchor nor marked keep), repeatedly, then unused nodes and anything no longer joined to rock.
export function pruneDeadEnds(g) {
  for (let pass = 0; pass < 50; pass++) {
    const deg = g.nodes.map(() => 0); g.edges.forEach((e) => { deg[e.a]++; deg[e.b]++; });
    const bad = (i) => deg[i] <= 1 && !g.nodes[i].anchor && !g.nodes[i].keep;
    const before = g.edges.length;
    g = { nodes: g.nodes, edges: g.edges.filter((e) => !bad(e.a) && !bad(e.b)) };
    if (g.edges.length === before) break;
  }
  const used = new Uint8Array(g.nodes.length); g.edges.forEach((e) => { used[e.a] = used[e.b] = 1; });
  return keepGrounded(compact(g, (i) => used[i]));
}

// Split the graph into chains: polylines whose interior nodes have degree 2.
function chainify(g) {
  const adj = adjacency(g);
  const isJunction = (i) => adj[i].length !== 2 || g.nodes[i].anchor || g.nodes[i].keep;
  const used = new Uint8Array(g.edges.length);
  const chains = [];
  const walk = (start, ei) => {
    const pts = [start]; const ts = []; const es = [];
    let cur = start, e = ei;
    for (;;) {
      used[e] = 1; const E = g.edges[e]; es.push(e);
      const nxt = E.a === cur ? E.b : E.a;
      pts.push(nxt); ts.push(E.t);
      if (isJunction(nxt)) break;
      const ne = adj[nxt].find((x) => !used[x]);
      if (ne === undefined) break;
      cur = nxt; e = ne;
    }
    chains.push({ pts, ts, es });
  };
  g.nodes.forEach((_, i) => { if (isJunction(i)) for (const ei of adj[i]) if (!used[ei]) walk(i, ei); });
  // pure loops with no junction
  g.edges.forEach((E, ei) => { if (!used[ei]) walk(E.a, ei); });
  return chains;
}

// Chaikin smoothing on a polyline, endpoints fixed.
function smooth(points, iters) {
  let p = points;
  for (let k = 0; k < iters; k++) {
    if (p.length < 3) return p;
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (i > 0) q.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y, t: 0.75 * a.t + 0.25 * b.t });
      if (i < p.length - 2) q.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y, t: 0.25 * a.t + 0.75 * b.t });
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

function resample(points, segLen) {
  let total = 0; const cum = [0];
  for (let i = 1; i < points.length; i++) { total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y); cum.push(total); }
  const n = Math.max(1, Math.round(total / segLen));
  const out = [points[0]];
  let j = 1;
  for (let k = 1; k < n; k++) {
    const d = (total * k) / n;
    while (j < points.length - 1 && cum[j] < d) j++;
    const a = points[j - 1], b = points[j];
    const u = (d - cum[j - 1]) / Math.max(1e-9, cum[j] - cum[j - 1]);
    out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, t: a.t + (b.t - a.t) * u });
  }
  out.push(points[points.length - 1]);
  return out;
}

// raw graph -> { particles, rods, branches }
export function build(g, { segLen = 0.55, smoothIters = 2 } = {}) {
  const particles = g.nodes.map((n) => ({ x: n.x, y: n.y, anchor: !!n.anchor, into: n.into }));
  const rods = []; const branches = [];
  const nodeT = g.nodes.map(() => 0);
  g.edges.forEach((e) => { nodeT[e.a] = Math.max(nodeT[e.a], e.t); nodeT[e.b] = Math.max(nodeT[e.b], e.t); });
  for (const ch of chainify(g)) {
    let pts = ch.pts.map((i, k) => ({ x: g.nodes[i].x, y: g.nodes[i].y, t: k === 0 ? ch.ts[0] : ch.ts[k - 1] }));
    pts = resample(smooth(pts, smoothIters), segLen);
    const ids = [ch.pts[0]];
    for (let k = 1; k < pts.length - 1; k++) { ids.push(particles.length); particles.push({ x: pts[k].x, y: pts[k].y, anchor: false }); }
    ids.push(ch.pts[ch.pts.length - 1]);
    const branch = { id: branches.length, rods: [], ends: [ids[0], ids[ids.length - 1]], edges: ch.es }; // edges: the graph edges it was made from
    for (let k = 0; k < ids.length - 1; k++) {
      const t = 0.5 * (pts[k].t + pts[k + 1].t);
      branch.rods.push(rods.length);
      rods.push({ a: ids[k], b: ids[k + 1], t, branch: branch.id });
    }
    branches.push(branch);
  }
  // clamp each anchor: a hidden fixed point inside the rock (below it on the ground, behind it on a wall,
  // above it on a ceiling) plus an unbreakable stub, so roots resist rotation instead of acting as hinges
  const n0 = particles.length;
  for (let i = 0; i < n0; i++) {
    if (!particles[i].anchor) continue;
    const hid = particles.length;
    const into = particles[i].into || { x: 0, y: -1 };
    particles.push({ x: particles[i].x + into.x * 0.5, y: particles[i].y + into.y * 0.5, anchor: true, hidden: true });
    rods.push({ a: hid, b: i, t: 0.3, branch: -1, hidden: true });
  }
  return { particles, rods, branches };
}

export function bounds(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  return { x0, y0, x1, y1 };
}

// Adaptive flow (Tero et al.): conductivity D per edge evolves with the flow it carries.
// nodes: [{x,y,anchor}], edges: [{a,b,L?}] ; sources: node indices where load enters; anchors are sinks (pressure 0).
// Returns Float64Array D (one per edge). Used by the slime mold, and by the tree to thicken load-carrying limbs.
export function adaptFlow(nodes, edges, sources, { iters = 120, mu = 1.1, dt = 0.35, rng = Math.random, D0 } = {}) {
  const n = nodes.length;
  const L = edges.map((e) => e.L ?? Math.hypot(nodes[e.a].x - nodes[e.b].x, nodes[e.a].y - nodes[e.b].y) + 1e-6);
  const D = new Float64Array(edges.length).fill(1); if (D0) D.set(D0);
  const fixed = nodes.map((p) => !!p.anchor);
  const adj = nodes.map(() => []); edges.forEach((e, k) => { adj[e.a].push(k); adj[e.b].push(k); });
  const p = new Float64Array(n);
  const solve = (s) => {
    const Ax = (x, out) => { for (let i = 0; i < n; i++) { if (fixed[i]) { out[i] = x[i]; continue; } let v = 0; for (const k of adj[i]) { const e = edges[k]; const j = e.a === i ? e.b : e.a; v += (D[k] / L[k]) * (x[i] - (fixed[j] ? 0 : x[j])); } out[i] = v; } };
    const b = new Float64Array(n); b[s] = 1;
    const x = p; for (let i = 0; i < n; i++) if (fixed[i]) x[i] = 0;
    const r = new Float64Array(n), q = new Float64Array(n), Ap = new Float64Array(n);
    Ax(x, Ap); for (let i = 0; i < n; i++) r[i] = fixed[i] ? 0 : b[i] - Ap[i];
    q.set(r); let rr = 0; for (let i = 0; i < n; i++) rr += r[i] * r[i];
    for (let it = 0; it < 500 && rr > 1e-16; it++) {
      Ax(q, Ap); let qAq = 0; for (let i = 0; i < n; i++) if (!fixed[i]) qAq += q[i] * Ap[i];
      if (qAq <= 0) break;
      const al = rr / qAq; let rr2 = 0;
      for (let i = 0; i < n; i++) { if (fixed[i]) continue; x[i] += al * q[i]; r[i] -= al * Ap[i]; rr2 += r[i] * r[i]; }
      const be = rr2 / rr; rr = rr2;
      for (let i = 0; i < n; i++) q[i] = fixed[i] ? 0 : r[i] + be * q[i];
    }
  };
  const I0 = sources.length;
  for (let it = 0; it < iters; it++) {
    solve(sources[Math.floor(rng() * sources.length)]);
    edges.forEach((e, k) => {
      const Q = (D[k] / L[k]) * ((fixed[e.a] ? 0 : p[e.a]) - (fixed[e.b] ? 0 : p[e.b])) * I0;
      D[k] = Math.max(1e-6, D[k] + dt * (Math.pow(Math.abs(Q), mu) - D[k]));
    });
  }
  return D;
}
