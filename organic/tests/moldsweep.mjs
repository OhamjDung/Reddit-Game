import { generateMold } from '../src/core/gen-mold.js';
import { build } from '../src/core/graph.js';
for (const spacing of [0.8, 0.7]) for (const mu of [0.8, 0.9, 1.0]) for (const prune of [0.005, 0.01, 0.02]) {
  const br = []; for (let s = 1; s <= 8; s++) { const g = generateMold(s * 7919, { spacing, mu, prune }); br.push(build(g.graph).branches.length); }
  br.sort((a, b) => a - b);
  console.log(`spacing ${spacing} mu ${mu} prune ${prune}: branches min ${br[0]} med ${br[4]} max ${br[7]}`);
}
