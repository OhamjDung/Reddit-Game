import { makeLevel, checkFail } from '../src/core/level.js';
for (const kind of ['tree', 'mold']) for (const tier of ['easy', 'medium', 'hard']) for (const seed of [1, 2, 3]) {
  const t0 = performance.now();
  const L = makeLevel({ seed, kind, tier });
  const t1 = performance.now();
  const w = L.world;
  let f = null; for (let i = 0; i < 120 && !f; i++) { w.tick(); f = checkFail(L); }
  const t2 = performance.now();
  const maxU = Math.max(...w.rods.filter(r => r.alive && !r.debris).map(r => r.utilS));
  console.log(kind, tier, seed, JSON.stringify(L.meta), 'boulderY', L.restY.toFixed(2), 'H', L.height.toFixed(2), 'fail', f, 'maxU', maxU.toFixed(2), 'gen+settle ms', (t1 - t0).toFixed(0), '2s sim ms', (t2 - t1).toFixed(0));
}
