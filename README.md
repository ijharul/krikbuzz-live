# Krikbuzz Live

[![CI](https://github.com/ijharul/krikbuzz-live/actions/workflows/ci.yml/badge.svg)](https://github.com/ijharul/krikbuzz-live/actions/workflows/ci.yml)
**Live site:** https://krikbuzz-live-m67k.onrender.com

A real-time cricket match centre built for the Full Stack Developer Round 2 brief. It streams simulated ball-by-ball updates over WebSockets, catches up reconnecting clients without dropping or duplicating balls, runs over predictions with a live leaderboard, moderates fan chat, and answers questions strictly from the stored match data.

This is an independent student demo project using simulated matches. It is not affiliated with Cricbuzz or ESPNcricinfo.

## Screenshots

| Live Scoreboard & Pitch Tracker (Dark) | Momentum & Shot Wheel (Light) |
| :---: | :---: |
| ![Krikbuzz Live dark mode scoreboard and live commentary](docs/screenshots/desktop-dark.png) | ![Krikbuzz Live win probability momentum and shot wheel](docs/screenshots/desktop-graphs.png) |

<p align="center">
  <img src="docs/screenshots/mobile-live.png" alt="Krikbuzz Live mobile 390px view" width="290" />
</p>

## Tech Stack

- Frontend: React 18, Vite 6, Tailwind CSS 3, Lucide icons, PWA manifest and service worker (`sw.js`)
- Backend: Node.js 20+ (ESM, tested on v22), Express 4, `ws`, Zod, Helmet, CORS, `bcryptjs`, `jsonwebtoken`, `web-push`
- Database: MongoDB with Mongoose 8 (optional in-memory MongoDB for quick local runs)
- Optional pub/sub: Redis (`ioredis`) for syncing WebSockets across multiple Node instances
- AI adapter: plain `fetch` wrapper with automatic `gemini → groq → openrouter` failover in `auto` mode and deterministic fallbacks when no API key is set or a free-tier quota is hit

I kept the backend and frontend on one Node.js server (deployed on Render) so REST calls (`/api/*`), WebSocket upgrades (`/ws`), and the SPA share the same origin. That avoids CORS issues and keeps deployment simple without Docker or Nginx.

## Feature Status

| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| M1 | Auth and roles (`fan` / `admin`) | Done | `signup` and 1-click `POST /api/auth/demo` always assign `role: "fan"`, bcrypt password hashing, JWT Bearer auth, server-side `requireAdmin` check. |
| M2 | Live feed and accurate scorecard | Done | Every delivery has a monotonic `seq`. `cricketEngine.js` computes runs, wickets, legal-ball overs, run rate, extras, batting/bowling tables, and fall of wickets from stored balls. |
| M3 | Realtime WS (<1s) and reconnect replay | Done | `/ws?matchId=<id>&since=<seq>` buffers live balls while querying MongoDB, replays missed balls in paginated batches of 500 (up to 10,000 balls per reconnect, flagging `truncated` + `earliestAvailableSeq` if older cycles were pruned so the frontend automatically resyncs the full match snapshot), and deduplicates with `highestSentSeq`. Tested locally at ~20–32ms max (2.5–5.4ms spread) across 50 clients and 50/50 with exact replay on Render. |
| M4 | Over predictions and leaderboard | Done | Buckets `0-5`, `6-10`, and `11+`. Locked when the over starts (`409`), unique index blocks duplicate picks (`409`), scored 10/3/0 after each over, leaderboard pushed live over WS. |
| M5 | Fan chat (realtime, 5/10s, AI mod) | Done | Per-match live chat, 5 messages per 10s limit (`429` with `Retry-After`), rule-based blocklist plus optional LLM moderation (`422`). |
| M6 | Grounded AI commentary and Q&A | Done | Ball commentary runs async after the WS broadcast so it never slows down the feed, with an `EN \| Hinglish` deterministic grounded toggle in `BallFeed.jsx`. `/ask` refuses out-of-scope questions, checks every number against the match snapshot, and falls back to template answers if anything fails verification. |
| M7 | Product quality and accessibility | Done | 3-column desktop layout and mobile tab nav, light and dark modes, minimal bat-and-ball pitch animation (direct SVG refs, zero React re-renders per frame), SVG flags, scorecard, Manhattan/worm graphs, key moments, squads, centered auth modal, keyboard shortcuts (`1-4`, `T`, `M`), loading/empty/error states, and `aria-live` updates. |
| G1 | Scale WS across 2 instances (Redis) | Done | `pubsub.js` switches to Redis pub/sub when `REDIS_URL` is set, and rate limiting uses Redis sorted sets. |
| G2 | AI innings summary (3 highlights) | Done | Generated and stored when an innings ends, broadcast over WS, shown in `InningsSummaryCard`. |
| Bonus | Wicket push notifications | Done | `web-push` with VAPID keys, calm copy, 45s cooldown per match, dev auto-generated keys locally, and in-tab browser notification fallback if VAPID env vars are missing. |
| Bonus | Offline PWA scorecard | Done | Web manifest, icons, and `sw.js` (`krikbuzz-static-v5`) precaching the app shell, Vite JS/CSS bundles, and latest scorecard response on first load, with `502`/`503`/`504` fallback and a `localStorage` offline banner. |
| Bonus | Voice "Ask the match" | Done | Web Speech API mic input with auto-send toggle and browser read-aloud (`speechSynthesis`) for answers. |

## 30-Second Evaluator Quick Test

1. **1-click Demo Fan sign-in:** Click **Try as Demo Fan** in the sign-in modal, **Try Demo Fan** in Predictions, or **Try Demo Fan** in Fan Chat. No password is needed; `POST /api/auth/demo` strictly issues a `role: "fan"` session so you can lock over predictions and post quick-cheer messages immediately.
2. **Zero-gap reconnect replay:** Click **Test 5s disconnect** in the **Stream & Replay** card in the left sidebar (desktop). The socket drops for 5 seconds, reconnects with `?since=<lastSeq>`, replays every missed delivery in order, and displays the `Synced +N` pill.
3. **Ask the Match (grounded + voice):** Open **Ask** and ask an in-scope question (e.g., current score or top scorer) plus an out-of-scope question (e.g., weather or unrelated trivia) to confirm the pre-LLM refusal. Use the mic toggle for voice input.
4. **Graphs → Momentum & Shot Wheel:** Switch to **Graphs** to inspect live Manhattan/worm progression, momentum, and the shot wheel rendered from stored deliveries.

## Live Verification Snapshot

| Check | Result | Notes |
| :--- | :--- | :--- |
| Unit & contract tests | 43/43 passed | Run via `npm test` against `mongodb-memory-server` (includes Hinglish grounding, >500-ball paginated WS replay, auto-transition cadence, 2-worker distributed simulator concurrency/CAS, Gemini/Gemma + Groq multi-model failover, and Web Push VAPID delivery/410-pruning/cooldown tests). |
| Redis 7 2-instance & Playwright E2E CI | All 3 jobs green | `build-and-test`, `redis-pubsub` (`redis:7-alpine`, `app-1` + `app-2`), and Chromium `e2e` (`1440×900` & `390×844`) all pass in GitHub Actions CI. |
| Live WS scale & replay | 50/50 passed | `ws-50-clients.js --check-replay` on Render (`p50=50ms`, `spread=52.8ms` on `seq 11127`); zero gaps or duplicates on reconnect. |
| Browser checks (`1440×900` & `390×844`) | 0 console / 0 HTTP errors | Verified desktop 3-column layout and mobile tab navigation. |
| SSRF guard | `400` blocked | Rejects private/invalid webhook/endpoint targets server-side. |
| Keep-alive | 10-min `200 OK` | `cron-job.org` pings `/api/health` every 10 minutes. |
| LLM failover | Working | In `auto` mode, fails over `Gemini → Groq → Deterministic` grounded text cleanly on `429` limits. |

## Local Setup

You do not need Docker or a local MongoDB install to run this.

```bash
npm install
cp .env.example .env
```

Set these two values in `.env`:

```env
USE_IN_MEMORY_MONGO=true
JWT_SECRET=some-local-dev-secret-at-least-16-chars
```

Start the backend (`http://localhost:4000`):

```bash
npm run dev:server
```

Start the Vite frontend in a second terminal (`http://localhost:5173`, proxies `/api` and `/ws` to port `4000`):

```bash
npm run dev:client
```

Open http://localhost:5173. Three matches seed automatically:
- `demo` (`IND vs AUS`, looping forever every 2.5s)
- `ipl-demo` (`MI vs CSK`, scheduled until an admin starts it)
- `eng-sa-demo` (`ENG vs SA`, scheduled until an admin starts it)

### Running 2 instances with Redis (G1)

If you have a Redis URL (for example Upstash):

```bash
# Terminal 1 (runs the simulator)
PORT=4001 INSTANCE_ID=app-1 ENABLE_SIMULATOR=true REDIS_URL=<redis-url> MONGODB_URI=<mongo-uri> npm start

# Terminal 2 (subscribes via Redis, simulator off)
PORT=4002 INSTANCE_ID=app-2 ENABLE_SIMULATOR=false REDIS_URL=<redis-url> MONGODB_URI=<mongo-uri> npm start
```

Hit `/api/health` on both ports to verify `pubsubMode: "redis"`, `redis: "connected"`, and distinct `instanceId` values.

## Environment Variables

See `.env.example` for the full template.

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Set to `production` when deployed. |
| `PORT` | `4000` | HTTP and WebSocket port. |
| `INSTANCE_ID` | `node-<pid>` | Shown in `/api/health`. |
| `CORS_ORIGIN` | `*` | Allowed origin (`*` or comma-separated list, e.g. `http://localhost:5173`). |
| `CLIENT_DIST_DIR` | *(client/dist)* | Optional path to the built frontend directory served by Express. |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/krikbuzz_live` | MongoDB Atlas or local MongoDB URI. |
| `USE_IN_MEMORY_MONGO` | `false` | Starts an in-memory DB for local testing only. |
| `JWT_SECRET` | *(dev fallback)* | Required in production (use 32+ random characters). |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime. |
| `SEED_ADMIN_EMAIL` / `PASSWORD` / `NAME` | `admin@krikbuzz.live` / *(dev default)* / `Match Referee` | Seeded admin account. Set a strong password in production. |
| `SEED_FAN_EMAIL` / `PASSWORD` / `NAME` | `fan@krikbuzz.live` / *(dev default)* / `Arjun Fan` | Seeded fan account. |
| `ENABLE_SIMULATOR` | `true` | Keep `true` on only one instance when scaling out. |
| `DEMO_BALL_INTERVAL_MS` | `2000` | Milliseconds between balls (min `500`, kept strictly under 3s). |
| `DEMO_OVERS_LIMIT` | `6` | Overs per innings in `demo`. |
| `DEMO_INNINGS_BREAK_MS` | `1500` | Break duration between innings (delivers ball 1 immediately after transition). |
| `DEMO_CYCLE_RESET_MS` | `1500` | Pause after match end before restarting a new cycle and bowling ball 1. |
| `RETAIN_CYCLES` | `3` | Completed cycles retained before pruning (min `2`). |
| `WS_HEARTBEAT_MS` | `25000` | WebSocket ping/pong heartbeat interval in milliseconds. |
| `WS_MAX_BUFFERED_BYTES` | `1048576` | Max buffered bytes per socket before disconnecting slow clients (1 MB). |
| `REDIS_URL` | *(empty)* | Optional Redis URL for pub/sub and rate limits. |
| `LLM_PROVIDER` | `auto` | `auto`, `gemini`, `groq`, `openrouter`, or `fallback`. |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | *(empty)* / `gemini-2.5-flash` | Gemini config. Automatically discovers and rotates active Flash models if one returns `404`, `429`, or `5xx`. |
| `GROQ_API_KEY` / `GROQ_MODEL` | *(empty)* / `llama-3.3-70b-versatile` | Optional Groq config. |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | *(empty)* / `google/gemini-2.0-flash-001` | Optional OpenRouter config. |
| `LLM_TIMEOUT_MS` / `MODERATION_TIMEOUT_MS` / `COMMENTARY_TIMEOUT_MS` | `4000` / `2500` / `6000` | Per-task LLM request timeouts in milliseconds (`LLM_MODERATION_TIMEOUT_MS`, `LLM_COMMENTARY_TIMEOUT_MS`). |
| `VAPID_PUBLIC_KEY` / `PRIVATE_KEY` / `SUBJECT` | *(empty)* | Web Push keys (`npx web-push generate-vapid-keys`). |
| `CHAT_RATE_LIMIT_MAX` / `WINDOW_MS` | `5` / `10000` | Fan chat rate limit. |
| `ASK_RATE_LIMIT_MAX` / `WINDOW_MS` | `20` / `60000` | Rate limit for `/ask`. |

## Test Logins (Local Dev Defaults)

| Role | Email | Password | Name |
| :--- | :--- | :--- | :--- |
| Admin | `admin@krikbuzz.live` | `Admin@12345` | Match Referee |
| Fan | `fan@krikbuzz.live` | `Fan@12345` | Arjun Fan |

Those defaults only apply when `NODE_ENV !== "production"`. On Render, passwords and secrets come from dashboard environment variables (you can also sign up a fresh fan account directly on the live site).

## API and WebSocket Contract

| Endpoint | Auth | Payload / Query | Response |
| :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | - | `200` (`status: "ok"`) or `503` (`status: "degraded"` when DB disconnected) `{ status, instanceId, uptime, db, redis, pubsubMode, wsClients, llmProvider: { provider, model, configured }, pushEnabled, simulator: { enabled, running, activeLocks } }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` | `201 { token, user }` (always `fan`) |
| `POST /api/auth/login` | Public | `{ email, password }` | `200 { token, user }` / `401` |
| `POST /api/auth/demo` | Public | - | `200 { token, user }` (always `role: "fan"`, no password) |
| `GET /api/auth/me` | Bearer | - | `200 { user }` / `401` |
| `GET /api/matches` | Public | - | `200 { matches }` |
| `GET /api/matches/:id` | Public | - | `200 { match, scorecard, snapshot, nextPredictableOver, inningsSummaries, lastSeq }` |
| `POST /api/matches` | Admin | Match definition | `201 { match }` / `401` / `403` |
| `GET /api/matches/:id/balls` | Public | `?since=<seq>` | `200 { balls }` (strictly after `seq`, ascending) |
| `GET /api/matches/:id/summaries` | Public | - | `200 { summaries }` |
| `POST /api/matches/:id/simulate` | Admin | `{}` or `{ action, forcedOutcome, count }` | `200 { ok, ball, scorecard }` (`balls` included when `count` is set; `{ ok, action, ... }` for `pause` / `resume` / `reset`) / `401` / `403` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` | `201 { prediction }` / `409` if locked or duplicate |
| `GET /api/matches/:id/predictions/me` | Bearer | - | `200 { predictions }` |
| `GET /api/matches/:id/leaderboard` | Public | - | `200 { leaderboard }` |
| `GET /api/matches/:id/chat` | Public | `?limit=50` | `200 { messages }` |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` | `201 { message }`, `422` abusive, `429` rate limited (`Retry-After`) |
| `POST /api/matches/:id/ask` | Optional | `{ question }` | `200 { answer, refused, grounded, factsUsed, provider }` / `429` rate limited (`Retry-After`) |
| `GET /api/push/public-key` | Public | - | `200 { enabled, publicKey }` |
| `POST /api/push/subscribe` | Optional | `{ endpoint, keys: { p256dh, auth }, matchId? }` | `201 { ok: true }` |
| `POST /api/push/unsubscribe` | Public | `{ endpoint }` | `200 { ok: true }` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Optional `since` | Events: `snapshot`, `ball`, `replay_complete`, `commentary`, `chat`, `leaderboard`, `over_scored`, `innings_summary`, `match_state`, `cycle_reset`. Missed balls replay in ascending `seq` order before live updates. |

## Tests

```bash
npm run test:unit
npm run test:contract
npm test
npm run test:redis
npm run test:e2e
npm run test:load -- wss://<your-live-url>/ws?matchId=demo --clients=50 --balls=3 --check-replay
```

All 43 unit and contract tests pass locally against `mongodb-memory-server`, and all 3 jobs pass in `.github/workflows/ci.yml`:
- **`npm run test:redis`** (`redis-pubsub` job): runs a real 2-instance (`app-1` + `app-2`) Redis 7 Pub/Sub and distributed rate-limit integration test against a `redis:7-alpine` service container.
- **`npm run test:e2e`** (`e2e` job): runs a Playwright Chromium E2E suite across desktop (`1440×900`) and mobile (`390×844`) viewports (installed via `--no-save` in CI to keep Render builds lightweight). To run locally, install `@playwright/test` without saving (`npm install --no-save @playwright/test && npx playwright install chromium`) and optionally point at a deployed instance with `E2E_URL=https://<your-url>`.

## Deploying on Render (Plain Node.js)

1. Push the repo to GitHub.
2. Create a MongoDB Atlas M0 cluster and allow `0.0.0.0/0` in Network Access.
3. On Render, create a Node Web Service with:
   - Build command: `npm install --include=dev && npm run build` (`--include=dev` ensures Vite and Tailwind install even when `NODE_ENV=production`)
   - Start command: `npm start`
   - Health check path: `/api/health`
4. Set `NODE_ENV`, `MONGODB_URI`, `JWT_SECRET`, `ENABLE_SIMULATOR=true`, `SEED_ADMIN_PASSWORD`, `SEED_FAN_PASSWORD`, and optionally `GEMINI_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `REDIS_URL`.

Production hardening included in this repo:
- **Proxy keep-alive timeouts:** `server/src/index.js` sets `server.keepAliveTimeout = 120000` and `server.headersTimeout = 121000` so idle sockets stay open longer than Render's reverse proxy timeout and avoid `502` race errors.
- **Service worker resilience:** `client/public/sw.js` (`krikbuzz-static-v5`) precaches the app shell, hashed Vite JS/CSS bundles, and `/api/matches/demo` on first load, falls back to cached API/app-shell responses on `502`/`503`/`504` as well as offline errors, tags cached API replies with `X-Krikbuzz-Cache: offline`, and ignores cache-write quota errors.
- **Keep-alive workflow:** `.github/workflows/keep-alive.yml` pings `/api/health` every 10 minutes to reduce free-tier spin-down. Note that one service running 24/7 uses ~744 of Render's 750 free hours/month, GitHub may delay scheduled crons under load, and GitHub pauses schedules after 60 days without commits.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the data model, diagrams, replay logic, AI guardrails, and scaling trade-offs.

## AI Usage Log

I used AI coding tools during development and reviewed/tested every file myself so I understand how the project works end to end.

| Area | Where AI helped | How I verified it | Where plain code stays in charge |
| :--- | :--- | :--- | :--- |
| Boilerplate and UI layout | Speeding up Express route setup, React/Tailwind components, and docs. | Reviewed diffs, ran `npm run build`, tested live in browser and mobile widths. | Plain ESM JS with no Docker/Nginx or extra build layers. |
| Cricket scoring math | Checking edge cases like wides, no-balls, byes, leg-byes, strike swaps, and run-outs. | `server/tests/unit/cricketEngine.test.js`. | 100% deterministic in `cricketEngine.js`. No LLM touches runs, wickets, overs, or points. |
| WS reconnect replay | Sanity-checking buffer ordering and race conditions. | Contract test + `ws-50-clients.js` disconnecting mid-over and checking zero gaps or duplicates. | Deterministic `replaying -> liveBuffer -> live` state machine with atomic `seq`. |
| Ask the Match (`/ask`) | Phrasing answers over verified match facts when an API key is configured. | Pre-LLM refusal checks, numeric verification tests, and live API probes. | Refuses out-of-scope questions and falls back to template answers if any number is unverified or the API fails. |
| Chat moderation | Optional secondary check for subtle abuse. | Verified `422` block response and `429` (`5/10s`) rate limit. | Fast rule-based blocklist runs first on every message. |
| Commentary and summaries | Generating one-line commentary and 3-highlight innings summaries asynchronously. | Confirmed WS ball delivery never waits on an LLM call. | Deterministic fallback text runs automatically during timeouts or free-tier `429` limits. |
