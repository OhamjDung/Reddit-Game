// Seed -> playable level: generate, build physics, drop the boulder, settle, calibrate strength.
import { generateTree } from './gen-tree.js';
import { generateMold } from './gen-mold.js';
import { build, bounds } from './graph.js';
import { World } from './physics.js';

export const TIER_PARAMS = {
  easy:   { tree: { attractors: 170, roots: 3, propRoots: 3, maxFuse: 24, fuseDist: 1.0 }, mold: { spacing: 0.8, mu: 0.95, prune: 0.01 }, startUtil: 0.42 },
  medium: { tree: { attractors: 240, roots: 3, propRoots: 2, maxFuse: 20, fuseDist: 1.0 }, mold: { spacing: 0.75, mu: 0.98, prune: 0.01 }, startUtil: 0.55 },
  hard:   { tree: { attractors: 320, roots: 2, propRoots: 1, maxFuse: 14, fuseDist: 1.0 }, mold: { spacing: 0.7, mu: 1.02, prune: 0.015 }, startUtil: 0.68 },
};

export function makeLevel({ seed, kind, tier = 'medium', genParams = {}, physParams = {}, settleTime = 3.5, startUtil, gen: given }) {
  const T = TIER_PARAMS[tier] || TIER_PARAMS.medium;
  const gen = given || (kind === 'mold' ? generateMold(seed, { ...T.mold, ...genParams }) : generateTree(seed, { ...T.tree, ...genParams }));
  const b = build(gen.graph, { segLen: 0.5, smoothIters: kind === 'mold' ? 3 : 2 });
  // drop the boulder straight down onto the structure
  const R = gen.boulder.r;
  let topY = 0;
  for (const r of b.rods) {
    const pa = b.particles[r.a], pb = b.particles[r.b];
    for (const q of [pa, pb]) if (Math.abs(q.x - gen.boulder.x) < R * 0.9) topY = Math.max(topY, q.y);
  }
  const world = new World(b, { x: gen.boulder.x, y: topY + R + 0.25, r: R }, physParams);
  world.breakEnabled = false;
  const steps = Math.round(settleTime / world.p.dt);
  const saveDamp = world.p.damping; world.p.damping = 6;
  let yMark = 0;
  for (let i = 0; i < steps; i++) { world.tick(); if (i === steps - 61) yMark = world.boulder.y; }
  const creep = Math.hypot(world.boulder.y - yMark, 0);
  world.p.damping = saveDamp;
  for (let i = 0; i < 30; i++) world.tick();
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
  const valid = creep < 0.01 && !B.grounded && B.y - B.r > topY * 0.75 && Math.abs(B.vx) + Math.abs(B.vy) < 0.05;
  const level = {
    seed, kind, tier, world, gen, bounds: { x0: Math.min(bb.x0, B.x - R), x1: Math.max(bb.x1, B.x + R), y0: 0, y1: Math.max(bb.y1, B.y + R) },
    restY: B.y, creep, height: Math.max(bb.y1, B.y + R), valid, meta: { ...gen.meta, branches: world.branches.length, rods: world.rods.length, particles: world.parts.length },
  };
  world.restY = B.y; world.structH = level.height;
  return level;
}

// Fail if the boulder has lost all contact for failNoContact s, dropped too far, or hit the ground.
export const RULES = { failDrop: 0.12, failNoContact: 0.5 };
export function checkFail(level, rules = RULES) {
  const w = level.world, B = w.boulder;
  if (B.held) return null;
  if (B.grounded) return 'ground';
  if (B.y < level.restY - rules.failDrop * level.height) return 'drop';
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

// The first-visit practice structure: a small arch with two loose twigs.
export function practiceGen() {
  const N = (x, y, anchor = false) => ({ x, y, anchor });
  const nodes = [N(-1.7, 0, true), N(1.7, 0, true), N(-1.5, 2.3), N(1.5, 2.3), N(-0.75, 3.7), N(0.75, 3.7), N(-2.7, 3.1), N(2.6, 3.3), N(0, 2.9)];
  const E = (a, b, t) => ({ a, b, t });
  const edges = [E(0, 2, 0.3), E(1, 3, 0.3), E(2, 4, 0.24), E(3, 5, 0.24), E(4, 5, 0.2), E(2, 6, 0.1), E(3, 7, 0.1), E(2, 8, 0.12), E(8, 3, 0.12)];
  return { graph: { nodes, edges }, boulder: { x: 0, y: 5.4, r: 0.85 }, meta: { kind: 'practice' } };
}
