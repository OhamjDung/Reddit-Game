import { generateTree } from '../src/core/gen-tree.js';
import { generateMold } from '../src/core/gen-mold.js';
import { build } from '../src/core/graph.js';
import { World } from '../src/core/physics.js';
// sag = how far the top node drops under self weight + boulder, relative to height
function sag(kind, seed, phys) {
  const gen = kind === 'tree' ? generateTree(seed) : generateMold(seed);
  const b = build(gen.graph, { segLen: 0.5 });
  let top = 0, ti = 0; b.particles.forEach((p, i) => { if (Math.abs(p.x - gen.boulder.x) < 1 && p.y > top) { top = p.y; ti = i; } });
  const w = new World(b, { x: gen.boulder.x, y: top + gen.boulder.r + 0.2, r: gen.boulder.r }, phys);
  w.breakEnabled = false; w.p.damping = 6;
  const t0 = performance.now();
  for (let i = 0; i < 180; i++) w.tick();
  const ms = performance.now() - t0;
  let md = 0; b.particles.forEach((p, i) => { const q = w.parts[i]; md = Math.max(md, Math.hypot(q.x - p.x, q.y - p.y)); });
  return { drop: (md / top).toFixed(3), ms: (ms / 180).toFixed(2) };
}
for (const sub of [24, 64]) for (const bendE of [6e4, 1e6, 1e7]) for (const E of [4e5, 4e6]) {
  const r = [1, 2, 3, 4].map((s) => sag('tree', s, { substeps: sub, bendE, E }));
  const m = [1, 2].map((s) => sag('mold', s, { substeps: sub, bendE, E }));
  console.log(`sub ${sub} bendE ${bendE} E ${E} tree`, r.map((x) => x.drop).join(' '), 'mold', m.map((x) => x.drop).join(' '), 'ms/frame', r[0].ms);
}
