# Load·Bearing

Physics puzzle: a procedurally generated truss holds a weight. Cut as many beams as you can before it collapses.

- **Beam colour = durability**: wood (weakest), iron ×1.8, steel ×3.
- **Glow = load**: beams go orange, then red, then pulse as they approach 100%. Past 100%, they snap.
- **Pick up the weight** to unload the structure, and set it down elsewhere to move the load before you cut.
- **Score** = beams removed before the weight drops. There's one daily structure (same for everyone) plus random seeds (`?seed=123`).

## Run

Any static server works, for example:

```
python -m http.server 8765
```

Then open http://127.0.0.1:8765/

## Files

- `sim.js`: level generation, Planck.js world, strength calibration, weight handling (no DOM, also runs in Node).
- `game.js`: canvas rendering, input, game flow, HUD.
- `vendor/planck.min.js`: Planck.js (a JavaScript port of Box2D), MIT licence.

## How strength works

After generating a level, it's simulated headlessly with the weight at 7 positions. Beam strengths are then scaled so the most-loaded beam sits at about 55% when the structure is intact. So every level starts solvable, and the weight can go anywhere along the deck.

## Moving to Reddit

Devvit Web runs HTML/JS in a post webview. Copy `index.html`, `sim.js`, `game.js` and `vendor/` into the Devvit app's web client folder. Daily seeds and the copy-result text already fit a "daily puzzle post" format. A leaderboard would need Devvit's Redis.
