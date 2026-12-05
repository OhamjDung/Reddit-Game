import { generateTree } from '../src/core/gen-tree.js';
import { generateMold } from '../src/core/gen-mold.js';
import { build } from '../src/core/graph.js';
import { World } from '../src/core/physics.js';
function test(kind, seed, phys, segLen) {
  const gen = kind === 'tree' ? generateTree(seed) : generateMold(seed);
  const b = build(gen.graph, { segLen });
  let top = 0; b.particles.forEach((p) => { if (Math.abs(p.x - gen.boulder.x) < 1 && p.y > top) top = p.y; });
  const w = new World(b, { x: gen.boulder.x, y: top + gen.boulder.r + 0.05, r: gen.boulder.r }, phys);
  w.breakEnabled = false; w.p.damping = 4;
  const ys = []; const t0 = performance.now();
  for (let i = 0; i < 300; i++) { w.tick(); if (i % 60 === 59) ys.push(w.boulder.y); }
  const ms = (performance.now() - t0) / 300;
  return `${((top + gen.boulder.r + 0.05 - ys[4]) ).toFixed(2)}(creep ${(ys[2]-ys[4]).toFixed(3)})`;
}
for (const ratio of [2.2, 0.8]) for (const segLen of [0.5, 0.8]) for (const sub of [48, 96]) {
  console.log(`ratio ${ratio} seg ${segLen} sub ${sub}`, 'tree', [1,2,3].map(s => test('tree', s, { boulderMassRatio: ratio, substeps: sub }, segLen)).join(' '), 'mold', [1,2].map(s => test('mold', s, { boulderMassRatio: ratio, substeps: sub }, segLen)).join(' '));
}
