import { makeLevel, checkFail } from '../src/core/level.js';
import { SCENES } from '../src/core/scenes.js';
const CASES = [['tree', 'mound'], ...SCENES.map((s) => ['mold', s])];
for (const [kind, scene] of CASES) for (const tier of ['easy', 'medium', 'hard']) for (const seed of [1, 2]) {
  const t0 = performance.now();
  const L = makeLevel({ seed, kind, scene, tier });
  const t1 = performance.now();
  const w = L.world;
  let f = null; for (let i = 0; i < 120 && !f; i++) { w.tick(); f = checkFail(L); }
  const t2 = performance.now();
  const maxU = Math.max(...w.rods.filter(r => r.alive && !r.debris).map(r => r.utilS));
  console.log(kind, kind === 'mold' ? scene : '', tier, seed, 'valid', L.valid, JSON.stringify(L.meta), 'boulderY', L.restY.toFixed(2), 'H', L.height.toFixed(2), 'fail', f, 'maxU', maxU.toFixed(2), 'gen+settle ms', (t1 - t0).toFixed(0), '2s sim ms', (t2 - t1).toFixed(0));
}
