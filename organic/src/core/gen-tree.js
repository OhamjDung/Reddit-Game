// Fusing tree. Space colonization (Runions, Lane & Prusinkiewicz 2007): tips grow toward
// nearby attraction points, which are removed once reached. Two additions make loops,
// so load can move sideways when a branch breaks:
//  - fusion (anastomosis): a new tip that comes close to an unrelated branch grafts onto it;
//  - prop roots (like a banyan): a few mid-height branches send a root straight down to the ground.
// Thickness follows the pipe model: parent area = sum of child areas.
import { makeRng } from './rng.js';
import { keepGrounded, adaptFlow, compact } from './graph.js';

export const TREE_DEFAULTS = {
  width: 9, height: 9, roots: 2, attractors: 360, influence: 1.8, kill: 0.5, step: 0.38,
  fuseDist: 0.7, maxFuse: 10, propRoots: 2, leafT: 0.09, pipeExp: 2.2, tScale: 1.0, boulderR: 1.15, nestReach: 0.75, nestLink: 1.25, growthKeep: 0.55, loadTMin: 0.08, loadTMax: 0.5, minFlow: 0.03, flowMu: 0.5,
  maxIter: 220, minBranchTips: 0.0,
};

export function generateTree(seed, params = {}) {
  const P = { ...TREE_DEFAULTS, ...params };
  const rng = makeRng(seed);
  const W = P.width, H = P.height;
  // crown envelope: a lumpy blob whose top cradles the boulder
  const lobes = Array.from({ length: 5 }, () => ({ a: rng.range(0, Math.PI * 2), k: rng.range(0.05, 0.16) }));
  const R0 = P.boulderR;
  const sm = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  // vase-shaped crown: narrow above the trunks, wide in the middle, closing into a cup under the boulder
  const inCrown = (x, y) => {
    const u = (y - H * 0.26) / (H * 0.74); if (u < 0 || u > 1) return false;
    let w = W * 0.5 * (0.22 + 0.78 * sm(0, 0.5, u));
    w = w + (R0 * 1.7 - w) * sm(0.62, 1, u);
    const ang = Math.atan2(y - H * 0.6, x);
    let rr = 1; for (const l of lobes) rr += l.k * Math.cos(3 * (ang - l.a));
    return Math.abs(x - cx0 * u) < w * rr;
  };
  const cx0 = rng.range(-0.5, 0.5);
  const att = [];
  let guard = 0;
  while (att.length < P.attractors && guard++ < 20000) {
    const x = rng.range(-W / 2, W / 2), y = rng.range(H * 0.25, H);
    if (inCrown(x, y)) att.push({ x, y, alive: true });
  }
  // cradle: attraction points on a bowl under where the boulder will sit
  const R = P.boulderR;
  for (let i = 0; i < 24; i++) {
    const a = Math.PI * (1.1 + 0.8 * (i / 23));
    att.push({ x: cx0 + Math.cos(a) * (R + 0.15), y: H + Math.sin(a) * (R + 0.15) + R * 0.35, alive: true });
  }

  const nodes = []; const edges = [];
  const add = (x, y, parent, anchor = false) => { nodes.push({ x, y, parent, anchor, kids: 0, t: 0 }); if (parent >= 0) { edges.push({ a: parent, b: nodes.length - 1, t: 0, kind: 'grow' }); nodes[parent].kids++; } return nodes.length - 1; };
  // roots and trunks
  const rootXs = [];
  for (let i = 0; i < P.roots; i++) rootXs.push((P.roots === 1 ? 0 : (i / (P.roots - 1) - 0.5) * W * 0.32) + rng.range(-0.3, 0.3));
  for (const rx of rootXs) {
    let cur = add(rx, 0, -1, true);
    let x = rx, y = 0;
    const lean = rng.range(-0.15, 0.15) - rx * 0.05;
    while (y < H * 0.3) {
      x += lean * P.step + rng.range(-0.05, 0.05); y += P.step;
      cur = add(x, y, cur);
    }
  }
  const ancestorOf = (i, j, depth = 6) => { let k = i; for (let d = 0; d < depth && k >= 0; d++) { if (k === j) return true; k = nodes[k].parent; } return false; };
  let fused = 0;
  for (let it = 0; it < P.maxIter; it++) {
    const pull = new Map();
    for (const a of att) {
      if (!a.alive) continue;
      let best = -1, bd = P.influence;
      for (let i = 0; i < nodes.length; i++) { const n = nodes[i]; if (n.dead) continue; const d = Math.hypot(n.x - a.x, n.y - a.y); if (d < bd) { bd = d; best = i; } }
      if (best < 0) continue;
      const n = nodes[best]; const v = pull.get(best) || { x: 0, y: 0, c: 0 };
      v.x += (a.x - n.x) / bd; v.y += (a.y - n.y) / bd; v.c++; pull.set(best, v);
    }
    if (!pull.size) break;
    const fresh = [];
    for (const [i, v] of pull) {
      const n = nodes[i];
      let dx = v.x / v.c + rng.range(-0.12, 0.12), dy = v.y / v.c + 0.12 + rng.range(-0.12, 0.12);
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const nx = n.x + dx * P.step, ny = Math.max(0.3, n.y + dy * P.step);
      if (nodes.some((m) => Math.hypot(m.x - nx, m.y - ny) < P.step * 0.35)) continue;
      fresh.push(add(nx, ny, i));
    }
    // fusion
    for (const k of fresh) {
      if (fused >= P.maxFuse) break;
      const n = nodes[k];
      for (let i = 0; i < nodes.length; i++) {
        if (i === k || ancestorOf(k, i, 10) || ancestorOf(i, k, 10)) continue;
        const m = nodes[i];
        if (m.y < H * 0.35) continue;
        const d = Math.hypot(m.x - n.x, m.y - n.y);
        if (d < P.fuseDist && d > 0.05) { edges.push({ a: k, b: i, t: 0, kind: 'fuse' }); n.dead = true; fused++; break; }
      }
    }
    for (const a of att) if (a.alive && nodes.some((n) => Math.hypot(n.x - a.x, n.y - a.y) < P.kill)) a.alive = false;
  }
  // pipe-model thickness on the growth tree (children first)
  const area = nodes.map(() => 0);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    const leaf = Math.pow(P.leafT, P.pipeExp);
    area[i] += leaf;
    if (n.parent >= 0) area[n.parent] += area[i];
  }
  const thick = area.map((a) => P.tScale * Math.pow(a, 1 / P.pipeExp));
  for (const e of edges) e.t = e.kind === 'fuse' ? Math.min(thick[e.a], thick[e.b]) * 0.9 : thick[e.b];
  // nest: weave the tips around the boulder seat into a bowl
  const seat = { x: cx0, y: H + R * 0.35 };
  const ring = nodes.map((n, i) => ({ n, i, a: Math.atan2(n.y - seat.y, n.x - seat.x), d: Math.hypot(n.x - seat.x, n.y - seat.y) }))
    .filter((o) => o.d < R + P.nestReach && o.d > R * 0.55 && o.n.y < seat.y + R * 0.1);
  ring.sort((u, v) => u.a - v.a);
  let woven = 0;
  for (let k = 0; k + 1 < ring.length; k++) {
    const u = ring[k], v = ring[k + 1];
    if (Math.hypot(u.n.x - v.n.x, u.n.y - v.n.y) > P.nestLink) continue;
    if (edges.some((e) => (e.a === u.i && e.b === v.i) || (e.a === v.i && e.b === u.i))) continue;
    if (ancestorOf(u.i, v.i, 2) || ancestorOf(v.i, u.i, 2)) continue;
    edges.push({ a: u.i, b: v.i, t: 0, kind: 'fuse' }); woven++;
  }
  // prop roots from mid-height outer branches
  const cands = nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.y > H * 0.32 && n.y < H * 0.6 && Math.abs(n.x) > W * 0.18 && thick[nodes.indexOf(n)] > P.leafT * 1.6);
  for (let k = 0; k < P.propRoots && cands.length; k++) {
    const c = cands.splice(rng.int(0, cands.length - 1), 1)[0];
    if (rootXs.some((x) => Math.abs(x - c.n.x) < 1) ) continue;
    let prev = c.i, y = c.n.y, x = c.n.x;
    const tt = Math.max(P.leafT * 1.4, thick[c.i] * 0.75);
    while (y > P.step) { y -= P.step; x += rng.range(-0.06, 0.06); const id = nodes.length; nodes.push({ x, y: Math.max(0, y), parent: -1, anchor: false, kids: 0 }); edges.push({ a: prev, b: id, t: tt, kind: 'prop' }); prev = id; }
    const id = nodes.length; nodes.push({ x, y: 0, parent: -1, anchor: true }); edges.push({ a: prev, b: id, t: tt * 1.1, kind: 'prop' });
    rootXs.push(x);
  }
  // load-adaptive thickening (Mattheck's axiom of uniform stress): limbs on the load path from the
  // boulder seat to the roots thicken; side twigs keep their growth thickness.
  // Load enters where the stone will actually rest: it is dropped straight down onto the highest part under it
  // (level.js does the same). When growth fuses early and never reaches the planned cup, that is lower than `seat`.
  let topY = 0; for (const n of nodes) if (Math.abs(n.x - cx0) < R * 0.9) topY = Math.max(topY, n.y);
  const rest = { x: cx0, y: Math.min(seat.y, topY + R * 0.35) };
  const srcs = nodes.map((n, i) => ({ i, d: Math.hypot(n.x - rest.x, n.y - rest.y) })).filter((o) => o.d < R + P.nestReach && nodes[o.i].y < rest.y + R * 0.2).map((o) => o.i);
  if (srcs.length) {
    const Dl = adaptFlow(nodes, edges, srcs, { iters: 60, mu: P.flowMu, dt: 0.4, rng }); // mu < 1 shares load over more paths
    let mx = 0; for (const v of Dl) mx = Math.max(mx, v);
    edges.forEach((e, k) => { const u = Math.pow(Dl[k] / mx, 0.3); e.t = Math.max(e.t * P.growthKeep, P.loadTMin + (P.loadTMax - P.loadTMin) * u, P.leafT); e.flow = Dl[k] / mx; });
  }
  // parts that carry almost none of the stone's load (under minFlow of the busiest limb) are removed too;
  // what they leave dangling goes in the dead-end pass below
  const carried = edges.filter((e) => !(e.flow < P.minFlow));
  // every branch must help hold the stone: remove each twig that ends in open air (repeatedly, so whole
  // dead-end limbs go), keeping only tips that rest on the ground or under the stone. Without this, the
  // crown's spare twigs carry nothing yet bend under their own weight and read as the most loaded parts.
  const seatSet = new Set(srcs);
  const g0 = keepGrounded({ nodes: nodes.map((n, i) => ({ x: n.x, y: n.y, anchor: n.anchor, seat: seatSet.has(i) })), edges: carried.map((e) => ({ a: e.a, b: e.b, t: e.t })) });
  const g = pruneDeadEnds(g0);
  const boulder = { x: cx0, y: H + R * 1.6, r: R };
  return { graph: g, boulder, meta: { kind: 'tree', fused, woven, nodes: g.nodes.length, edges: g.edges.length } };
}

function pruneDeadEnds(g) {
  const deg = g.nodes.map(() => 0); g.edges.forEach((e) => { deg[e.a]++; deg[e.b]++; });
  const adj = g.nodes.map(() => []); g.edges.forEach((e, k) => { adj[e.a].push(k); adj[e.b].push(k); });
  const gone = new Uint8Array(g.edges.length), dead = new Uint8Array(g.nodes.length);
  const stack = g.nodes.map((n, i) => i).filter((i) => deg[i] <= 1 && !g.nodes[i].anchor && !g.nodes[i].seat);
  while (stack.length) {
    const i = stack.pop(); if (dead[i]) continue; dead[i] = 1;
    for (const k of adj[i]) { if (gone[k]) continue; gone[k] = 1; const e = g.edges[k]; const j = e.a === i ? e.b : e.a; if (--deg[j] <= 1 && !g.nodes[j].anchor && !g.nodes[j].seat) stack.push(j); }
  }
  return compact({ nodes: g.nodes, edges: g.edges.filter((_, k) => !gone[k]) }, (i) => !dead[i] && deg[i] > 0);
}
