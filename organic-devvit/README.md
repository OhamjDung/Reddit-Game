# Stonecradle on Devvit Web (local port)

This folder turns the HTML game in `../organic/` into a Devvit Web app. It reuses that folder's code instead of copying it. Nothing here has been uploaded to Reddit: that needs a Reddit login.

## What's in it

| File | What it does |
|---|---|
| `devvit.json` | App config: the feed view (`splash.html`) and the expanded game (`game.html`); Redis on; Reddit API as the user (for comments); a moderator menu item "Post today's Stonecradle"; a post on install; and a daily post at 00:01 UTC. |
| `src/server/store.js` | Scores, leaderboards, streaks, bests, flair and the "has seen the tutorial" flag, stored in Redis. **The server re-runs each submitted cut list with the game's own physics**, so the score that counts is the server's, not the number the client claims. Only today's and yesterday's puzzles accept runs. |
| `src/server/routes.js` | The HTTP routes (Hono): `/api/daily`, `/api/run`, `/api/leaderboard/:day/:tier`, `/api/streak`, `/api/bests/:day`, `/api/flair` (also sets the user's subreddit flair), `/api/comment` (posts the result as the user), `/api/practiced`, plus the menu, install and cron endpoints. |
| `src/server/index.js` | Runs the routes behind Devvit's server. |
| `src/client/devvit-api.js` | Replaces the game's localStorage backend with calls to the routes above. Same method names, so the game code is unchanged. |
| `src/client/splash.html/.js` | The feed view: date, a drawing of today's structure, your best, and Play (opens the expanded game). |
| `tools/build.mjs` | Builds `dist/client` (the game minus the dev panel, plus the splash) and `dist/server/index.cjs` (one self-contained file, as Devvit requires). |
| `tools/local.mjs` | Runs the real routes on your machine with an in-memory Redis and a stub Reddit client, and serves `dist/client`. A playtest without Reddit. |
| `tests/server.test.mjs` | Storage and scoring checks, including a faked score being rejected. |
| `tests/config.test.mjs` | Checks `devvit.json` against the schema that ships inside the Devvit packages. |

## Commands

```
npm install --ignore-scripts      # plain "npm install" failed here: a package's install script couldn't start cmd.exe
npm run build
npm test                          # server checks
node tests/config.test.mjs        # devvit.json schema check
node tools/local.mjs              # then open http://localhost:8790/splash.html or /game.html?nopractice
```

These need a Reddit login (`npx devvit login`) and a test subreddit you moderate:

```
npx devvit playtest               # installs to your test subreddit and live-reloads
npx devvit upload                 # uploads a private version
```

## Versions

`@devvit/web` and `devvit` 0.15.6, Hono 4, esbuild for bundling. The layout follows `reddit/devvit-template-react`. Signatures were checked against the installed type definitions; the Devvit docs site refuses automated reading, so it was not consulted.

## Not yet checked on Reddit

- Whether `requestExpandedMode` opens `game.html` as expected in the real app.
- Whether module Web Workers (used for the par fallback) are allowed in the web view. Par comes from the precomputed table on covered days, so this only matters past 2026-12-23.
- How long the server's replay takes on Devvit's servers. Locally it is under one second per run.
- Whether the daily cron's 00:01 is read as UTC.
