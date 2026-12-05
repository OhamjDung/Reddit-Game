import { generateBoard, NUM_TIERS } from '../src/core/generator.js';
import { solve } from '../src/core/solver.js';
import { formula } from '../src/core/evaluate.js';
for (const tier of ['easy', 'medium', 'hard']) for (const seed of [1, 2, 3]) {
  const t0 = performance.now(); const b = generateBoard(seed * 101, NUM_TIERS[tier]); const t1 = performance.now();
  const full = solve(b, b.target, { maxLen: NUM_TIERS[tier].solLen, maxJoin: NUM_TIERS[tier].targetDigits + 1, budget: 2e8 }); const t2 = performance.now();
  console.log(tier, seed, 'target', b.target, '=', formula(b.solutionTokens), '| sols', full.solutions, 'space', full.paths.toLocaleString(), 'attempt', b.attempt, `gen ${(t1 - t0).toFixed(0)}ms solve ${(t2 - t1).toFixed(0)}ms`);
}
