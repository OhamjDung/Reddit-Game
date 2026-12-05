// A run: cuts, failure, and the score that counts.
// Score = % of structure mass removed, banked only when the structure is at rest
// (no creaking, low motion). If a cut sets off a collapse, the score is what was banked before it.
import { checkFail, RULES } from './level.js';

export class Run {
  constructor(level, rules = RULES) {
    this.level = level; this.world = level.world; this.rules = rules;
    this.cuts = []; this.failed = null; this.failStep = -1; this.safe = 0; this.restSteps = 0;
  }
  cut(branchId) {
    if (this.failed) return false;
    const ok = this.world.cutBranch(branchId);
    if (ok) { this.cuts.push([this.world.step, branchId]); this.restSteps = 0; }
    return ok;
  }
  tick() {
    const w = this.world;
    w.tick();
    if (!this.failed) {
      const f = checkFail(this.level, this.rules);
      if (f) { this.failed = f; this.failStep = w.step; w.events.push({ type: 'fail', why: f }); return; }
      const calm = w.kinetic() < 0.02 && !w.anyCreaking();
      this.restSteps = calm ? this.restSteps + 1 : 0;
      if (this.restSteps === 20) { const s = w.removedFraction(); if (s > this.safe) { this.safe = s; w.events.push({ type: 'bank', score: s }); } }
    }
  }
  get live() { return this.world.removedFraction(); }
  get settled() { return this.restSteps >= 20; }
}

// Re-run a list of [step, branch] cuts on a fresh level. Used by the server to score a submission.
export function replay(makeLevelFn, cuts, { tail = 6 } = {}) {
  const level = makeLevelFn();
  const run = new Run(level);
  let k = 0; const end = (cuts.length ? cuts[cuts.length - 1][0] : 0) + Math.round(tail / level.world.p.dt);
  while (level.world.step < end && !run.failed) {
    while (k < cuts.length && cuts[k][0] === level.world.step) run.cut(cuts[k++][1]);
    run.tick();
  }
  return { score: run.safe, failed: run.failed, cuts: run.cuts.length };
}
