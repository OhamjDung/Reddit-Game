# Primeline — status notes (overnight run, 2026-12-05)

## Done and checked by running

- **Rules** (`evaluate.js`): 15 unit tests pass (joining, left-to-right, floor division, negatives mid-line, end ≥ 0).
- **Browser click-through** at phone size (390×780) and desktop, driven by synthetic pointer events:
  - start screen, then first-visit warm-up (1 + 7 = 8), then today's Easy;
  - refusals: starting on a sign, reusing a tile;
  - backtrack by sliding onto the previous tile;
  - commit, chips, tap a chip to remove a line;
  - two-line win, then the result card (rank, streak, flair, leaderboard);
  - Try again, then a one-line win ("One line.");
  - dev panel readouts; a "brutal" board built in the worker.
- **Submission build**: `dist/` contains no `admin.js` and no admin import.

## Generator fix made tonight

The first daily table missed the Hard bar (at most 3 one-line solutions) on 7 of 10 days, with 8–85 solutions.

Cause: the repair step changed one random tile per extra solution. Each change killed a few solutions and created about as many new ones.

Fix:
- Change the tiles that the most extra solutions pass through first (a greedy hitting set).
- Allow a tile to switch between digit and sign, but only when that keeps the board's sign share near its target (36%). Too many signs shrinks the search space.
- Give up on an attempt only when the count stops falling.

Also fixed: two bugs that could remove a target digit from the board. That would make the multi-line fallback route impossible.

## Difficulty, measured (12-day sweep, balanced flips)

| Tier | Within bar | One-line solutions | Search space (median) | Build time (median) |
|---|---|---|---|---|
| Easy (5×5, 2-digit target) | 30/30 | ≤ 8 | ~3k | ~5 ms |
| Medium (6×6, 3 digits) | 12/12 | ≤ 3 | ~110k | ~0.5 s |
| Hard (6×7, 4 digits) | 11/12 in the sweep; 21/21 in the shipped table (one day needed a variant seed) | ≤ 3 | ~1.7M | ~18 s |
| Brutal (dev only, 7×7, 5 digits) | 1 example | 1 | 14.4M | 40 s |

"Search space" counts every valid line up to the solution's length. On Hard a random line has roughly a 1 in 600,000 chance of being right, so it can't be brute-forced by hand.

## Daily table

`src/core/daily-table.js` covers 2026-12-03 to 2026-12-23 (21 days, all three tiers), rebuilt with the fixed generator. Every board meets its tier's bar.

## Known gaps

- Sound: silent hooks only (`sfx.js`), as agreed.
- Share image not done; share is text with coloured squares.
- The worker fallback (used when a day isn't in the precomputed table) uses the base seed. The table may use a variant seed. Fine while the table covers every live day; the Devvit server should own the table.
- The pane's screenshot crops the right fifth of the emulated phone. The layout itself was checked through the page's own measurements.
- Not tested on a real phone.

## Name

Primeline. Alternates: Sumline, Reckon, Tallyway.
