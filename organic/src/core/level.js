// Seed -> playable level: generate, build physics, drop the boulder, settle, calibrate strength.
import { generateTree } from './gen-tree.js';
import { generateMold, MOLD_DEFAULTS } from './gen-mold.js';
import { build, bounds, pruneDeadEnds } from './graph.js';
import { World, FLOOR } from './physics.js';

export const TIER_PARAMS = {
  easy:   { tree: { attractors: 170, roots: 3, propRoots: 3, maxFuse: 24, fuseDist: 1.0 }, mold: { spacing: 0.7, mu: 0.91, prune: 0.006 }, startUtil: 0.30 },
  medium: { tree: { attractors: 240, roots: 3, propRoots: 2, maxFuse: 20, fuseDist: 1.0 }, mold: { spacing: 0.66, mu: 0.88, prune: 0.005 }, startUtil: 0.38 },
  hard:   { tree: { attractors: 320, roots: 2, propRoots: 1, maxFuse: 14, fuseDist: 1.0 }, mold: { spacing: 0.64, mu: 0.87, prune: 0.0045 }, startUtil: 0.46 },
};

export function makeLevel({ seed, kind = 'mold', scene = 'mound', tier = 'medium', genParams = {}, physParams = {}, settleTime = 3.5, startUtil, gen: given }) {
  const T = TIER_PARAMS[tier] || TIER_PARAMS.medium;
  const moldP = { ...MOLD_DEFAULTS, ...T.mold, ...genParams };
  let gen = given || (kind === 'mold' ? generateMold(seed, { ...T.mold, scene, ...genParams }) : generateTree(seed, { ...T.tree, ...genParams }));
  let S = settle(gen, kind, { ...T.phys, ...physParams }, settleTime);
  // Trim idle branches: a branch carrying under idleCut of the busiest branch's load is removed, and the web is
  // grown and settled again, up to 3 times. Without this, a third of a slime mold can be broken off for free
  // before any tap matters. The busiest load is taken from the first settle and kept, so a trim that pushes more
  // load onto the main paths does not make the next pass cut deeper and deeper. Seat strands (touching the stone's
  // seat) are never trimmed: they look idle but hold the stone in place. A trim that leaves a web the stone no
  // longer settles on is undone.
  const idleCut = kind === 'mold' && !given ? moldP.idleCut : 0;
  let trimmed = 0;
  const ref = idleCut > 0 ? busiestShare(S.world) : 0;
  for (let pass = 0; idleCut > 0 && ref > 0 && pass < 3; pass++) {
    const cut = idleBranches(S.world, gen.graph, idleCut * ref);
    if (!cut.size) break;
    const dropEdge = new Uint8Array(gen.graph.edges.length);
    for (const bi of cut) for (const ei of S.world.branches[bi].edges) dropEdge[ei] = 1;
    const next = { ...gen, graph: pruneDeadEnds({ nodes: gen.graph.nodes, edges: gen.graph.edges.filter((_, i) => !dropEdge[i]) }) };
    const S2 = settle(next, kind, { ...T.phys, ...physParams }, settleTime);
    if (settledOk(S, gen) && !settledOk(S2, next)) break;
    trimmed += S.world.branches.length - S2.world.branches.length; gen = next; S = S2;
  }
  const { world, startY, creep } = S; const R = gen.boulder.r;
  // calibrate: most loaded rod sits at startUtil of its strength
  const su = startUtil ?? T.startUtil;
  let maxStress = 0;
  for (const r of world.rods) if (r.alive && !r.debris && !r.hidden) maxStress = Math.max(maxStress, r.utilS * world.sigma);
  world.sigma = maxStress / su;
  for (const r of world.rods) r.utilS *= 1 / world.sigma * (world.sigma === 0 ? 0 : 1) * 1; // recomputed next tick
  for (let i = 0; i < 5; i++) world.tick();
  world.breakEnabled = true;
  world.step = 0;
  world.events = [];
  const bb = bounds(world.parts.filter((q) => !q.hidden));
  const B = world.boulder;
  const { extent, sink } = settleStats(S, gen);
  const valid = settledOk(S, gen);
  const view = gen.scene?.view;
  const level = {
    seed, kind, tier, world, gen, scene: gen.scene?.kind || 'mound', terrain: S.terrain, viewBand: gen.scene?.viewBand ?? 0.08,
    bounds: {
      x0: Math.min(bb.x0, B.x - R, view ? view.x0 : Infinity), x1: Math.max(bb.x1, B.x + R, view ? view.x1 : -Infinity),
      y0: view ? Math.min(bb.y0, view.y0) : 0, y1: Math.max(bb.y1, B.y + R, view ? view.y1 : -Infinity),
    },
    restY: B.y, creep, sink, height: extent, valid, meta: { ...gen.meta, branches: world.branches.length, trimmed, rods: world.rods.length, particles: world.parts.length },
  };
  world.restY = B.y; world.structH = level.height;
  return level;
}

// The most weight any branch carries (in stone weights; read from its most loaded rod).
function branchShares(world) {
  const share = new Float64Array(world.branches.length);
  for (const r of world.rods) if (r.alive && !r.hidden && r.branch >= 0) share[r.branch] = Math.max(share[r.branch], r.shareS);
  return share;
}
function busiestShare(world) { let top = 0; for (const s of branchShares(world)) top = Math.max(top, s); return top; }
// Ids of branches carrying less than `limit`, leaving out seat strands (any branch made from an edge that
// touches a node marked keep, which is where the stone sits).
function idleBranches(world, graph, limit) {
  const out = new Set();
  branchShares(world).forEach((s, i) => {
    if (s >= limit) return;
    const seat = world.branches[i].edges.some((e) => graph.nodes[graph.edges[e].a].keep || graph.nodes[graph.edges[e].b].keep);
    if (!seat) out.add(i);
  });
  return out;
}

// How far the stone sank while settling, and the structure's own height (ground to top, or the bottom of a
// hanging net to the beam).
function settleStats(S, gen) {
  const bb = bounds(S.world.parts.filter((q) => !q.hidden)); const B = S.world.boulder, R = gen.boulder.r;
  return { extent: Math.max(bb.y1, B.y + R) - (gen.scene ? bb.y0 : 0), sink: S.startY - B.y };
}
// Settled properly: the stone stopped moving, is not on rock, and did not sink deep into the web.
function settledOk(S, gen) {
  const B = S.world.boulder; const { extent, sink } = settleStats(S, gen);
  return S.creep < 0.01 && !B.grounded && sink < Math.max(1.0, 0.25 * extent) && Math.abs(B.vx) + Math.abs(B.vy) < 0.05;
}

// Build the physics world from a generated graph and let the stone settle onto it, with breaking off.
function settle(gen, kind, phys, settleTime) {
  const b = build(gen.graph, { segLen: 0.5, smoothIters: kind === 'mold' ? 3 : 2 });
  // Scenes grow the web round a stone-shaped hollow. The seat strands are a little thicker than the gap left
  // for them, so start the stone at the lowest height above its seat where it touches nothing (usually ~0.1 up);
  // starting it overlapping would fling it out. A hanging net also has strands above, so only go as high as needed.
  // Without a seat (the tree, the practice arch), drop it straight down onto the structure.
  const R = gen.boulder.r, bx = gen.boulder.x, seatY = gen.boulder.seatY;
  let startY;
  if (seatY != null) {
    const depth = (y) => { let m = 0; for (const r of b.rods) { if (r.hidden) continue; m = Math.max(m, R + r.t / 2 - segDist(bx, y, b.particles[r.a], b.particles[r.b])); } return m; };
    let best = { h: 0, d: depth(seatY) };
    for (let h = 0.01; h <= 1.2 && best.d > 0; h += 0.01) { const d = depth(seatY + h); if (d < best.d) best = { h, d }; }
    startY = seatY + best.h + 0.02;
  } else {
    let topY = 0;
    for (const q of b.particles) if (!q.hidden && Math.abs(q.x - bx) < R * 0.9) topY = Math.max(topY, q.y);
    startY = topY + R + 0.25;
  }
  const terrain = gen.scene?.terrain || FLOOR;
  const world = new World(b, { x: bx, y: startY, r: R }, phys, terrain);
  world.breakEnabled = false;
  const steps = Math.round(settleTime / world.p.dt);
  const saveDamp = world.p.damping; world.p.damping = 6;
  let yMark = 0;
  for (let i = 0; i < steps; i++) { world.tick(); if (i === steps - 61) yMark = world.boulder.y; }
  const creep = Math.hypot(world.boulder.y - yMark, 0);
  world.p.damping = saveDamp;
  for (let i = 0; i < 30; i++) world.tick();
  return { world, startY, creep, terrain };
}

function segDist(px, py, a, b) {
  const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey || 1e-9;
  const s = Math.max(0, Math.min(1, ((px - a.x) * ex + (py - a.y) * ey) / l2));
  return Math.hypot(px - a.x - ex * s, py - a.y - ey * s);
}

// Fail if the boulder has lost all contact for failNoContact s, dropped too far, or touched any rock.
export const RULES = { failDrop: 0.12, failNoContact: 0.5 };
export function checkFail(level, rules = RULES) {
  const w = level.world, B = w.boulder;
  if (B.held) return null;
  if (B.grounded) return 'ground';
  if (B.y < level.restY - Math.max(rules.failDrop * level.height, 0.7 * B.r)) return 'drop';
  if ((w.step - B.lastContactStep) * w.p.dt > rules.failNoContact && w.step > 10) return 'nocontact';
  return null;
}

// Daily level: try sub-seeds until one settles with the boulder held still.
import { seedFor } from './daily.js';
export function makeDailyLevel({ dayIndex, tier, kind, maxTries = 8, ...rest }) {
  let L = null;
  for (let sub = 0; sub < maxTries; sub++) {
    L = makeLevel({ seed: seedFor(dayIndex, tier, sub), kind, tier, ...rest });
    L.sub = sub;
    if (L.valid) return L;
  }
  return L;
}

// The tutorial structure, the same for everyone: two legs and a middle prop under a short beam, a loose twig,
// and a hair-thin strand beside the right leg. Edges carry names so the tutorial can point at them.
// Tested in Node at TUTORIAL_STRAIN: cutting the twig and then the prop is safe (no strand past 81% of its
// breaking load); cutting the right leg then leaves the thin strand far past its limit, so it creaks, snaps
// about 0.4 s later, more snaps follow, and the stone drops about 1.1 s after the cut.
export const TUTORIAL_STRAIN = 0.7;
export function tutorialGen() {
  const N = (x, y, anchor = false) => ({ x, y, anchor });
  // 0 left foot, 1 right foot, 2 middle foot, 3 thin strand's foot, 4-5 shoulders, 6-7 under the stone, 8 hub, 9 twig tip
  const nodes = [N(-1.8, 0, true), N(1.5, 0, true), N(0, 0, true), N(2.7, 0, true), N(-1.5, 2.3), N(1.45, 2.3), N(-0.75, 3.6), N(0.75, 3.6), N(0, 2.65), N(-2.75, 3.15)];
  const E = (a, b, t, name) => ({ a, b, t, name });
  const edges = [E(0, 4, 0.3, 'left leg'), E(1, 5, 0.3, 'right leg'), E(3, 5, 0.03, 'thin strand'), E(4, 6, 0.24, 'left arm'), E(5, 7, 0.24, 'right arm'), E(6, 7, 0.22, 'beam'),
    E(2, 8, 0.22, 'prop'), E(8, 6, 0.2, 'hub left'), E(8, 7, 0.2, 'hub right'), E(4, 9, 0.1, 'twig')];
  return { graph: { nodes, edges }, boulder: { x: 0, y: 5.4, r: 0.85 }, meta: { kind: 'tutorial' } };
}
// The branch made from the edge with this name, in a level built from tutorialGen().
export function branchNamed(level, name) {
  const edges = level.gen.graph.edges;
  return level.world.branches.findIndex((b) => b.edges.some((e) => edges[e].name === name));
}
