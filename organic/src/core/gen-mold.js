// Slime-mold network. Tero, Kobayashi & Nakagaki's adaptive tube model (2007; Science 2010):
// start from a dense web of tubes; push flow from food sources (where the stone rests)
// to sinks (where the web grips rock). Tubes that carry flow thicken, idle ones shrink and vanish.
// Picking a random source each round, as Tero et al. 2010 did with many food sources,
// keeps redundant paths alive, so the result has loops.
// The scene (scenes.js) decides the shape: a mound or tower on the ground, a bridge over a chasm,
// a cantilever off a wall, or a net hanging from a beam.
import { makeRng } from './rng.js';
import { segIntersect, keepGrounded, adaptFlow } from './graph.js';
import { makeScene, terrainDist, segHitsTerrain, SCENE_FOCUS } from './scenes.js';

export const MOLD_DEFAULTS = {
  scene: 'mound', spacing: 0.66, mu: 0.92, iters: 160, dt: 0.35, prune: 0.006,
  tMin: 0.07, tMax: 0.4, thickCurve: 0.3, sources: 5, boulderR: 1.15, reach: 1.85,
};

function poisson(rng, inside, x0, x1, y0, y1, r) {
  const pts = [];
  const tries = 26;
  const active = [];
  let first = null;
  for (let k = 0; k < 400 && !first; k++) { const q = { x: rng.range(x0, x1), y: rng.range(y0, y1) }; if (inside(q.x, q.y)) first = q; }
  if (!first) return pts;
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

// shortest distance from point p to segment a-b
function segDist(px, py, ax, ay, bx, by) {
  const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1e-9;
  const s = Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / l2));
  return Math.hypot(px - ax - ex * s, py - ay - ey * s);
}

export function generateMold(seed, params = {}) {
  const P = { ...MOLD_DEFAULTS, ...params };
  const rng = makeRng(seed);
  const S = makeScene(P.scene, rng, P);
  const R = S.R, seat = S.seat;
  // joints: Poisson-disc points in the scene's region, clear of rock and of the stone
  const clearStone = (x, y) => Math.hypot(x - seat.x, y - seat.y) > R + 0.18;
  const inside = (x, y) => S.inside(x, y) && clearStone(x, y) && terrainDist(S.terrain, x, y) > P.spacing * 0.5;
  const pts = poisson(rng, inside, S.box.x0, S.box.x1, S.box.y0, S.box.y1, P.spacing);
  // sources round the bottom of the stone, where its weight comes into the web
  const top = [];
  for (let i = 0; i < P.sources; i++) { const a = Math.PI * (1.22 + 0.56 * (i / Math.max(1, P.sources - 1))); top.push({ x: seat.x + Math.cos(a) * (R + 0.1), y: seat.y + Math.sin(a) * (R + 0.1), src: true }); }
  const nodes = [...S.anchors.map((a) => ({ ...a, anchor: true })), ...pts, ...top].map((p) => ({ x: p.x, y: p.y, anchor: !!p.anchor, src: !!p.src, into: p.into }));
  // candidate tubes: neighbours within reach, shortest first, no crossings, not through rock or the stone
  const cand = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const A = nodes[i], B = nodes[j];
    const d = Math.hypot(A.x - B.x, A.y - B.y);
    if (d >= P.spacing * P.reach || (A.anchor && B.anchor)) continue;
    if (segHitsTerrain(S.terrain, A.x, A.y, B.x, B.y)) continue;
    // keep clear of the stone, allowing for the strand's thickness; only the seat strands (from a source) may touch it
    if (segDist(seat.x, seat.y, A.x, A.y, B.x, B.y) < R + 0.04 + (A.src || B.src ? 0 : P.tMax / 2)) continue;
    cand.push({ a: i, b: j, L: d });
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
  const D = adaptFlow(nodes, edges, srcIdx, { iters: P.iters, mu: P.mu + (SCENE_FOCUS[S.kind] || 0), dt: P.dt, rng });
  edges.forEach((e, k) => (e.D = D[k]));
  let Dmax = 0; for (const e of edges) Dmax = Math.max(Dmax, e.D);
  let g = { nodes: nodes.map((q) => ({ x: q.x, y: q.y, anchor: q.anchor, keep: q.src, into: q.into })), edges: edges.filter((e) => e.D > P.prune * Dmax).map((e) => ({ a: e.a, b: e.b, t: P.tMin + (P.tMax - P.tMin) * Math.pow(e.D / Dmax, P.thickCurve) })) };
  // drop dead ends that are not sources or anchors, repeatedly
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
  return {
    graph: g, boulder: { x: seat.x, y: seat.y + R * 1.2, r: R, seatY: seat.y },
    scene: { kind: S.kind, terrain: S.terrain, view: S.view, viewBand: S.viewBand },
    meta: { kind: 'mold', scene: S.kind, nodes: g.nodes.length, edges: g.edges.length },
  };
}
