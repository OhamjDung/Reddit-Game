// Exhaustive search over legal paths (8-direction moves, no tile twice, digit first, no two operators in a row).
// Counts every path up to maxLen that ends on a digit (the brute-force search space) and every one whose
// value equals the target (one-line solutions). Digit groups are capped at maxJoin digits.
import { isOp, apply } from './evaluate.js';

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

export function solve(board, target, { maxLen = 9, maxJoin = 3, limitSolutions = Infinity, budget = 5e7, collect = 5 } = {}) {
  const { cols, rows, tiles } = board;
  const nb = neighbours(cols, rows);
  const used = new Uint8Array(tiles.length);
  const path = new Int32Array(maxLen);
  let paths = 0, solutions = 0, nodes = 0, aborted = false;
  const found = [];
  // state: acc (value before current group), op (pending operator), num (current digit group value), nd (digits in group)
  function dfs(i, depth, acc, op, num, nd) {
    if (aborted) return;
    if (++nodes > budget) { aborted = true; return; }
    const t = tiles[i];
    let nAcc = acc, nOp = op, nNum = num, nNd = nd;
    if (isOp(t)) { nAcc = apply(acc, op, num); nOp = t; nNum = 0; nNd = 0; }
    else { nNum = num * 10 + (+t); nNd = nd + 1; }
    path[depth] = i;
    if (nNd > 0) {
      paths++;
      const v = apply(nAcc, nOp, nNum);
      if (v === target) { solutions++; if (found.length < collect) found.push(Array.from(path.slice(0, depth + 1))); if (solutions >= limitSolutions) { aborted = true; return; } }
    }
    if (depth + 1 >= maxLen) return;
    used[i] = 1;
    for (const j of nb[i]) {
      if (used[j]) continue;
      const tj = tiles[j];
      if (isOp(tj) && isOp(t)) continue;
      if (!isOp(tj) && nNd >= maxJoin) continue;
      dfs(j, depth + 1, nAcc, nOp, nNum, nNd);
    }
    used[i] = 0;
  }
  for (let i = 0; i < tiles.length; i++) if (!isOp(tiles[i])) dfs(i, 0, null, null, 0, 0);
  return { paths, solutions, found, nodes, aborted };
}
