import { makeLevel } from '../src/core/level.js';
import { Run, replay } from '../src/core/rules.js';
import { makeRng } from '../src/core/rng.js';
import { SCENES } from '../src/core/scenes.js';
let pass = 0, fail = 0;
const CASES = [['tree', 'mound'], ...SCENES.map((s) => ['mold', s])];
for (const [kind, scene] of CASES) for (const seed of [11, 12]) {
  const args = { seed, kind, scene, tier: 'medium' };
  const L = makeLevel(args); const run = new Run(L); const rng = makeRng(seed);
  // play: a cut every ~0.5-1.2 s on a random standing branch, until failure or 40 s
  let next = 30;
  while (!run.failed && L.world.step < 2400) {
    if (L.world.step === next) { const live = L.world.branches.filter((b) => !b.removed); if (live.length) run.cut(rng.pick(live).id); next += 30 + Math.floor(rng() * 40); }
    run.tick();
  }
  for (let i = 0; i < 360 && !run.failed; i++) run.tick();
  const r = replay(() => makeLevel(args), run.cuts);
  const same = Math.abs(r.score - run.safe) < 1e-12;
  same ? pass++ : fail++;
  console.log(kind, kind === 'mold' ? scene : '', seed, 'live', run.safe.toFixed(4), 'replay', r.score.toFixed(4), same ? 'MATCH' : 'DIFF', 'cuts', run.cuts.length, 'failed', run.failed);
}
console.log(`${pass} match, ${fail} differ`);
