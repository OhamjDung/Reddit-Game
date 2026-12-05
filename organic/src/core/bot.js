// Practice bot that sets "par". Greedy: try the least-loaded branches first (heaviest first on ties),
// keep the first cut that doesn't bring the boulder down, repeat until every option fails.
import { Run } from './rules.js';

export function runBot(level, { lookahead = 3, settle = 1.6, maxCuts = 400, onProgress } = {}) {
  const run = new Run(level); const w = level.world;
  const settleSteps = Math.round(settle / w.p.dt);
  const trial = () => { for (let i = 0; i < settleSteps && !run.failed; i++) run.tick(); return !run.failed; };
  trial();
  for (let n = 0; n < maxCuts; n++) {
    const cands = w.branches.filter((b) => !b.removed).map((b) => {
      let u = 0; for (const ri of b.rods) { const r = w.rods[ri]; if (r.alive && !r.debris) u = Math.max(u, r.utilS); }
      return { id: b.id, u, m: b.mass };
    }).sort((a, b) => a.u - b.u || b.m - a.m);
    let ok = false;
    for (const c of cands.slice(0, lookahead)) {
      const snap = w.snapshot(); const st = { cuts: run.cuts.slice(), safe: run.safe, restSteps: run.restSteps };
      run.cut(c.id);
      if (trial()) { ok = true; break; }
      w.restore(snap); run.failed = null; run.cuts = st.cuts; run.safe = st.safe; run.restSteps = st.restSteps;
    }
    if (onProgress) onProgress(run.safe);
    if (!ok) break;
  }
  return { par: run.safe, cuts: run.cuts };
}
