# Stonecradle

A daily physics puzzle for Reddit. A slime mold has grown over rock and is holding a stone. Break off as much of it as you can without letting the stone fall.

## How to play

- **Tap a branch to break it.** It snaps off and falls.
- **Keep the stone up.** If the stone falls, or the whole thing gives way, the run is over. The stone touching the ground or any rock also ends the run.
- **Watch the glow.** It shows where the stone's weight goes and how close each branch is to breaking.
  - *Brightness and width* show how much of the stone's weight passes through that branch, compared with the busiest branch on screen. A branch carrying almost nothing does not glow.
  - *Colour* shows how close it is to breaking: orange means plenty of room, red means about to snap. So a thick branch carrying most of the weight glows bright orange, and a thin one carrying the same weight glows bright red.
  - Load moves to whatever is left after each cut. A branch that goes past its limit creaks for a moment, then snaps. Snaps can set off chain reactions.
- **Order matters.** The same cuts in a different order can end very differently.
- **Score** is the share of the structure's weight you removed, counted when everything has come to rest. If a cut brings it all down, you keep the score you had before that cut. You can also tap **Stop here** to lock in your score while it is still standing.
- Thicker branches are stronger. Nothing is hidden.

## Tutorial

New players get a short tutorial before their first puzzle. It is labelled **Tutorial · 1 of 3** in the top bar, and **How to play** on the start screen runs it again. It uses one small hand-built web, the same for everyone. Each step marks one branch with a pulsing ring, and only that branch can be broken:

1. **A loose twig.** Breaking it is free. The score goes up once everything has stopped moving.
2. **The middle prop.** The text explains the glow. After the cut, the prop's load moves onto the two legs, which glow brighter.
3. **The right leg.** Only a hair-thin strand is left on that side. It creaks, snaps, more snaps follow, and the stone falls. The text explains that the run is over, that you keep the score from before that cut, and that **Stop here** locks in a score.

## Scenes

The rock the mold grows on changes the puzzle. There are five scenes:

| Scene | What it is |
|---|---|
| Mound | A heap on flat ground, with the stone on top. |
| Tower | A tall, narrow column on flat ground. |
| Bridge | A web spanning a chasm, gripping both cliff tops. The stone sits over the gap. |
| Ledge | A web growing out sideways from a wall, holding the stone out over a drop. |
| Hanging cradle | A net hanging from a rock beam above, with the stone lying in it. |

## Daily

- A new puzzle every day at midnight UTC, the same for everyone.
- Three levels each day: **Easy, Medium, Hard**. Each has its own leaderboard and its own scene, so the three never look alike. Harder levels start with the busiest branch closer to breaking: 30% of its breaking load on Easy, 38% on Medium, 46% on Hard.
- Each level's scene moves one step a day through mound, bridge, tower, ledge and hanging cradle. Medium is two steps ahead of Easy and Hard four, so every level sees every scene over five days.
- The start screen names each level's scene. Its picture shows Medium, or whichever level the pointer is on.
- Each day has its own colour palette.
- Play as often as you like. Your best score counts.
- **Par** is what our practice bot managed on that puzzle. It is shown after your run.
- Streaks, a leaderboard, a one-tap result comment, and a flair title that grows with your best score.

## Random puzzles

- The **🎲** buttons (on the start screen, and in the top bar while playing) grow a new puzzle: a random scene at the level you pick.
- Each one has a short code, such as `bridge-m-loaas4` (scene, level letter, puzzle number). The page's address carries it (`#p=bridge-m-loaas4`), so the link replays exactly that puzzle. **↻** and **Try again** replay it too.
- Random puzzles are for practice. They never go on a leaderboard. Their par is worked out in the background while you play.

## How the structures grow

- **Slime mold (every daily puzzle).** Points are scattered through the scene's open space, clear of the rock and the stone. Neighbouring points are joined into a dense web of tubes that never cross each other or pass through rock. The web is then shaped by the *Tero et al. adaptive-network model* of Physarum: flow runs from where the stone rests to where the web grips rock. Tubes that carry flow thicken, and idle ones wither away. Picking a random entry point each round keeps spare paths alive, so the result has loops.
- **Idle trim (slime mold).** The grown web is settled under the stone. Every branch carrying less than a set fraction of the busiest branch's load is then removed (the setting `idleCut`: 15% by default, and the dev panel's **Idle trim**), and the web settles again, up to three times. Without it, about two thirds of single cuts barely moved the load on the busiest strand (under 3 points of its breaking load), so many taps felt pointless. With it, about half do, and puzzles have about half as many branches. Branches touching the stone's seat are never removed, because they hold it in place. A trim that leaves a web the stone no longer settles on is undone. Daily puzzles now have 16–53 branches on Easy, 14–64 on Medium and 12–71 on Hard (typically 32, 38 and 39), about half as many as before.
- **Strangler fig (dev panel only).** Branches grow by *space colonization* (Runions et al., 2007): tips grow toward nearby target points in a crown shape. Tips that touch an unrelated branch fuse with it. A few branches drop prop roots to the ground, as banyans do. Branches on the stone's load path then thicken, following the *axiom of uniform stress*: trees grow thicker where they are stressed. Parts that carry almost none of the stone's load are removed. The tree always grows on flat ground.

## How the physics works

- Rods with stiff stretch and bending constraints, solved with **XPBD in small steps** (Macklin et al., 2019).
- Load in each branch is read from its constraint forces as axial plus bending stress, then compared with its strength. Strength scales with thickness. This sets the glow's colour.
- The share of the stone's weight a branch carries is the force through it (pull or push along it, plus the sideways force from bending at its ends) divided by the stone's weight. This sets the glow's brightness and width.
- Rock is a set of solid boxes. Strands slide along it; the stone may not touch it.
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
Then open http://localhost:8765/organic/. Add `?admin=1` for the dev panel, `?day=340` to see another day, `?nopractice` to skip the tutorial.

## Dev panel (`?admin=1`)

Never shipped: the submission build leaves it out. Puzzles built here are never submitted as a daily score.

- **Day.** Steps between days (◀ ▶ Today). Can force the daily structure (`?kind=tree`) or one scene for all three levels (`?scene=bridge`) on any day.
- **Puzzle.** Structure, scene, difficulty preset, puzzle number (🎲 picks one), palette. With **Rebuild when a setting changes** ticked, every slider rebuilds the puzzle as soon as you let go.
- **Tools.** Drag the stone, run the practice bot to get par, replay the bot's cuts, pause.
- **Settings**, in sections: scene size, growth, strength and material, breaking, advanced. Each has a plain name (Spacing, Elasticity, T strength, …) and an **ⓘ** button that says in plain words what it does to the puzzle, followed by the setting's name in the code.
- The panel's title bar shows how close the busiest strand is to breaking, as a live percentage.

## Commands

```
node tools/build.mjs                    # submission build into dist/ (no dev panel)
node tools/build-daily.mjs 336 395 --fresh   # precompute the daily table (scene, puzzle and par per level)
node tests/replay.mjs                   # replaying a run's cuts gives the same score, every scene
node tests/smoke.mjs                    # every scene and level builds and settles
node tests/valid.mjs                    # share of puzzles that settle properly
node tests/bot.mjs                      # par per level
```
