// Board generator. Plants a hidden one-line solution, fills the rest, then uses the solver to make sure
// the target has few one-line solutions (fewer = harder) and that a route of 2+ lines (each at least 3 tiles) exists,
// so finishing in more lines is always possible and the line count means something.
import { makeRng } from './rng.js';
import { OPS, evaluate, isPrime } from './evaluate.js';
import { neighbours, solve, multiLineRoute } from './solver.js';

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
  repairFlip: 0.3,     // chance a repaired tile switches between digit and operator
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
    // every digit of the target gets a tile of its own (this used to be the fallback route of one-tile lines;
    // with the 3-tile minimum the multi-line check further down is the real guarantee, this just keeps the digits around)
    const need = {}; for (const ch of String(best.v)) need[ch] = (need[ch] || 0) + 1;
    const onPath = new Set(walk);
    for (const [d, n] of Object.entries(need)) {
      let have = tiles.filter((t) => t === d).length;
      const free = tiles.map((t, i) => i).filter((i) => !onPath.has(i) && !(tiles[i] in need));
      while (have < n && free.length) { const i = free.splice(rng.int(0, free.length - 1), 1)[0]; tiles[i] = d; have++; }
    }
    const board = { cols, rows, tiles, target: best.v, solution: walk, solutionTokens: best.toks };
    const maxJoin = P.targetDigits + 1;
    const key = walk.join(',');
    let r = null, stuck = false, bestCount = Infinity, sinceBest = 0;
    const locked = (c) => { const t = tiles[c]; return !OPS.includes(t) && need[t] && tiles.filter((x) => x === t).length <= need[t]; };
    for (let round = 0; round < P.repairRounds; round++) {
      r = solve(board, best.v, { maxLen: P.solLen, maxJoin, limitSolutions: 60, collect: 60, budget: 4e7 });
      if (r.aborted && r.solutions < 60) { P.onLog?.(`a${attempt} r${round} aborted sols=${r.solutions}`); break; }
      if (r.solutions <= P.maxSolutions) break;
      // Alternative solutions that use only planted tiles can never be broken (we never touch the planted path).
      const alts = r.found.filter((p) => p.join(',') !== key);
      const unbreakable = alts.filter((p) => p.every((c) => onPath.has(c))).length;
      if (unbreakable + 1 > P.maxSolutions) { stuck = true; P.onLog?.(`a${attempt} r${round} stuck: ${unbreakable} alt solutions use only planted tiles`); break; }
      // Greedy hitting set: count how many alternatives pass through each changeable tile; change the busiest ones.
      const freq = new Map();
      for (const p of alts) for (const c of p) if (!onPath.has(c) && !locked(c)) freq.set(c, (freq.get(c) || 0) + 1);
      const hubs = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, P.repairBatch);
      for (const [c] of hubs) {
        if (locked(c)) continue; // re-check: an earlier hub this round may have used up the spare copy
        const cur = tiles[c]; let nt = cur;
        // sometimes flip a digit to an operator or back: breaks joined-number routes much harder than a digit swap
        // only flip when it keeps the operator share near opFrac (too many operators shrinks the search space)
        const share = tiles.filter((t) => OPS.includes(t)).length / tiles.length;
        const flip = rng() < P.repairFlip && (OPS.includes(cur) ? share > P.opFrac - 0.04 : share < P.opFrac + 0.04);
        for (let k = 0; k < 10 && nt === cur; k++) nt = (OPS.includes(cur) !== flip) ? pickW(rng, OPS, opW) : pickW(rng, DIGITS, digW);
        tiles[c] = nt;
      }
      if (r.solutions < bestCount) { bestCount = r.solutions; sinceBest = 0; } else if (++sinceBest >= 8) { stuck = true; P.onLog?.(`a${attempt} r${round} no progress, ${r.solutions} sols`); break; }
    }
    if (!r) continue;
    if (stuck && bestBoard) continue;
    const route = multiLineRoute(board, best.v, { maxLen: 6, maxLines: 4, maxJoin: 3, budget: 3e7 });
    if (!route) { P.onLog?.(`a${attempt} no multi-line route, rejected`); continue; }
    board.multiLines = route.lines.length;
    const full = solve(board, best.v, { maxLen: P.solLen, maxJoin, budget: 2e8 });
    P.onLog?.(`a${attempt} full: ${full.solutions} sols`); board.solutions = full.solutions; board.searchSpace = full.aborted ? null : full.paths; board.attempt = attempt;
    if (full.solutions <= P.maxSolutions && !full.aborted) return board;
    if (!bestBoard || full.solutions < bestBoard.solutions) bestBoard = board;
  }
  if (bestBoard) return bestBoard;
  // nothing met the bar: relax and try again
  return params.__relaxed ? null : generateBoard(seed + 1, { ...params, maxSolutions: (P.maxSolutions + 1) * 3, __relaxed: true });
}
