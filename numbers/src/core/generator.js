// Board generator. Fills a board with operators spread out (no walls you cannot cross) and held near fixed shares,
// then picks the hidden one-line answer: a winding line covering at least a third of the tiles. No short line (up to
// half the answer's length) may make its value, so there is no easy pattern; a few longer lines may, and they count as
// answers. The answer stays easy to work out in your head: its running total never has more digits than the target,
// and it joins at most 2 digits into one number. One search pass over every line up to the answer's length finds
// which values qualify; a second search finds a winding line that makes one of them.
// A route of 2+ lines (each at least 3 tiles) must also exist, so finishing in more lines is always possible.
// Primeline Complete is the same thing with the answer length set to every tile on the board.
import { makeRng } from './rng.js';
import { OPS, evaluate, isPrime, isOp, MIN_LINE } from './evaluate.js';
import { neighbours, valueCensus, findLines, multiLineRoute, forEachLine } from './solver.js';

export const NUM_DEFAULTS = {
  cols: 6, rows: 6,
  lenFrac: 1 / 3,      // the answer covers at least this share of the tiles
  solLen: 0,           // answer length in tiles; 0 = from lenFrac
  targetDigits: 6, opFrac: 0.44,
  // share of each operator among all operators (held there while filling the board)
  mixPlus: 0.18, mixMinus: 0.17, mixTimes: 0.37, mixDiv: 0.28,
  primeTile: 2.5,      // weight of digits 2,3,5,7 relative to others
  primeTarget: 3,      // score bonus for a prime target
  primePieces: 1,      // score bonus per prime piece when the target is split into 2-digit pieces
  maxSolutions: 3,     // most one-line answers allowed, of any length
  easyFrac: 0.5,       // no line of up to this share of the answer's length may make the target (no easy pattern);
                       // longer lines may, and count as answers
  // keep the answer easy to work out in your head
  maxJoinAns: 2,       // the answer joins at most this many digits into one number
  runDigits: 0,        // the answer's running total never has more digits than this (0 = the target's digits)
  // shape of the answer
  maxStraight: 3,      // longest straight run, in tiles
  minTurnFrac: 0.45,   // share of steps that must change direction
  minSpan: 0.6,        // the answer must reach across this share of the columns and of the rows
  // no walls of operators
  maxOpGroup: 3,       // biggest group of operators touching side by side
  max2x2Ops: 2,        // most operators in any 2×2 square
  minDigitNb: 2,       // every operator touches at least this many digits (so a line can pass through it)
  needNegative: 0,     // 1 = the answer must dip below zero on the way
  needFloor: 0,        // 1 = the answer must use a rounding-down division
  tries: 12,           // boards to fill before giving up
  candidates: 24,      // answer lines to compare per board (the best-scoring one is kept)
  budget: 4e9,         // solver node budget per search
};
export const NUM_TIERS = {
  easy:   { cols: 5, rows: 5, targetDigits: 3, maxSolutions: 4, primeTarget: 1 },
  medium: { cols: 5, rows: 5, targetDigits: 4, maxSolutions: 3 },
  hard:   { cols: 5, rows: 6, targetDigits: 5, maxSolutions: 3, primeTarget: 4 },
};
// Primeline Complete: a 4×5 board whose only one-line answer uses every tile. Every line of every length is checked,
// with no cap on how many digits join into one number. (5×5 holds 1–4 billion lines, minutes per board; 4×5 holds a few million.)
export const COMPLETE = { cols: 4, rows: 5, opFrac: 0.44, minDigits: 4, maxDigits: 8, primeTarget: 1, tries: 40 };
export const answerLength = (P) => P.solLen || Math.ceil(P.cols * P.rows * P.lenFrac);

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
function pickW(rng, items, w) { let s = 0; for (const x of w) s += x; let r = rng() * s; for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; } return items[items.length - 1]; }
const mixOf = (P) => [P.mixPlus, P.mixMinus, P.mixTimes, P.mixDiv];
function shuffle(rng, a) { for (let k = a.length - 1; k > 0; k--) { const r = rng.int(0, k); [a[k], a[r]] = [a[r], a[k]]; } return a; }

// Picks the operator furthest below its share of the operators already on the board (near-ties by chance).
export function pickOp(rng, tiles, mix) {
  const cnt = [0, 0, 0, 0]; let tot = 0;
  for (const t of tiles) { const k = OPS.indexOf(t); if (k >= 0) { cnt[k]++; tot++; } }
  const w = mix.map((m, k) => Math.max(0.03, m * (tot + 1) - cnt[k]));
  return pickW(rng, OPS, w);
}

// How far a layout is from the no-walls rules (0 = all met). Counts the excess in every 2×2 square, in every group
// of operators touching side by side, and the missing digit neighbours of every operator.
export function wallScore(tiles, cols, rows, P, nb = neighbours(cols, rows)) {
  const o = tiles.map(isOp); let s = 0;
  for (let y = 0; y + 1 < rows; y++) for (let x = 0; x + 1 < cols; x++) {
    const i = y * cols + x; const k = o[i] + o[i + 1] + o[i + cols] + o[i + cols + 1];
    if (k > P.max2x2Ops) s += k - P.max2x2Ops;
  }
  const seen = new Uint8Array(tiles.length);
  for (let i = 0; i < tiles.length; i++) {
    if (!o[i] || seen[i]) continue;
    let size = 0; const st = [i]; seen[i] = 1;
    while (st.length) {
      const c = st.pop(); size++; const x = c % cols;
      for (const j of [c - cols, c + cols, x > 0 ? c - 1 : -1, x < cols - 1 ? c + 1 : -1]) if (j >= 0 && j < tiles.length && o[j] && !seen[j]) { seen[j] = 1; st.push(j); }
    }
    if (size > P.maxOpGroup) s += size - P.maxOpGroup;
  }
  for (let i = 0; i < tiles.length; i++) if (o[i]) { let d = 0; for (const j of nb[i]) if (!o[j]) d++; if (d < P.minDigitNb) s += P.minDigitNb - d; }
  return s;
}
// Moves operators off walls by swapping them with digits (so the count of each tile kind stays the same).
// Returns the score left over (0 = no walls).
export function declump(tiles, cols, rows, P, rng, nb = neighbours(cols, rows)) {
  let s0 = wallScore(tiles, cols, rows, P, nb);
  for (let it = 0; it < 300 && s0 > 0; it++) {
    let best = null, bestS = s0;
    const ops = [], digs = [];
    tiles.forEach((t, i) => (isOp(t) ? ops : digs).push(i));
    for (const a of ops) for (const b of digs) {
      [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
      const s = wallScore(tiles, cols, rows, P, nb) + rng() * 0.01;
      [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
      if (s < bestS) { bestS = s; best = [a, b]; }
    }
    if (!best) break;
    const [a, b] = best; [tiles[a], tiles[b]] = [tiles[b], tiles[a]]; s0 = Math.floor(bestS);
  }
  return s0;
}

// Does a line's arithmetic go below zero on the way, and does it use a division that rounds down?
function dipsAndFloors(toks) {
  let acc = null, op = null, num = '', dipped = false, floored = false;
  const step = () => { const n = +num; if (op === '÷' && acc % n !== 0) floored = true; acc = acc === null ? n : op === '+' ? acc + n : op === '−' ? acc - n : op === '×' ? acc * n : Math.floor(acc / n); if (acc < 0) dipped = true; };
  for (const t of toks) { if (isOp(t)) { step(); op = t; num = ''; } else num += t; }
  step();
  return { dipped, floored };
}

// Easy to work out in your head: no number joined from more than maxJoin digits, and the running total stays
// between -runMax and runMax at every step.
function easySteps(toks, maxJoin, runMax) {
  let acc = null, op = null, num = '', ok = true;
  const step = () => { if (num.length > maxJoin) ok = false; const n = +num; acc = acc === null ? n : op === '+' ? acc + n : op === '−' ? acc - n : op === '×' ? acc * n : Math.floor(acc / n); if (Math.abs(acc) >= runMax) ok = false; };
  for (const t of toks) { if (isOp(t)) { step(); op = t; num = ''; } else num += t; }
  step();
  return ok;
}

// Shape test for the answer: turns often enough and reaches across most of the board.
function shapeOk(path, cols, P) {
  const xs = path.map((c) => c % cols), ys = path.map((c) => (c / cols) | 0);
  const rows = P.rows;
  if (Math.max(...xs) - Math.min(...xs) + 1 < Math.ceil(cols * P.minSpan)) return false;
  if (Math.max(...ys) - Math.min(...ys) + 1 < Math.ceil(rows * P.minSpan)) return false;
  let turns = 0; const dir = (a, b) => (b % cols - a % cols) * 3 + (((b / cols) | 0) - ((a / cols) | 0));
  for (let k = 2; k < path.length; k++) if (dir(path[k - 2], path[k - 1]) !== dir(path[k - 1], path[k])) turns++;
  return turns >= Math.ceil((path.length - 2) * P.minTurnFrac);
}

export function generateBoard(seed, params = {}) {
  const P = { ...NUM_DEFAULTS, ...params };
  const rng = makeRng(seed);
  const { cols, rows } = P; const n = cols * rows; const nb = neighbours(cols, rows);
  const L = answerLength(P);
  const mix = mixOf(P);
  const digW = DIGITS.map((d) => ('2357'.includes(d) ? P.primeTile : 1));
  const lo = Math.pow(10, P.targetDigits - 1), hi = Math.pow(10, P.targetDigits);
  const maxJoin = P.targetDigits + 1;
  const easyLen = Math.max(MIN_LINE - 1, Math.floor(L * P.easyFrac)); // lines this long or shorter are easy patterns
  const runMax = Math.pow(10, P.runDigits || P.targetDigits);         // the answer's running total stays below this
  for (let attempt = 0; attempt < P.tries; attempt++) {
    // 1. fill the board, then spread the operators out
    const tiles = [];
    for (let i = 0; i < n; i++) tiles.push(rng() < P.opFrac ? pickOp(rng, tiles, mix) : pickW(rng, DIGITS, digW));
    if (declump(tiles, cols, rows, P, rng, nb) > 0) { P.onLog?.(`a${attempt} walls left after spreading, new fill`); continue; }
    const board = { cols, rows, tiles };
    // 2. which values do easy lines make, and how many longer lines (up to the answer's length) make each value
    const census = valueCensus(board, { maxLen: L, easyLen, maxJoin, lo, hi, budget: P.budget });
    if (census.aborted) { P.onLog?.(`a${attempt} census over budget`); continue; }
    const { short, mid, full } = census;
    const answers = (k) => full[k] + mid[k];
    let open = 0; for (let k = 0; k < full.length; k++) if (!short[k] && full[k] && answers(k) <= P.maxSolutions) open++;
    P.onLog?.(`a${attempt} ${census.paths.toLocaleString()} lines; ${open} target values no line of ${easyLen} tiles or fewer makes`);
    if (!open) continue;
    // 3. find winding lines of the answer's length that make one of those values
    const accept = (v) => v >= lo && v < hi && !short[v - lo] && full[v - lo] && answers(v - lo) <= P.maxSolutions && !String(v).includes('0');
    const shape = (p) => {
      if (!shapeOk(p, cols, P)) return false;
      const toks = p.map((c) => tiles[c]); const v = evaluate(toks).value;
      if (toks.filter((t) => !isOp(t)).join('').includes(String(v))) return false; // target in plain sight as a digit run
      if (!easySteps(toks, P.maxJoinAns, runMax)) return false;
      if (P.needNegative || P.needFloor) { const f = dipsAndFloors(toks); if ((P.needNegative && !f.dipped) || (P.needFloor && !f.floored)) return false; }
      return true;
    };
    const found = new Map();
    for (let k = 0; k < 12 && found.size < P.candidates; k++) {
      const starts = shuffle(rng, [...Array(n).keys()]);
      const nbOrder = nb.map((l) => shuffle(rng, l.slice()));
      const r = findLines(board, { len: L, maxJoin, accept, shape, maxStraight: P.maxStraight, starts, nbOrder, want: 3, budget: P.budget / 40 });
      for (const l of r.lines) if (!found.has(l.value)) found.set(l.value, l);
      if (r.exhausted && !r.lines.length) break;
    }
    if (!found.size) { P.onLog?.(`a${attempt} no winding line makes an open value`); continue; }
    // 4. keep the best-scoring candidate that also has a route of 2+ lines
    const scored = [...found.values()].map((l) => {
      const s = String(l.value); let score = rng() * 0.5;
      if (isPrime(l.value)) score += P.primeTarget;
      for (let i = 0; i + 2 <= s.length; i += 2) if (isPrime(+s.slice(i, i + 2))) score += P.primePieces;
      score -= (answers(l.value - lo) - 1) * 0.5; // fewer answers is better
      return { ...l, score };
    }).sort((a, b) => b.score - a.score);
    for (const c of scored) {
      const route = multiLineRoute(board, c.value, { maxLen: 6, maxLines: Math.max(4, Math.ceil(P.targetDigits / 2) + 1), maxJoin: 3, budget: 3e7 });
      if (!route) { P.onLog?.(`a${attempt} make ${c.value}: no route of 2+ lines`); continue; }
      const out = { cols, rows, tiles, target: c.value, solution: c.path, solutionTokens: c.path.map((i) => tiles[i]), solutions: answers(c.value - lo), searchSpace: census.paths, multiLines: route.lines.length, attempt, minLen: L };
      P.onLog?.(`a${attempt} picked make ${c.value} (${out.solutions} answer${out.solutions > 1 ? 's' : ''} up to ${L} tiles, none of ${easyLen} or fewer)`);
      return out;
    }
  }
  // nothing met the bar: relax the answer limit once, on the next seed
  return params.__relaxed ? null : generateBoard(seed + 1, { ...params, maxSolutions: (P.maxSolutions + 1) * 3, __relaxed: true });
}

// Operator counts on a board: { '+': n, '−': n, '×': n, '÷': n }.
export function opCounts(tiles) { const c = { '+': 0, '−': 0, '×': 0, '÷': 0 }; for (const t of tiles) if (t in c) c[t]++; return c; }

// Primeline Complete. Fills a board, then (1) counts the value of every line through all the tiles and keeps the values
// exactly one such line makes, (2) drops any of those that a shorter line also makes, and (3) picks one as the target.
// So the board has exactly one one-line answer, and it uses every tile.
export function generateComplete(seed, params = {}) {
  const P = { ...NUM_DEFAULTS, ...COMPLETE, ...params };
  const rng = makeRng(seed);
  const { cols, rows } = P; const n = cols * rows; const nb = neighbours(cols, rows);
  const mix = mixOf(P); const digW = DIGITS.map((d) => ('2357'.includes(d) ? P.primeTile : 1));
  const lo = Math.pow(10, P.minDigits - 1), hi = Math.pow(10, P.maxDigits);
  for (let attempt = 0; attempt < P.tries; attempt++) {
    const tiles = [];
    for (let i = 0; i < n; i++) tiles.push(rng() < P.opFrac ? pickOp(rng, tiles, mix) : pickW(rng, DIGITS, digW));
    if (declump(tiles, cols, rows, P, rng, nb) > 0) { P.onLog?.(`a${attempt} walls left after spreading, new fill`); continue; }
    const board = { cols, rows, tiles };
    const fullCount = new Map(); let lines = 0;
    const r1 = forEachLine(board, { maxLen: n }, (v, len) => { lines++; if (len === n && v >= lo && v < hi) fullCount.set(v, (fullCount.get(v) || 0) + 1); });
    if (r1.aborted) { P.onLog?.(`a${attempt} search over budget`); continue; }
    const cand = new Set(); for (const [v, c] of fullCount) if (c === 1 && !String(v).includes('0')) cand.add(v);
    if (cand.size) forEachLine(board, { maxLen: n - 1 }, (v) => { if (cand.has(v)) cand.delete(v); });
    P.onLog?.(`a${attempt} ${lines.toLocaleString()} lines; ${fullCount.size} values from full-board lines; ${cand.size} made by exactly one line and nothing shorter`);
    if (!cand.size) continue;
    const scored = [...cand].map((v) => { const s = String(v); let score = rng() * 0.5 - Math.abs(s.length - 5) * 0.6; if (isPrime(v)) score += P.primeTarget; return { v, score }; }).sort((a, b) => b.score - a.score);
    for (const { v } of scored.slice(0, 12)) {
      const route = multiLineRoute(board, v, { maxLen: 6, maxLines: Math.max(4, Math.ceil(String(v).length / 2) + 1), maxJoin: 3, budget: 3e7 });
      if (!route) { P.onLog?.(`a${attempt} make ${v}: no route of 2+ lines`); continue; }
      const f = findLines(board, { len: n, maxJoin: 15, accept: (x) => x === v, starts: [...Array(n).keys()], nbOrder: nb, want: 1, budget: 1e9 });
      if (!f.lines.length) continue;
      const path = f.lines[0].path;
      P.onLog?.(`a${attempt} picked make ${v}`);
      return { cols, rows, tiles, target: v, solution: path, solutionTokens: path.map((i) => tiles[i]), solutions: 1, searchSpace: lines, multiLines: route.lines.length, attempt, minLen: n, complete: true };
    }
  }
  return null;
}
