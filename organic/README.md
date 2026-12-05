# Stonecradle

A daily physics puzzle for Reddit. Something living has grown up from the ground and is holding a stone. Break off as much of it as you can without letting the stone fall.

## How to play

- **Tap a branch to break it.** It snaps off and falls.
- **Keep the stone up.** If the stone falls, or the whole thing gives way, the run is over.
- **Watch the colour.** Load moves to whatever is left. In the tree, a branch turns from bark to amber to red as it nears its limit. In the slime mold, a glow grows around a strand as its load rises. A branch that goes past its limit creaks for a moment, then snaps. Snaps can set off chain reactions.
- **Order matters.** The same cuts in a different order can end very differently.
- **Score** is the share of the structure's weight you removed, counted when everything has come to rest. If a cut brings it all down, you keep the score you had before that cut. You can also tap **Stop here** to lock in your score while it is still standing.
- Thicker branches are stronger. Nothing is hidden.
- A branch is coloured by the load at its most loaded point, so the branch you tap shows one colour.

## Daily

- A new puzzle every day at midnight UTC, the same for everyone.
- Three levels each day: **Easy, Medium, Hard**. Each has its own leaderboard.
- The structure alternates by day: a **strangler fig** (a tree whose branches fuse together) one day, a **slime mold** network the next.
- Each day has its own colour palette.
- Play as often as you like. Your best score counts.
- **Par** is what our practice bot managed on that puzzle. It is shown after your run.
- Streaks, a leaderboard, a one-tap result comment, and a flair title that grows with your best score.

## How the structures grow

- **Strangler fig.** Branches grow by *space colonization* (Runions et al., 2007): tips grow toward nearby target points in a crown shape. Tips that touch an unrelated branch fuse with it. A few branches drop prop roots to the ground, as banyans do. Branches on the stone's load path then thicken, following the *axiom of uniform stress*: trees grow thicker where they are stressed.
  **Every branch holds weight.** Parts that carry almost none of the stone's load (under 3% of the busiest limb, setting `minFlow`) are removed, and so is every twig left ending in open air. Load is shared across paths with the flow model's reinforcement strength set to 0.5 (setting `flowMu`), so loops survive.
- **Slime mold.** A dense web of tubes is shaped by the *Tero et al. adaptive-network model* of Physarum. Flow runs from where the stone rests down to the ground. Tubes that carry flow thicken, and idle ones wither away. What remains is an efficient web with loops.

## How the physics works

- Rods with stiff stretch and bending constraints, solved with **XPBD in small steps** (Macklin et al., 2019).
- Load in each branch is read from its constraint forces as axial plus bending stress, then compared with its strength. Strength scales with thickness.
- Breaking is deterministic. A run can be replayed from its list of cuts, so the server can recompute a submitted score instead of trusting the client.

## Files

- `index.html`, `src/ui/`: screens and play view.
- `src/core/`: generators, physics, rules, bot. Pure JavaScript, no DOM; it also runs in Node.
- `src/render/`: canvas drawing, palettes and effects.
- `src/backend/api.js`: the only door to "the server". `fake.js` is a localStorage stand-in until the Devvit port.
- `tools/`: dev server, daily-table builder, submission build.
- `dev.html`, `gallery.html`, `?admin=1`: development only. These are not in the submission build.

## Run locally

```
node tools/serve.mjs 8765 ..
```
Then open http://localhost:8765/organic/. Add `?admin=1` for the admin panel, `?day=340` to see another day, `?nopractice` to skip the warm-up.
The admin panel's **Day** section steps between days (◀ ▶ Today) and can force the structure to a tree or a slime mold on any day (`?kind=tree` or `?kind=mold`).

```
node tools/build.mjs        # submission build into dist/ (no admin panel)
node tests/replay.mjs       # replay check
node tests/bot.mjs          # par per level
```
