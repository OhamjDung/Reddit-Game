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
- Press the last tile of a committed line to pick it back up and keep drawing, so a long line can be drawn in several drags. It keeps its place in the order.
- Tap a committed number to take that line back.
- Make today's target. Fewer lines is better. Every board has a one-line answer, and also a route of two or more lines, so you can always finish.

Easy, Medium and Hard boards each day. New boards at midnight UTC.

## How a board is built

- **No walls.** Signs are spread out so a line can always get past them: at most 3 signs touching side by side, at most 2 in any 2×2 square, and every sign touches at least 2 digits.
- **Sign mix.** About 44% of tiles are signs. Among the signs, × is the most common (37%), then ÷ (28%), with fewer + (18%) and − (17%). The generator holds these shares while it fills the board.
- **A winding answer.** The hidden one-line answer covers at least a third of the tiles. It must turn often (at least 45% of its steps change direction, no straight run longer than 3 tiles) and reach across most of the board's width and height.
- **Few rivals.** No shorter line makes the target, and only a few lines of the same length do (at most 4 on Easy, 3 on Medium and Hard).

## Primeline Complete

A second page, `complete.html`, with one board a day. The board is 4×5, and exactly one line makes the target: a line through every tile. Every line of every length on the board is checked to prove it is the only one. A route of two or more lines still exists, so you can always finish. The daily page links to it, and it links back.

It is not on the Reddit app yet (the Devvit build leaves it out).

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

- **Difficulty presets** easy, medium, hard, brutal (6×7, 7-digit target, a single one-line answer) and complete (the Primeline Complete board).
- **Every generator setting**, grouped: grid and answer length, sign mix, no-walls rules, answer shape, prime weighting, uniqueness and search effort.
- **Solver readouts** for the board on screen: the number of one-line solutions, the number of possible lines up to the solution's length (the brute-force search space), the odds of a random line being right, and the generation time.
- **Reveal solution** outlines the planted one-line answer.

Boards are built in a Web Worker, so the page stays responsive while Hard and brutal boards take minutes.

## Files

```
index.html     the daily game
complete.html  Primeline Complete (same code, one board a day)
src/core/      no DOM; the server can run these to check a submitted answer
  evaluate.js    line rules: left-to-right value, joining, floor division, commit checks
  solver.js      depth-first search over every line on a board; counts solutions and search space
  generator.js   fills the board with no walls, then picks a winding answer few other lines can match,
                 and rejects any board without a route of 2+ lines
  gen-worker.js  runs the generator off the main thread
  daily.js       which day it is, seeds per (day, tier)
  daily-table.*  precomputed boards (a Hard board takes minutes to build, too slow at load time)
  rng.js         seeded random numbers
src/ui/        app.js (screens), board.js (tiles, drag input, lines), palette.js, sfx.js (silent hooks), style.css, admin.js
src/backend/   api.js (the one door to "the server"), fake.js (localStorage stand-in)
tests/         evaluate.test.mjs, sweep.mjs, complete.mjs, multiline.mjs, and older one-off scripts
tools/         serve.mjs, build.mjs (submission copy into dist/), build-daily.mjs (fills the daily table)
```

## Commands

```
node tests/evaluate.test.mjs                # rule tests
node tests/sweep.mjs 336 351 easy,medium    # difficulty sweep and guarantee check over 16 days
node tests/complete.mjs 1 12                # Primeline Complete: proves each board has exactly one full-board line
node tests/multiline.mjs                    # every board in the daily table still has a 2+ line route
node tools/build-daily.mjs 336 395 --tiers easy,medium,complete   # precompute boards (add --fresh to rebuild)
node tools/build.mjs                        # submission build into dist/, no dev panel
```

## Porting to Devvit Web

The UI only talks to `src/backend/api.js`. Swap `fake.js` for calls to Devvit server endpoints with the same method names. The server checks a run by re-evaluating the submitted lines (lists of tile indexes) against the day's board with `evaluate.js`. Leaderboards sort by fewest lines.

## Credits

The drag-a-path input works like NYT Strands. Only that mechanic is shared. The look, layout and everything else are original.
