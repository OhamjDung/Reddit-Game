// For every board in the daily table: after the 3-tile minimum, is there still a route with 2+ lines,
// and how many one-line answers are left?
import { DAILY_TABLE } from '../src/core/daily-table.js';
import { solve, multiLineRoute } from '../src/core/solver.js';
import { evaluate, formula } from '../src/core/evaluate.js';
const rows = { easy: [], medium: [], hard: [] };
for (const [iso, row] of Object.entries(DAILY_TABLE)) for (const [tier, b0] of Object.entries(row)) {
  const b = { ...b0, tiles: [...b0.tiles] }; const t0 = Date.now();
  const one = solve(b, b.target, { maxLen: b.solution.length, maxJoin: String(b.target).length + 1, budget: 2e8 });
  const m = multiLineRoute(b, b.target, { maxLen: 6, maxLines: 4, maxJoin: 3, budget: 3e7 });
  rows[tier].push({ iso, target: b.target, oneLine: one.solutions, was: b.solutions, multi: m ? m.lines.length : null, ex: m ? m.lines.map((l) => formula(l.map((c) => b.tiles[c])) + '=' + evaluate(l.map((c) => b.tiles[c])).value).join(' | ') : '', ms: Date.now() - t0 });
}
for (const [tier, r] of Object.entries(rows)) {
  const none = r.filter((x) => x.multi === null);
  console.log(`${tier}: one-line answers now ${Math.min(...r.map((x) => x.oneLine))}-${Math.max(...r.map((x) => x.oneLine))} (were ${Math.min(...r.map((x) => x.was))}-${Math.max(...r.map((x) => x.was))}); multi-line route found on ${r.length - none.length}/${r.length}; fewest lines: ${JSON.stringify(r.map((x) => x.multi))}`);
  for (const x of r.slice(0, 2)) console.log(`   e.g. ${x.iso} make ${x.target}: ${x.ex}  (${x.ms} ms)`);
  for (const x of none) console.log(`   NONE ${x.iso} make ${x.target}`);
}
