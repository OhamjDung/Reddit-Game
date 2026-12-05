// Slime-mold network. Tero, Kobayashi & Nakagaki's adaptive tube model (2007; Science 2010):
// start from a dense web of tubes; push flow from food sources (where the boulder rests)
// to sinks (ground). Tubes that carry flow thicken, idle ones shrink and vanish.
// Picking a random source each round, as Tero et al. 2010 did with many food sources,
// keeps redundant paths alive, so the result has loops.
import { makeRng } from './rng.js';
import { segIntersect, keepGrounded, adaptFlow } from './graph.js';

export const MOLD_DEFAULTS = {
  width: 9, height: 9.5, spacing: 0.78, mu: 1.0, iters: 160, dt: 0.35, prune: 0.02,
  tScale: 0.34, tMin: 0.07, tMax: 0.42, groundFrac: 0.8, sources: 4, boulderR: 1.15, sinkEvery: 1,
};

function poisson(rng, inside, x0, x1, y0, y1, r) {
  const pts = [];
  const tries = 26;
  const active = [];
  const first = { x: 0, y: (y0 + y1) / 2 };
  pts.push(first); active.push(first);
  const cell = r / Math.SQRT2;
  const gw = Math.ceil((x1 - x0) / cell) + 1, gh = Math.ceil((y1 - y0) / cell) + 1;
  const grid = new Int32Array(gw * gh).fill(-1);
  const gi = (p) => Math.floor((p.x - x0) / cell) + Math.floor((p.y - y0) / cell) * gw;
  grid[gi(first)] = 0;
  while (active.length) {
    const k = Math.floor(rng() * active.length); const p = active[k];
    let placed = false;
    for (let t = 0; t < tries; t++) {
      const a = rng() * Math.PI * 2, d = r * (1 + rng());
      const q = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
      if (q.x < x0 || q.x > x1 || q.y < y0 || q.y > y1 || !inside(q.x, q.y)) continue;
      const cx = Math.floor((q.x - x0) / cell), cy = Math.floor((q.y - y0) / cell);
      let ok = true;
      for (let yy = Math.max(0, cy - 2); yy <= Math.min(gh - 1, cy + 2) && ok; yy++)
        for (let xx = Math.max(0, cx - 2); xx <= Math.min(gw - 1, cx + 2); xx++) {
          const j = grid[xx + yy * gw]; if (j >= 0 && Math.hypot(pts[j].x - q.x, pts[j].y - q.y) < r) { ok = false; break; }
        }
      if (!ok) continue;
      grid[gi(q)] = pts.length; pts.push(q); active.push(q); placed = true; break;
    }
    if (!placed) active.splice(k, 1);
  }
  return pts;
}

export function generateMold(seed, params = {}) {
  const P = { ...MOLD_DEFAULTS, ...params };
  const rng = makeRng(seed);
  const W = P.width, H = P.height, R = P.boulderR;
  const cx0 = rng.range(-0.5, 0.5);
  const wob = Array.from({ length: 3 }, () => ({ f: rng.range(1.5, 3.5), ph: rng.range(0, 6.28), k: rng.range(0.05, 0.12) }));
  // mound: wide footprint narrowing toward the boulder, with wobbly sides and a few holes
  const halfW = (y) => { const u = y / H; let w = (W / 2) * (1 - u) * (1 - u * 0.15) + (R * 1.25) * u; for (const o of wob) w *= 1 + o.k * Math.sin(o.f * u * 6.28 + o.ph); return w; };
  const holes = Array.from({ length: rng.int(1, 3) }, () => ({ x: rng.range(-W * 0.2, W * 0.2), y: rng.range(H * 0.25, H * 0.6), r: rng.range(0.6, 1.2) }));
  const inside = (x, y) => y >= 0 && y <= H && Math.abs(x - cx0 * (y / H)) <= halfW(y) && !holes.some((h) => Math.hypot(x - h.x, y - h.y) < h.r);
  let pts = poisson(rng, inside, -W / 2 - 1, W / 2 + 1, 0, H, P.spacing);
  // ground row and top contact row
  const ground = [];
  for (let x = -W / 2; x <= W / 2; x += P.spacing * 1.1) if (inside(x, 0.01)) ground.push({ x: x + rng.range(-0.1, 0.1), y: 0, anchor: true });
  pts = pts.filter((p) => p.y > P.spacing * 0.6);
  const top = [];
  for (let i = 0; i < P.sources; i++) { const a = Math.PI * (1.25 + 0.5 * (i / Math.max(1, P.sources - 1))); top.push({ x: cx0 + Math.cos(a) * (R + 0.1), y: H + Math.sin(a) * (R + 0.1) + R * 0.35, src: true }); }
  const nodes = [...ground, ...pts, ...top].map((p) => ({ x: p.x, y: p.y, anchor: !!p.anchor, src: !!p.src }));
  // candidate edges: neighbours within reach, shortest first, no crossings
  const cand = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
    if (d < P.spacing * 1.85 && !(nodes[i].anchor && nodes[j].anchor)) cand.push({ a: i, b: j, L: d });
  }
  cand.sort((u, v) => u.L - v.L);
  const edges = [];
  for (const c of cand) {
    const A = nodes[c.a], B = nodes[c.b];
    if (edges.some((e) => e.a !== c.a && e.a !== c.b && e.b !== c.a && e.b !== c.b && segIntersect(A.x, A.y, B.x, B.y, nodes[e.a].x, nodes[e.a].y, nodes[e.b].x, nodes[e.b].y))) continue;
    edges.push({ ...c, D: 1 });
  }
  // Tero adaptive flow
  const srcIdx = nodes.map((p, i) => (p.src ? i : -1)).filter((i) => i >= 0);
  const D = adaptFlow(nodes, edges, srcIdx, { iters: P.iters, mu: P.mu, dt: P.dt, rng });
  edges.forEach((e, k) => (e.D = D[k]));
  let Dmax = 0; for (const e of edges) Dmax = Math.max(Dmax, e.D);
  let g = { nodes: nodes.map((q) => ({ x: q.x, y: q.y, anchor: q.anchor, keep: q.src })), edges: edges.filter((e) => e.D > P.prune * Dmax).map((e) => ({ a: e.a, b: e.b, t: P.tMin + (P.tMax - P.tMin) * Math.pow(e.D / Dmax, 0.3) })) };
  // drop dead ends that are not sources or ground, repeatedly
  for (let pass = 0; pass < 50; pass++) {
    const deg = g.nodes.map(() => 0); g.edges.forEach((e) => { deg[e.a]++; deg[e.b]++; });
    const bad = (i) => deg[i] <= 1 && !g.nodes[i].anchor && !g.nodes[i].keep;
    const before = g.edges.length;
    g = { nodes: g.nodes, edges: g.edges.filter((e) => !bad(e.a) && !bad(e.b)) };
    if (g.edges.length === before) break;
  }
  // remove unused anchors / nodes
  const used = new Uint8Array(g.nodes.length); g.edges.forEach((e) => { used[e.a] = used[e.b] = 1; });
  const map = new Int32Array(g.nodes.length).fill(-1); const nn = [];
  g.nodes.forEach((q, i) => { if (used[i]) { map[i] = nn.length; nn.push(q); } });
  g = keepGrounded({ nodes: nn, edges: g.edges.map((e) => ({ ...e, a: map[e.a], b: map[e.b] })) });
  return { graph: g, boulder: { x: cx0, y: H + R * 1.5, r: R }, meta: { kind: 'mold', nodes: g.nodes.length, edges: g.edges.length } };
}
