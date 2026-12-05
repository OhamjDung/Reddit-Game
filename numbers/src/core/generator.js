// Board generator. Plants a hidden one-line solution, fills the rest, then uses the solver to make sure
// the target has few one-line solutions (fewer = harder) and that a multi-line fallback route exists.
import { makeRng } from './rng.js';
import { OPS, evaluate, isPrime } from './evaluate.js';
import { neighbours, solve } from './solver.js';

export const NUM_DEFAULTS = {
  cols: 6, rows: 6, solLen: 7, targetDigits: 3, opFrac: 0.36,
  wPlus: 3, wMinus: 2, wTimes: 3, wDiv: 1,
  primeTile: 2.5,      // weight of digits 2,3,5,7 relative to others
  primeTarget: 3,      // score bonus for a prime target
  primePieces: 1,      // score bonus per prime piece when the target is split into 2-digit pieces
  joinProb: 0.2,       // chance the planted solution joins two digits into one number
  maxSolutions: 3,     // reject boards with more one-line solutions than this
  needNegative: 0,     // 1 = planted solution must dip below zero
  needFloor: 0,        // 1 = planted solution must use a rounding-down division
  tries: 30,
  repairRounds: 40,
  repairBatch: 6,
};
export const NUM_TIERS = {
  easy:   { cols: 5, rows: 5, solLen: 5, targetDigits: 2, wDiv: 0, wMinus: 1, maxSolutions: 8, primeTarget: 1 },
  medium: { cols: 6, rows: 6, solLen: 7, targetDigits: 3, wDiv: 0.6, maxSolutions: 3 },
  hard:   { cols: 6, rows: 7, solLen: 9, targetDigits: 4, wDiv: 1.2, maxSolutions: 3, primeTarget: 4 },
};

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
function pickW(rng, items, w) { let s = 0; for (const x of w) s += x; let r = rng() * s; for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; } return items[items.length - 1]; }

function randomWalk(rng, cols, rows, len) {
  const nb = neighbours(cols, rows);
  for (let attempt = 0; attempt < 200; attempt++) {
    const path = [rng.int(0, cols * rows - 1)]; const used = new Set(path);
    const step = () => {
      if (path.length === len) return true;
      const opts = nb[path[path.length - 1]].filter((j) => !used.has(j));
      for (let k = opts.length - 1; k > 0; k--) { const r = rng.int(0, k); [opts[k], opts[r]] = [opts[r], opts[k]]; }
      for (const j of opts) { path.push(j); used.add(j); if (step()) return true; path.pop(); used.delete(j); }
      return false;
    };
    if (step()) return path;
  }
  return null;
}

function slotTypes(rng, len, joinProb) {
  for (let a = 0; a < 100; a++) {
    const t = ['D']; let group = 1;
    while (t.length < len) {
      if (t[t.length - 1] === 'O') { t.push('D'); group = 1; }
      else if (group < 2 && rng() < joinProb) { t.push('D'); group++; }
      else { t.push('O'); group = 0; }
    }
    if (t[t.length - 1] === 'D') return t;
  }
  return null;
}

export function generateBoard(seed, params = {}) {
  const P = { ...NUM_DEFAULTS, ...params };
  const rng = makeRng(seed);
  const { cols, rows } = P;
  const opW = [P.wPlus, P.wMinus, P.wTimes, P.wDiv];
  const digW = DIGITS.map((d) => ('2357'.includes(d) ? P.primeTile : 1));
  const lo = Math.pow(10, P.targetDigits - 1), hi = Math.pow(10, P.targetDigits);
  let bestBoard = null;
  for (let attempt = 0; attempt < P.tries; attempt++) {
    const walk = randomWalk(rng, cols, rows, P.solLen); if (!walk) continue;
    const types = slotTypes(rng, P.solLen, P.joinProb); if (!types) continue;
    // choose solution tokens: sample many, keep the best-scoring target
    let best = null;
    for (let k = 0; k < 1500; k++) {
      const toks = types.map((ty) => (ty === 'D' ? pickW(rng, DIGITS, digW) : pickW(rng, OPS, opW)));
      // running values for negative / floor checks
      let acc = null, op = null, num = '', dipped = false, floored = false;
      for (const t of toks) { if (OPS.includes(t)) { const n = +num; if (op === '÷' && acc % n !== 0) floored = true; acc = acc === null ? n : op === '+' ? acc + n : op === '−' ? acc - n : op === '×' ? acc * n : Math.floor(acc / n); if (acc < 0) dipped = true; op = t; num = ''; } else num += t; }
      if (toks.some((t, i) => (t === '×' || t === '÷') && toks[i + 1] === '1' && (i + 2 >= toks.length || OPS.includes(toks[i + 2])))) continue;
      const v = evaluate(toks).value;
      if (op === '÷' && acc % +num !== 0) floored = true;
      if (!(v >= lo && v < hi) || String(v).includes('0')) continue;
      if (P.needNegative && !dipped) continue;
      if (P.needFloor && !floored) continue;
      const s = String(v);
      // don't let the target sit in plain sight as a run of digits on the path
      if (toks.filter((t) => !OPS.includes(t)).join('').includes(s)) continue;
      let score = rng() * 0.5;
      if (isPrime(v)) score += P.primeTarget;
      for (let i = 0; i + 2 <= s.length; i += 2) if (isPrime(+s.slice(i, i + 2))) score += P.primePieces;
      if (!best || score > best.score) best = { toks, v, score };
    }
    if (!best) continue;
    const tiles = new Array(cols * rows).fill(null);
    walk.forEach((cell, i) => (tiles[cell] = best.toks[i]));
    for (let i = 0; i < tiles.length; i++) if (tiles[i] === null) tiles[i] = rng() < P.opFrac ? pickW(rng, OPS, opW) : pickW(rng, DIGITS, digW);
    // fallback route: every digit of the target must exist as a tile often enough to be its own line
    const need = {}; for (const ch of String(best.v)) need[ch] = (need[ch] || 0) + 1;
    const onPath = new Set(walk);
    for (const [d, n] of Object.entries(need)) {
      let have = tiles.filter((t) => t === d).length;
      const free = tiles.map((t, i) => i).filter((i) => !onPath.has(i) && tiles[i] !== d);
      while (have < n && free.length) { const i = free.splice(rng.int(0, free.length - 1), 1)[0]; tiles[i] = d; have++; }
    }
    const board = { cols, rows, tiles, target: best.v, solution: walk, solutionTokens: best.toks };
    const maxJoin = P.targetDigits + 1;
    const key = walk.join(',');
    let r = null, stuck = false;
    for (let round = 0; round < P.repairRounds; round++) {
      r = solve(board, best.v, { maxLen: P.solLen, maxJoin, limitSolutions: 60, collect: 60, budget: 4e7 });
      if (r.aborted && r.solutions < 60) break;
      if (r.solutions <= P.maxSolutions) break;
      // change one tile on each of several alternative solutions (never a tile of the planted one)
      const alts = r.found.filter((p) => p.join(',') !== key);
      let changed = 0;
      for (const p of alts) {
        if (changed >= P.repairBatch) break;
        const cells = p.filter((c) => !onPath.has(c));
        if (!cells.length) { stuck = true; break; }
        const c = cells[rng.int(0, cells.length - 1)];
        const cur = tiles[c];
        if (!OPS.includes(cur) && need[cur] && tiles.filter((t) => t === cur).length <= need[cur]) continue;
        let nt = cur;
        for (let k = 0; k < 10 && nt === cur; k++) nt = OPS.includes(cur) ? pickW(rng, OPS, opW) : pickW(rng, DIGITS, digW);
        tiles[c] = nt; changed++;
      }
      if (stuck) break;
      if (round === 12 && r.solutions > P.maxSolutions * 8 + 10) { stuck = true; break; }
    }
    if (!r) continue;
    if (stuck && bestBoard) continue;
    const full = solve(board, best.v, { maxLen: P.solLen, maxJoin, budget: 2e8 });
    board.solutions = full.solutions; board.searchSpace = full.aborted ? null : full.paths; board.attempt = attempt;
    if (full.solutions <= P.maxSolutions && !full.aborted) return board;
    if (!bestBoard || full.solutions < bestBoard.solutions) bestBoard = board;
  }
  if (bestBoard) return bestBoard;
  // nothing met the bar: relax and try again
  return params.__relaxed ? null : generateBoard(seed + 1, { ...params, maxSolutions: (P.maxSolutions + 1) * 3, __relaxed: true });
}
