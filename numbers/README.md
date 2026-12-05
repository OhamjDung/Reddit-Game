# Primeline

A daily number puzzle for Reddit's Game of the Day 2026 hackathon. Plain HTML and JavaScript, no build step, no dependencies. Written to be ported to Devvit Web.

## The game

A grid holds single digits (1–9) and the four signs + − × ÷.

- Drag a line through neighbouring tiles, in any of 8 directions. Slide back onto the previous tile to undo a step.
- The line is worked out left to right, like a pocket calculator, with no "times before plus" rule: 1 + 7 × 3 = 24.
- Digits next to each other in a line join into one number: 1 then 4 is 14.
- Division rounds down: 7 ÷ 2 = 3.
- A line must be at least 3 tiles long, start and end on a number, and must not end below zero.
- Lift your finger to commit the line. Its value is written onto the end of a growing number: lines worth 14 and 32 build 1432.
- Tap a committed number to take that line back.
- Make today's target. Fewer lines is better. Every board has a one-line answer, and also a route of two or more lines, so you can always finish.

Easy, Medium and Hard boards each day. New boards at midnight UTC.

## Run it

```
node tools/serve.mjs 8765 ..
```
Then open `http://localhost:8765/numbers/`.

Page flags you can add to the address:

| Flag | What it does |
|---|---|
| `?admin=1` | Opens the dev panel (see below). |
| `?day=340` | Plays a different day. Day 0 is 2026-01-01. |
| `?tier=hard` | Skips the start screen. |
| `?nopractice` | Skips the first-visit warm-up board. |

## Dev panel (`?admin=1`)

Foldable sections. Never shipped: the submission build leaves it out.

- **Difficulty presets** easy, medium, hard, and three past Hard: brutal (7×7, 5-digit target), insane (7×8, 6 digits), absurd (8×8, 7 digits).
- **Every generator setting**, grouped: grid and solution length, operator mix, prime weighting, uniqueness and search effort.
- **Solver readouts** for the board on screen: the number of one-line solutions, the number of possible lines up to the solution's length (the brute-force search space), the odds of a random line being right, and the generation time.
- **Reveal solution** outlines the planted one-line answer.

Boards are built in a Web Worker, so the page stays responsive while past-Hard boards take a minute.

## Files

```
index.html
src/core/      no DOM; the server can run these to check a submitted answer
  evaluate.js    line rules: left-to-right value, joining, floor division, commit checks
  solver.js      depth-first search over every line on a board; counts solutions and search space
  generator.js   plants a one-line answer, fills the board, repairs it until few other answers exist,
                 and rejects any board without a route of 2+ lines
  gen-worker.js  runs the generator off the main thread
  daily.js       which day it is, seeds per (day, tier)
  daily-table.*  precomputed boards (Hard takes ~20 s to build, too slow at load time)
  rng.js         seeded random numbers
src/ui/        app.js (screens), board.js (tiles, drag input, lines), palette.js, sfx.js (silent hooks), style.css, admin.js
src/backend/   api.js (the one door to "the server"), fake.js (localStorage stand-in)
tests/         evaluate.test.mjs, sweep.mjs (per-tier difficulty table), gen.mjs, hard-diag.mjs, flipcmp.mjs
tools/         serve.mjs, build.mjs (submission copy into dist/), build-daily.mjs (fills the daily table)
```

## Commands

```
node tests/evaluate.test.mjs         # rule tests
node tests/sweep.mjs 336 365         # difficulty sweep over 30 days, all tiers
node tools/build-daily.mjs 336 356   # precompute boards (add --fresh to rebuild)
node tools/build.mjs                 # submission build into dist/, no dev panel
```

## Porting to Devvit Web

The UI only talks to `src/backend/api.js`. Swap `fake.js` for calls to Devvit server endpoints with the same method names. The server checks a run by re-evaluating the submitted lines (lists of tile indexes) against the day's board with `evaluate.js`. Leaderboards sort by fewest lines.

## Credits

The drag-a-path input works like NYT Strands. Only that mechanic is shared. The look, layout and everything else are original.
