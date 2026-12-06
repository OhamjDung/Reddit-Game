// Path evaluation. A path is a list of tiles; each tile is a digit '1'..'9' or an operator.
// Rules:
//  - the first line starts on a digit; a later line may start on a sign (see chain() below)
//  - never two operators in a row
//  - neighbouring digits join into one number (1 then 4 = 14)
//  - evaluated left to right like a pocket calculator, no precedence: 1 + 7 × 3 = 24
//  - division rounds down (floor): 7 ÷ 2 = 3, -7 ÷ 2 = -4
//  - a line can be committed only if it is at least MIN_LINE tiles long (a leading sign counts), ends on a digit,
//    and its value is 0 or more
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
// value: current value (a trailing digit group counts as already applied). For a line that starts on a sign,
//   this is the value of the tiles after the sign.
// endsOnDigit: whether the path could be committed as it stands
// sign: the sign the line starts on, or null
export function evaluate(tokens) {
  const sign = isOp(tokens[0]) ? tokens[0] : null;
  let acc = null, op = null, num = '';
  for (const t of sign ? tokens.slice(1) : tokens) {
    if (isOp(t)) { acc = apply(acc, op, +num); op = t; num = ''; }
    else num += t;
  }
  const endsOnDigit = num !== '';
  const value = endsOnDigit ? apply(acc, op, +num) : acc;
  return { value, endsOnDigit, pendingOp: endsOnDigit ? null : op, sign };
}

// signStart: the line may start on a sign (true when another line comes before it).
export function canAppend(tokens, t, signStart = false) {
  if (!tokens.length) return !isOp(t) || signStart;
  return !(isOp(t) && isOp(tokens[tokens.length - 1]));
}

export function canCommit(tokens) {
  if (tokens.length < MIN_LINE) return false;
  const r = evaluate(tokens);
  return r.endsOnDigit && r.value >= 0 && Number.isSafeInteger(r.value);
}

// Works out what a list of committed lines builds (lines: one token list per line, in order).
// A plain line writes its number after the numbers before it: 14, then 32, builds 1432.
// A line that starts on a sign writes nothing new. It works out its own value first, then applies its sign to the
// number the line before it made: 12, then × 3, builds 36; 12, then + 2 × 5, builds 12 + 10 = 22.
// groups: one per written number, a plain line plus the sign lines after it, with { lines, value, steps, error }
// after[i]: the number line i leaves (its group's value after it)
// built: the whole number as text, or null when a line could not be applied
// error: the first problem, { line, why } with why 'signFirst', 'divZero', 'negative' or 'big', or null
export function chain(lines) {
  const groups = [], after = []; let error = null;
  const fail = (g, i, why) => { g.error = why; g.value = null; if (!error) error = { line: i, why }; };
  lines.forEach((toks, i) => {
    const r = evaluate(toks);
    if (!r.sign) { groups.push({ lines: [i], value: r.value, steps: [] }); after.push(r.value); return; }
    let g = groups[groups.length - 1];
    if (!g) { g = { lines: [], value: null, steps: [] }; groups.push(g); fail(g, i, 'signFirst'); }
    g.lines.push(i); g.steps.push({ sign: r.sign, value: r.value });
    if (g.value !== null) {
      const v = r.sign === '÷' && r.value === 0 ? null : apply(g.value, r.sign, r.value);
      if (v === null) fail(g, i, 'divZero');
      else if (v < 0) fail(g, i, 'negative');
      else if (!Number.isSafeInteger(v)) fail(g, i, 'big');
      else g.value = v;
    }
    after.push(g.value);
  });
  return { groups, after, built: error ? null : groups.map((g) => String(g.value)).join(''), error };
}

// Text form for share cards and the admin panel, e.g. "7 × 6 + 5". A line that starts on a sign reads "× 4".
export function formula(tokens) {
  let out = '';
  for (const t of tokens) out += isOp(t) ? ` ${t} ` : t;
  return out.trim();
}

export function isPrime(n) {
  if (n < 2 || !Number.isInteger(n)) return false;
  if (n % 2 === 0) return n === 2;
  for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false;
  return true;
}
