# Primeline on Devvit Web (local port)

This folder turns the HTML game in `../numbers/` into a Devvit Web app. It reuses that folder's code instead of copying it. Nothing here has been uploaded to Reddit: that needs a Reddit login. It is built the same way as `../organic-devvit/` (Stonecradle).

## What's in it

| File | What it does |
|---|---|
| `devvit.json` | App config: the feed view (`splash.html`) and the expanded game (`game.html`); Redis on; Reddit API as the user (for comments); a moderator menu item "Post today's Primeline"; a post on install; and a daily post at 00:01 UTC. |
| `src/server/store.js` | Boards, leaderboards, streaks, bests, flair and the warm-up flag, stored in Redis. **The server re-plays each submitted list of lines on the board**: each step must touch the last, no tile used twice, the drag rules followed, and the lines together must build the target. Plain lines write their numbers one after another; a line that starts on a sign works on the number the line before it made. The server uses the game's own `chain()` from `numbers/src/core/evaluate.js` for this. The score that counts is the server's line count, never the player's. Only today's and yesterday's puzzles accept runs. |
| `src/server/routes.js` | The HTTP routes (Hono): `/api/daily`, `/api/run`, `/api/leaderboard/:day/:tier`, `/api/streak`, `/api/bests/:day`, `/api/flair` (also sets the user's subreddit flair), `/api/comment` (posts the result as the user), `/api/practiced`, plus the menu, install and cron endpoints. |
| `src/server/index.js` | Runs the routes behind Devvit's server. |
| `src/client/devvit-api.js` | Replaces the game's localStorage backend with calls to the routes above. Same method names, so the game code is unchanged. |
| `src/client/splash.html/.js` | The feed view: date, today's Medium target, a corner of its board, your best, and Play (opens the expanded game). |
| `tools/build.mjs` | Builds `dist/client` (the game minus the dev panel, plus the splash) and `dist/server/index.cjs` (one self-contained file, as Devvit requires). |
| `tools/local.mjs` | Runs the real routes on your machine with an in-memory Redis and a stub Reddit client, and serves `dist/client`. A playtest without Reddit. |
| `tests/server.test.mjs` | Storage and run-checking tests, including seven kinds of faked or broken run being refused. |
| `tests/config.test.mjs` | Checks `devvit.json` against the schema that ships inside the Devvit packages. |

## Where boards come from

- **Days in the prebuilt table** (`../numbers/src/core/daily-table.js`, currently 2026-12-03 to 2026-12-23): the server reads the board from the table.
- **Days past the table:** the server generates the board once from that day's seed and saves it in Redis. The seed and settings are the ones the game itself uses, so it is the same board. In the last rebuild, each board took at most 1.5 seconds on a desktop PC. The 00:01 UTC job still builds the next day's boards a day early.
- **Answers never reach the player.** The server strips each board's answer before sending it. The build also removes the daily table from the player's download, because the table lists every answer.

## Commands

```
npm install --ignore-scripts      # plain "npm install" failed here: a package's install script couldn't start cmd.exe
npm run build
npm test                          # server checks
node tests/config.test.mjs        # devvit.json schema check
node tools/local.mjs              # then open http://localhost:8791/splash.html or /game.html
```

These need a Reddit login (`npx devvit login`) and a test subreddit you moderate:

```
npx devvit playtest               # installs to your test subreddit and live-reloads
npx devvit upload                 # uploads a private version
```

## Not yet checked on Reddit

- Whether the app name `primeline` is free on Reddit. If not, change `name` in `devvit.json`.
- Whether `requestExpandedMode` opens `game.html` as expected in the real app.
- How long Devvit lets one request run. This matters only if a day past the table was not built ahead by the 00:01 job (for example on the first day after install). A board takes at most about 1.5 seconds on a desktop PC, so this is unlikely to matter, but Devvit's servers may be slower.
- Whether the daily cron's 00:01 is read as UTC.
