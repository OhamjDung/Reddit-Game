// Primeline Complete: for a range of seeds, build a board and check it independently with the plain solver:
// exactly one line of any length makes the target, it uses every tile, and a route of 2+ lines exists.
import { generateComplete, opCounts } from '../src/core/generator.js';
import { solve } from '../src/core/solver.js';
import { evaluate, canCommit } from '../src/core/evaluate.js';
const [a = 1, b = 12] = process.argv.slice(2).map(Number);
let pass = 0, fail = 0; const ms = []; const tot = { '+': 0, '−': 0, '×': 0, '÷': 0 };
for (let seed = a; seed <= b; seed++) {
  const t0 = Date.now(); const B = generateComplete(seed); const t = Date.now() - t0; ms.push(t);
  if (!B) { fail++; console.log('FAIL', seed, 'no board'); continue; }
  const n = B.tiles.length; const toks = B.solution.map((i) => B.tiles[i]);
  const all = solve(B, B.target, { maxLen: n, maxJoin: 15, budget: 2e10, collect: 10 });
  const good = !all.aborted && all.solutions === 1 && all.found[0].length === n && new Set(B.solution).size === n && evaluate(toks).value === B.target && canCommit(toks) && B.multiLines >= 2;
  good ? pass++ : fail++;
  for (const [k, v] of Object.entries(opCounts(B.tiles))) tot[k] += v;
  console.log(good ? 'ok  ' : 'FAIL', `seed ${seed}: make ${B.target}; lines that make it: ${all.solutions} (${all.found.map((p) => p.length + ' tiles').join(', ')}); ${all.paths.toLocaleString()} lines checked; route of ${B.multiLines} lines; ${t} ms`);
}
ms.sort((x, y) => x - y);
console.log(`${pass} passed, ${fail} failed; build time median ${ms[ms.length >> 1]} ms, max ${ms[ms.length - 1]} ms; operators ${JSON.stringify(tot)}`);
process.exit(fail ? 1 : 0);
