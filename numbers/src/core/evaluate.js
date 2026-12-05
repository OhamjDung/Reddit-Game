// Path evaluation. A path is a list of tiles; each tile is a digit '1'..'9' or an operator.
// Rules:
//  - start on a digit; never two operators in a row
//  - neighbouring digits join into one number (1 then 4 = 14)
//  - evaluated left to right like a pocket calculator, no precedence: 1 + 7 × 3 = 24
//  - division rounds down (floor): 7 ÷ 2 = 3, -7 ÷ 2 = -4
//  - a line can be committed only if it is at least MIN_LINE tiles long, ends on a digit, and its value is 0 or more
export const OPS = ['+', '−', '×', '÷'];
export const isOp = (t) => OPS.includes(t);
export const MIN_LINE = 3; // shortest line, in tiles

export function apply(acc, op, n) {
  if (acc === null) return n;
  switch (op) {
    case '+': return acc + n;
    case '−': return acc - n;
    case '×': return acc * n;
    case '÷': return Math.floor(acc / n);
  }
  return acc;
}

// Returns the running value as the player would see it while dragging.
// value: current value (a trailing digit group counts as already applied)
// endsOnDigit: whether the path could be committed as it stands
export function evaluate(tokens) {
  let acc = null, op = null, num = '';
  for (const t of tokens) {
    if (isOp(t)) { acc = apply(acc, op, +num); op = t; num = ''; }
    else num += t;
  }
  const endsOnDigit = num !== '';
  const value = endsOnDigit ? apply(acc, op, +num) : acc;
  return { value, endsOnDigit, pendingOp: endsOnDigit ? null : op };
}

export function canAppend(tokens, t) {
  if (!tokens.length) return !isOp(t);
  return !(isOp(t) && isOp(tokens[tokens.length - 1]));
}

export function canCommit(tokens) {
  if (tokens.length < MIN_LINE) return false;
  const r = evaluate(tokens);
  return r.endsOnDigit && r.value >= 0 && Number.isSafeInteger(r.value);
}

// Text form for share cards and the admin panel, e.g. "7 × 6 + 5".
export function formula(tokens) {
  let out = '', prevDigit = false;
  for (const t of tokens) { if (isOp(t)) { out += ` ${t} `; prevDigit = false; } else { out += t; prevDigit = true; } }
  return out;
}

export function isPrime(n) {
  if (n < 2 || !Number.isInteger(n)) return false;
  if (n % 2 === 0) return n === 2;
  for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false;
  return true;
}
