import { makeDailyLevel } from '../src/core/level.js';
import { runBot } from '../src/core/bot.js';
const kinds = process.argv[2] ? [process.argv[2]] : ['tree', 'mold'];
for (const kind of kinds) for (const tier of ['easy', 'medium', 'hard']) {
  const pars = [];
  for (const day of [340, 341, 342, 343]) {
    const t0 = performance.now(); const L = makeDailyLevel({ dayIndex: day, kind, tier }); const r = runBot(L);
    pars.push(`${(r.par * 100).toFixed(0)}%/${r.cuts.length}c/${L.meta.branches}b/${((performance.now() - t0) / 1000).toFixed(1)}s${L.valid ? '' : '!'}`);
  }
  console.log(kind, tier, pars.join('  '));
}
