import { generateBoard, NUM_TIERS } from '../src/core/generator.js';
import { seedFor } from '../src/core/daily.js';
for (const flip of [0.3, 0.6]) for (const tier of ['medium', 'hard']) {
  const r = []; for (let d = 336; d < 348; d++) { const t0 = Date.now(); const B = generateBoard(seedFor(d, tier), { ...NUM_TIERS[tier], repairFlip: flip }); r.push([B.solutions, B.searchSpace, Date.now() - t0, B.tiles.filter((t) => '+−×÷'.includes(t)).length / B.tiles.length]); }
  const med = (k) => r.map((x) => x[k]).sort((a, b) => a - b)[r.length >> 1];
  console.log(`flip ${flip} ${tier.padEnd(6)} within ${r.filter((x) => x[0] <= NUM_TIERS[tier].maxSolutions).length}/12  space median ${med(1)}  ms median ${med(2)} max ${Math.max(...r.map((x) => x[2]))}  op share ${med(3).toFixed(2)}`);
}
