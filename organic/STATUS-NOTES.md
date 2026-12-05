# Stonecradle: overnight notes (2026-12-05)

Running log of decisions made during the overnight build, for Arjun.

## Generators: which biology, and why

- **Fusing tree** = space colonization (Runions, Lane & Prusinkiewicz 2007), plus three additions:
  - fusion of nearby tips (anastomosis, as in strangler figs);
  - banyan-style prop roots;
  - load-path thickening: an adaptive flow solve from the stone's seat to the roots, then the thickness set by Mattheck's axiom of uniform stress.
  - The pipe model alone made the twigs under the stone the thinnest parts, so every game was "cut a twig, lose". Load-path thickening fixed that.
- **Slime mold** = the Tero/Kobayashi/Nakagaki adaptive tube model (2007, Science 2010), with a random food source each round. That is what keeps the loops.
- No JavaScript implementation of either existed. Both were written from the papers.

## Physics

- No ready-made 2D XPBD rod library exists in JavaScript (searched). The solver here follows Macklin et al. 2019 (small steps) and Müller et al. 2020 (contacts and friction).
- Bugs found and fixed:
  - Roots were hinges. They are now clamped with hidden stubs.
  - Joint constraints kept pointing at the old particle after a cut, which made the structure explode. They now resolve the particle through the rod each step.
  - The stone slid off slopes. Fixed with friction 1.2, a lighter stone, and seed validation.
- Replay: 6/6 random runs re-scored identically in Node (`tests/replay.mjs`).

## Score display: research and decision

- The web search found little direct design writing on "live score versus end-only" for daily physics games.
- How known games handle it:
  - Wordle shows nothing until the end.
  - NYT Strands shows live progress ("3 of 7").
  - Stack and Jenga-style stacking games show a big live counter that goes up with each action.
- Stonecradle's score also goes up one action at a time, like Stack. So: **a big live % counter at the top during play**. It turns grey while the structure is still moving, and bumps when the score banks.
- **Par, rank and leaderboard appear only on the result card**, like Wordle's end stats, so they don't distract during play.

## Name

**Stonecradle.** It suits both the tree and the slime mold, it doesn't pun on Reddit, and it says what the thing does. Alternates: *Heartwood*, *Last Limb*, *Holdfast*.

## Known gaps

- Debris collides with the ground but not with other debris.
- The par bot runs in a Web Worker on the client when the daily table has no entry. The Devvit port should do this in a scheduler job instead.
- Tier difficulty is set by bands in `tools/build-daily.mjs`, not by hand-tuned generator parameters, so on some days Easy can be harder than Medium.
- Sound hooks are in place (`src/ui/sfx.js`) but silent, as asked.
