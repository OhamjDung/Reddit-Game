// For every board in the daily table: after the 3-tile minimum, is there still a route with 2+ lines,
// and how many one-line answers are left?
import { DAILY_TABLE } from '../src/core/daily-table.js';
import { solve, multiLineRoute } from '../src/core/solver.js';
import { evaluate, formula } from '../src/core/evaluate.js';
// Any level in the table is checked (easy, medium, hard, complete). A one-line count whose search ran out of
// budget is only a lower bound, so those boards are listed instead of being counted as checked.
const rows = {};
for (const [iso, row] of Object.entries(DAILY_TABLE)) for (const [tier, b0] of Object.entries(row)) {
  const b = { ...b0, tiles: [...b0.tiles] }; const t0 = Date.now();
  const one = solve(b, b.target, { maxLen: b.solution.length, maxJoin: String(b.target).length + 1, budget: 2e8 });
  const m = multiLineRoute(b, b.target, { maxLen: 6, maxLines: 4, maxJoin: 3, budget: 3e7 });
  (rows[tier] ||= []).push({ iso, target: b.target, oneLine: one.solutions, cut: !!one.aborted, was: b.solutions, multi: m ? m.lines.length : null, ex: m ? m.lines.map((l) => formula(l.map((c) => b.tiles[c])) + '=' + evaluate(l.map((c) => b.tiles[c])).value).join(' | ') : '', ms: Date.now() - t0 });
}
let bad = 0;
for (const [tier, r] of Object.entries(rows)) {
  const none = r.filter((x) => x.multi === null); const full = r.filter((x) => !x.cut);
  const off = full.filter((x) => x.oneLine !== x.was);
  bad += none.length + off.length;
  console.log(`${tier}: multi-line route found on ${r.length - none.length}/${r.length}; fewest lines ${Math.min(...r.map((x) => x.multi ?? 99))}-${Math.max(...r.map((x) => x.multi ?? 0))}; one-line answers recounted in full on ${full.length}/${r.length}, matching the table on ${full.length - off.length}`);
  for (const x of r.slice(0, 2)) console.log(`   e.g. ${x.iso} make ${x.target}: ${x.ex}  (${x.ms} ms)`);
  for (const x of none) console.log(`   NO ROUTE ${x.iso} make ${x.target}`);
  for (const x of off) console.log(`   COUNT DIFFERS ${x.iso} make ${x.target}: table ${x.was}, recount ${x.oneLine}`);
  if (full.length < r.length) console.log(`   search cut short (count not checked) on ${r.length - full.length}: ${r.filter((x) => x.cut).map((x) => x.iso).join(' ')}`);
}
process.exit(bad ? 1 : 0);
