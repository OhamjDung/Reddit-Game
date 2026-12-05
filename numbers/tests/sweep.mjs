// Difficulty sweep: per tier, solution counts, search-space size and generation time over a range of days.
// Also re-checks every guarantee: the planted path really evaluates to the target, and each target digit has a tile.
import { generateBoard, NUM_TIERS } from '../src/core/generator.js';
import { seedFor } from '../src/core/daily.js';
import { evaluate } from '../src/core/evaluate.js';
const [a = 336, b = 351] = process.argv.slice(2).map(Number); const tiers = (process.argv[4] || 'easy,medium,hard').split(',');
for (const tier of tiers) {
  const rows = [];
  for (let d = a; d <= b; d++) {
    const t0 = Date.now(); const B = generateBoard(seedFor(d, tier), NUM_TIERS[tier]); const ms = Date.now() - t0;
    const v = evaluate(B.solution.map((c) => B.tiles[c])).value;
    const digitsOk = [...String(B.target)].every((ch) => B.tiles.includes(ch));
    rows.push({ d, target: B.target, sols: B.solutions, space: B.searchSpace, ms, v, ok: v === B.target && digitsOk });
  }
  const s = rows.map((r) => r.sols).sort((x, y) => x - y); const ms = rows.map((r) => r.ms).sort((x, y) => x - y);
  console.log(`${tier.padEnd(6)} sols median ${s[s.length >> 1]} max ${s[s.length - 1]} | within bar ${rows.filter((r) => r.sols <= NUM_TIERS[tier].maxSolutions).length}/${rows.length} | space median ${rows.map((r) => r.space).sort((x, y) => x - y)[rows.length >> 1]} | gen ms median ${ms[ms.length >> 1]} max ${ms[ms.length - 1]} | guarantees ${rows.every((r) => r.ok) ? "ok" : "FAILED on days " + rows.filter((r) => !r.ok).map((r) => r.d + ":" + r.target + "/v" + r.v).join(" ")}`);
}
