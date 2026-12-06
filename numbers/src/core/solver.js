// Exhaustive search over legal paths (8-direction moves, no tile twice, digit first, no two operators in a row).
// Counts every path of MIN_LINE to maxLen tiles that ends on a digit (the brute-force search space) and every one whose
// value equals the target (one-line solutions). Digit groups are capped at maxJoin digits.
import { isOp, apply, MIN_LINE } from './evaluate.js';

export function neighbours(cols, rows) {
  const nb = [];
  for (let i = 0; i < cols * rows; i++) {
    const x = i % cols, y = (i / cols) | 0, list = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) list.push(ny * cols + nx);
    }
    nb.push(list);
  }
  return nb;
}

// Tiles as numbers for the hot loops: code 0 = digit (its value in dig), 1..4 = + − × ÷.
// Neighbour lists flattened into one typed array, 8 slots per tile.
const OPC = { '+': 1, '−': 2, '×': 3, '÷': 4 };
export function compile(board) {
  const { cols, rows, tiles } = board; const n = tiles.length;
  const code = new Int8Array(n), dig = new Int8Array(n);
  for (let i = 0; i < n; i++) { code[i] = OPC[tiles[i]] || 0; dig[i] = code[i] ? 0 : +tiles[i]; }
  const nb = neighbours(cols, rows); const nbF = new Int16Array(n * 8), nbN = new Int8Array(n);
  nb.forEach((l, i) => { nbN[i] = l.length; l.forEach((j, k) => (nbF[i * 8 + k] = j)); });
  return { n, code, dig, nbF, nbN };
}
// Same arithmetic as evaluate.js apply(), with op 0 meaning "no operator yet".
export const ap = (acc, op, x) => (op === 0 ? x : op === 1 ? acc + x : op === 2 ? acc - x : op === 3 ? acc * x : Math.floor(acc / x));

// byLen[k] = one-line solutions that are k tiles long; shortest = length of the shortest one (Infinity if none).
export function solve(board, target, { maxLen = 9, maxJoin = 3, limitSolutions = Infinity, budget = 5e7, collect = 5 } = {}) {
  const { n, code, dig, nbF, nbN } = compile(board);
  const used = new Uint8Array(n);
  const path = new Int32Array(maxLen);
  const byLen = new Array(maxLen + 1).fill(0);
  let paths = 0, solutions = 0, nodes = 0, aborted = false, shortest = Infinity;
  const found = [];
  // state: acc (value before current group), op (pending operator code), num (current digit group value), nd (digits in group)
  function dfs(i, depth, acc, op, num, nd) {
    if (++nodes > budget) { aborted = true; return; }
    const c = code[i];
    let nAcc = acc, nOp = op, nNum = num, nNd = nd;
    if (c) { nAcc = ap(acc, op, num); nOp = c; nNum = 0; nNd = 0; }
    else { nNum = num * 10 + dig[i]; nNd = nd + 1; }
    path[depth] = i;
    if (nNd > 0 && depth + 1 >= MIN_LINE) {
      paths++;
      if (ap(nAcc, nOp, nNum) === target) {
        solutions++; byLen[depth + 1]++; if (depth + 1 < shortest) shortest = depth + 1;
        if (found.length < collect) found.push(Array.from(path.subarray(0, depth + 1)));
        if (solutions >= limitSolutions) { aborted = true; return; }
      }
    }
    if (depth + 1 >= maxLen) return;
    used[i] = 1;
    const base = i * 8, m = nbN[i];
    for (let k = 0; k < m; k++) {
      const j = nbF[base + k];
      if (used[j]) continue;
      if (code[j]) { if (c) continue; } else if (nNd >= maxJoin) continue;
      dfs(j, depth + 1, nAcc, nOp, nNum, nNd);
      if (aborted) break;
    }
    used[i] = 0;
  }
  for (let i = 0; i < n && !aborted; i++) if (!code[i]) dfs(i, 0, 0, 0, 0, 0);
  return { paths, solutions, found, nodes, aborted, byLen, shortest };
}

// One pass over every legal line up to maxLen tiles. For each value v in [lo, hi):
//   short[v - lo] = how many lines of easyLen tiles or fewer make v (the easy lines)
//   mid[v - lo]   = how many lines longer than easyLen but shorter than maxLen make v
//   full[v - lo]  = how many lines of exactly maxLen tiles make v
// All counts stop at 255. Used to pick a target that no easy line can make. With the default easyLen
// (maxLen - 1), every shorter line counts as easy and mid stays empty.
export function valueCensus(board, { maxLen, easyLen = maxLen - 1, maxJoin = 3, lo, hi, budget = 4e9 }) {
  const { n, code, dig, nbF, nbN } = compile(board);
  const used = new Uint8Array(n);
  const short = new Uint8Array(hi - lo), mid = new Uint8Array(hi - lo), full = new Uint8Array(hi - lo);
  let nodes = 0, aborted = false, paths = 0;
  function dfs(i, depth, acc, op, num, nd) {
    if (++nodes > budget) { aborted = true; return; }
    const c = code[i];
    let nAcc = acc, nOp = op, nNum = num, nNd = nd;
    if (c) { nAcc = ap(acc, op, num); nOp = c; nNum = 0; nNd = 0; }
    else { nNum = num * 10 + dig[i]; nNd = nd + 1; }
    if (nNd > 0 && depth + 1 >= MIN_LINE) {
      paths++;
      const v = ap(nAcc, nOp, nNum);
      if (v >= lo && v < hi) {
        const k = v - lo, len = depth + 1;
        const a = len <= easyLen ? short : len < maxLen ? mid : full;
        if (a[k] < 255) a[k]++;
      }
    }
    if (depth + 1 >= maxLen) return;
    used[i] = 1;
    const base = i * 8, m = nbN[i];
    for (let k = 0; k < m; k++) {
      const j = nbF[base + k];
      if (used[j]) continue;
      if (code[j]) { if (c) continue; } else if (nNd >= maxJoin) continue;
      dfs(j, depth + 1, nAcc, nOp, nNum, nNd);
      if (aborted) break;
    }
    used[i] = 0;
  }
  for (let i = 0; i < n && !aborted; i++) if (!code[i]) dfs(i, 0, 0, 0, 0, 0);
  return { short, mid, full, nodes, paths, aborted };
}

// Lines of exactly len tiles whose value passes accept(v) and whose shape passes shape(path).
// A straight run longer than maxStraight tiles is cut off during the search. Starts are tried in `starts` order and
// each tile's neighbours in the order given by `nbOrder` (shuffled by the caller, so answers are not biased to one corner).
// Returns up to `want` lines as { path, value }.
export function findLines(board, { len, maxJoin = 3, accept, shape = () => true, maxStraight = 99, starts, nbOrder, want = 1, budget = 1e9 }) {
  const { cols } = board;
  const { n, code, dig } = compile(board);
  const used = new Uint8Array(n); const path = new Int32Array(len);
  const out = []; let nodes = 0, stop = false;
  const dirOf = (a, b) => (b % cols - a % cols) * 3 + (((b / cols) | 0) - ((a / cols) | 0));
  function dfs(i, depth, acc, op, num, nd, run) {
    if (++nodes > budget) { stop = true; return; }
    const c = code[i];
    let nAcc = acc, nOp = op, nNum = num, nNd = nd;
    if (c) { nAcc = ap(acc, op, num); nOp = c; nNum = 0; nNd = 0; }
    else { nNum = num * 10 + dig[i]; nNd = nd + 1; }
    path[depth] = i;
    if (depth + 1 === len) {
      if (nNd > 0) { const v = ap(nAcc, nOp, nNum); if (accept(v)) { const p = Array.from(path); if (shape(p)) { out.push({ path: p, value: v }); if (out.length >= want) stop = true; } } }
      return;
    }
    used[i] = 1;
    for (const j of nbOrder[i]) {
      if (used[j]) continue;
      if (code[j]) { if (c) continue; } else if (nNd >= maxJoin) continue;
      const r = depth >= 1 && dirOf(path[depth - 1], i) === dirOf(i, j) ? run + 1 : 2;
      if (r > maxStraight) continue;
      dfs(j, depth + 1, nAcc, nOp, nNum, nNd, r);
      if (stop) break;
    }
    used[i] = 0;
  }
  for (const s of starts) { if (stop) break; if (!code[s]) dfs(s, 0, 0, 0, 0, 0, 1); }
  return { lines: out, nodes, exhausted: !stop };
}

// Fewest-lines route that uses 2 or more lines (each MIN_LINE..maxLen tiles, no tile shared) whose values,
// written one after another, spell the target. Returns the lines, or null if none within maxLines / budget.
export function multiLineRoute(board, target, { maxLen = 6, maxLines = 4, maxJoin = 3, budget = 2e7 } = {}) {
  const { cols, rows, tiles } = board; const T = String(target);
  const nb = neighbours(cols, rows); const used = new Uint8Array(tiles.length);
  let nodes = 0; const lines = [];
  function route(pos, left) {
    if (pos === T.length) return lines.length >= 2;
    if (!left) return false;
    for (let i = 0; i < tiles.length; i++) if (!used[i] && !isOp(tiles[i]) && line(i, [i], null, null, 0, 0, pos, left)) return true;
    return false;
  }
  function line(i, path, acc, op, num, nd, pos, left) {
    if (++nodes > budget) return false;
    const t = tiles[i]; let nAcc = acc, nOp = op, nNum = num, nNd = nd;
    if (isOp(t)) { nAcc = apply(acc, op, num); nOp = t; nNum = 0; nNd = 0; } else { nNum = num * 10 + (+t); nNd = nd + 1; }
    used[i] = 1;
    if (nNd > 0 && path.length >= MIN_LINE) {
      const v = apply(nAcc, nOp, nNum); const s = String(v);
      if (v >= 0 && T.startsWith(s, pos) && !(pos === 0 && s.length === T.length)) {
        lines.push(path.slice()); if (route(pos + s.length, left - 1)) return true; lines.pop();
      }
    }
    if (path.length < maxLen) for (const j of nb[i]) {
      if (used[j] || (isOp(tiles[j]) && isOp(t)) || (!isOp(tiles[j]) && nNd >= maxJoin)) continue;
      path.push(j); if (line(j, path, nAcc, nOp, nNum, nNd, pos, left)) return true; path.pop();
    }
    used[i] = 0; return false;
  }
  for (let k = 2; k <= maxLines; k++) { used.fill(0); lines.length = 0; if (route(0, k)) return { lines: lines.map((l) => l.slice()), nodes }; if (nodes > budget) break; }
  return null;
}

// Calls onLine(value, length, path) for every legal line of MIN_LINE..maxLen tiles. `path` is reused between calls:
// copy it to keep it. Digit groups are capped at maxJoin digits (15 = effectively uncapped: longer is not a safe integer).
export function forEachLine(board, { maxLen, maxJoin = 15, budget = 2e10 }, onLine) {
  const { n, code, dig, nbF, nbN } = compile(board);
  const used = new Uint8Array(n); const path = new Int32Array(maxLen);
  let nodes = 0, aborted = false;
  function dfs(i, depth, acc, op, num, nd) {
    if (++nodes > budget) { aborted = true; return; }
    const c = code[i];
    let nAcc = acc, nOp = op, nNum = num, nNd = nd;
    if (c) { nAcc = ap(acc, op, num); nOp = c; nNum = 0; nNd = 0; }
    else { nNum = num * 10 + dig[i]; nNd = nd + 1; }
    path[depth] = i;
    if (nNd > 0 && depth + 1 >= MIN_LINE) onLine(ap(nAcc, nOp, nNum), depth + 1, path);
    if (depth + 1 >= maxLen) return;
    used[i] = 1;
    const base = i * 8, m = nbN[i];
    for (let k = 0; k < m; k++) {
      const j = nbF[base + k];
      if (used[j]) continue;
      if (code[j]) { if (c) continue; } else if (nNd >= maxJoin) continue;
      dfs(j, depth + 1, nAcc, nOp, nNum, nNd);
      if (aborted) break;
    }
    used[i] = 0;
  }
  for (let i = 0; i < n && !aborted; i++) if (!code[i]) dfs(i, 0, 0, 0, 0, 0);
  return { nodes, aborted };
}
