# Krikbuzz Live

**Live Demo:** https://krikbuzz-live-m67k.onrender.com

**Real-time AI cricket match centre** delivering low-latency ball-by-ball WebSocket broadcasts, race-free reconnect replay, grounded AI match Q&A, async commentary, live over predictions, moderated fan chat, and an offline-capable PWA with wicket push alerts.

> *Independent student demo project using a simulated cricket feed — not affiliated with Cricbuzz or ESPNcricinfo.*

Built on **React 18 · Vite · Tailwind CSS · Node.js · Express · `ws` · MongoDB (Mongoose) · optional Redis pub/sub** — runs as one simple Node.js app (no Docker or Nginx needed!).

---

## Feature Status

Matches every requirement in the Round 2 brief:

| ID | Requirement | Status | Implementation |
| :--- | :--- | :--- | :--- |
| **M1** | Auth & roles (`fan` / `admin`) | Complete | `POST /api/auth/signup` (always sets `role: "fan"`), `POST /api/auth/login`, `GET /api/auth/me`, bcrypt password hashing, JWT Bearer auth, server-side `requireAdmin` middleware. |
| **M2** | Live feed & accurate scorecard | Complete | Every delivery saved with monotonic `seq`; `cricketEngine.js` computes runs, wickets, legal-ball overs (`X.Y`), run rate, extras, batting/bowling tables, and fall of wickets strictly from stored balls. |
| **M3** | Realtime WS (<1s) & reconnect replay | Complete | `/ws?matchId=<id>&since=<seq>` using `ws` with pre-serialized broadcasts, epoch-guarded coalesced snapshot caching, trimmed delta payloads, and a race-free `replaying → live` buffer state machine. Verified at **~20ms max locally** (`spread=2.55ms`) and **50/50 connected** with exact replay on Render. |
| **M4** | Predictions & live leaderboard | Complete | Predict next over (`0-5`, `6-10`, `11+`); locked once over starts (`409`); unique index blocks double predictions (`409`); scored after over (`10` exact, `3` adjacent, `0` opposite); live leaderboard pushed over WS. |
| **M5** | Fan chat (realtime + 5/10s + AI mod) | Complete | Real-time match chat, sliding-window rate limit (`5` msgs / `10s` → HTTP `429` + `Retry-After`), hybrid deterministic + LLM moderation blocking abuse with HTTP `422`. |
| **M6** | Grounded AI commentary & Q&A | Complete | **(a)** One-line commentary per ball generated *async* off the critical path (never blocks live feed); **(b)** `/ask` answers strictly from computed match data, verifies every number, and refuses unanswerable questions. |
| **M7** | Product quality & accessibility | Complete | 3-column desktop workspace (`Matches/Views/Live Metrics` rail + hero stage + `Predict/Chat/Ask` rail) & responsive mobile tabs; Light + pure-neutral Carbon Dark themes; unified 3-stumps logo/favicon, SVG flags, live bat-and-ball pitch animation (zero React re-renders/frame), clean centered Sign in/Sign up modal, winner celebration confetti & POTM, End-of-Over bands, Manhattan/Worm graphs, Key Moments, H2H matchups, optional Web Audio SFX, Fan Profile popover, Admin Create Match modal, keyboard shortcuts (`1–4`, `T`, `M`), loading/empty/error states, ARIA labels & `aria-live="polite"`. |
| **G1** | Scale WS across 2 instances (Redis) | Complete | Built-in `pubsub.js` using `ioredis` when `REDIS_URL` is set — run 2 Node servers (`PORT=4001 ENABLE_SIMULATOR=true` and `PORT=4002 ENABLE_SIMULATOR=false`) sharing the same MongoDB & Redis! |
| **G2** | AI innings summary (3 highlights) | Complete | Generated & persisted when an innings ends, broadcast over WS, and displayed in `InningsSummaryCard`. |
| **Bonus 1** | Push notifications for wickets | Complete | Web Push via `web-push` + VAPID keys (`/api/push/*`) + Service Worker `push` listener with a 45s per-match cooldown and calm non-spammy copy; auto-generates dev VAPID keys locally and falls back cleanly to in-tab browser notifications when VAPID env vars are unset. |
| **Bonus 2** | Offline PWA scorecard | Complete | `manifest.webmanifest`, generated `192×192` & `512×512` icons, `sw.js` caching app shell + latest scorecard API response, plus `localStorage` offline banner fallback. |
| **Bonus 3** | Voice "Ask the match" | Complete | Web Speech API microphone input (`SpeechRecognition`) with pulsing listening indicator, auto-send toggle, and `speechSynthesis` read-aloud button on AI answers. |

---

## Tech Stack

- **Frontend:** React 18, Vite 6, Tailwind CSS 3, Lucide React, Web App Manifest + Service Worker (`sw.js`)
- **Backend:** Node.js 22 (ESM), Express 4, `ws`, Zod validation, Helmet, CORS, `bcryptjs`, `jsonwebtoken`, `web-push`
- **Database & Optional Pub/Sub:** MongoDB (Mongoose 8), optional Redis (`ioredis`)
- **AI Adapter:** Native `fetch` supporting **Gemini** (default), **Groq**, **OpenRouter**, or deterministic fallback when no key is set

> **Why one Node.js host (Render / Railway) instead of Vercel Serverless?**
> Krikbuzz Live needs persistent WebSocket connections (`/ws`) and a continuous 2.5-second ball simulator on the **same URL** as `/api/*`. Render and Railway run plain Node.js directly with zero Docker or Nginx setup — just set your Build Command and Start Command!

---

## Quick Local Setup

No Docker or external installs required for local testing:

```bash
npm install
cp .env.example .env
```

Edit `.env` and set:
```env
USE_IN_MEMORY_MONGO=true
JWT_SECRET=any-local-dev-secret-string-at-least-16-chars
```
*(Or point `MONGODB_URI` to your MongoDB Atlas cluster or local MongoDB.)*

Start the backend (`http://localhost:4000`):
```bash
npm run dev:server
```

In a second terminal, start the React frontend (`http://localhost:5173`, automatically proxies `/api` and `/ws` to port `4000`):
```bash
npm run dev:client
```

Open **http://localhost:5173**. The 3 seeded matches (`demo` auto-simulating live, `ipl-demo` scheduled, `eng-sa-demo` scheduled) and dev accounts seed automatically!

### Running 2 Node Instances with Redis Pub/Sub (G1 — Plain Node.js)

If you have a Redis URL (e.g. free Upstash Redis or local Redis):
```bash
# Terminal 1 (runs ball simulator + publishes to Redis)
PORT=4001 INSTANCE_ID=app-1 ENABLE_SIMULATOR=true REDIS_URL=redis://localhost:6379 MONGODB_URI=<your-uri> npm start

# Terminal 2 (no simulator — receives every ball via Redis pub/sub!)
PORT=4002 INSTANCE_ID=app-2 ENABLE_SIMULATOR=false REDIS_URL=redis://localhost:6379 MONGODB_URI=<your-uri> npm start
```
Check `http://localhost:4001/api/health` and `http://localhost:4002/api/health` — both show `pubsubMode: "redis"`, `redis: "connected"`, and their distinct `instanceId`.

---

## Environment Variables (`.env.example`)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Set to `production` when deployed (requires strong `JWT_SECRET`). |
| `PORT` | `4000` | HTTP + WebSocket listen port. |
| `INSTANCE_ID` | `node-<pid>` | Returned by `/api/health` to identify which Node instance handled a request. |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed origin (your deployed URL in production). |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/krikbuzz_live` | MongoDB connection string (Atlas free M0 works great). |
| `USE_IN_MEMORY_MONGO` | `false` | Local dev only: starts an in-memory MongoDB automatically. |
| `JWT_SECRET` | *(dev fallback only)* | Required in production (`>= 16` chars; use 32+ random chars). |
| `JWT_EXPIRES_IN` | `7d` | JWT expiry duration. |
| `SEED_ADMIN_EMAIL` / `PASSWORD` / `NAME` | `admin@krikbuzz.live` / *(dev default)* / `Match Referee` | Auto-seeded admin login (set strong password in prod!). |
| `SEED_FAN_EMAIL` / `PASSWORD` / `NAME` | `fan@krikbuzz.live` / *(dev default)* / `Arjun Fan` | Auto-seeded fan login (set strong password in prod!). |
| `ENABLE_SIMULATOR` | `true` | Runs the always-live `demo` ball simulator. Only `true` on one instance when scaling out. |
| `DEMO_BALL_INTERVAL_MS` | `2500` | Delay between bowled balls in ms (requirement: at least 1 ball every 3000ms). |
| `DEMO_OVERS_LIMIT` | `6` | Overs per innings for the `demo` match. |
| `DEMO_INNINGS_BREAK_MS` | `6000` | Pause between innings 1 and innings 2. |
| `DEMO_CYCLE_RESET_MS` | `8000` | Pause after match ends before looping a fresh cycle. |
| `REDIS_URL` | *(empty)* | Optional Redis URL (e.g. Upstash) for G1 pub/sub & distributed rate limiting. |
| `LLM_PROVIDER` | `auto` | `auto` \| `gemini` \| `groq` \| `openrouter` \| `fallback`. |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | *(empty)* / `gemini-2.5-flash` | Google AI Studio key & model (auto-discovers & rotates active Flash models on `404`/`429`/`5xx`). |
| `GROQ_API_KEY` / `GROQ_MODEL` | *(empty)* / `llama-3.3-70b-versatile` | Optional Groq credentials. |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | *(empty)* / `google/gemini-2.0-flash-001` | Optional OpenRouter credentials. |
| `VAPID_PUBLIC_KEY` / `PRIVATE_KEY` / `SUBJECT` | *(empty)* | Optional Web Push keys (`npx web-push generate-vapid-keys`). |
| `CHAT_RATE_LIMIT_MAX` / `WINDOW_MS` | `5` / `10000` | Chat rate limit (5 messages per 10 seconds). |
| `ASK_RATE_LIMIT_MAX` / `WINDOW_MS` | `20` / `60000` | Rate limit for `/ask`. |

---

## Seeded Test Logins (Development Defaults)

| Role | Email | Dev Password | Name |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@krikbuzz.live` | `Admin@12345` | Match Referee |
| **Fan** | `fan@krikbuzz.live` | `Fan@12345` | Arjun Fan |

> **Security Note:** These default passwords apply only when `NODE_ENV !== "production"`. In production, set `SEED_ADMIN_PASSWORD`, `SEED_FAN_PASSWORD`, and `JWT_SECRET` in your hosting dashboard's Environment Variables.

---

## Required API & WebSocket Contract

| Method & Path | Auth | Request / Query | Response & Status Codes |
| :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | — | `200 { status: "ok", instanceId, uptime, db, redis, pubsubMode, wsClients, llmProvider, pushEnabled, simulator }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` | `201 { token, user }` (always `role: "fan"`) · `400` · `409` |
| `POST /api/auth/login` | Public | `{ email, password }` | `200 { token, user }` · `401` |
| `GET /api/auth/me` | Bearer | — | `200 { user }` · `401` |
| `GET /api/matches` | Public | — | `200 { matches: [...] }` |
| `GET /api/matches/:id` | Public | — | `200 { match, scorecard, snapshot, nextPredictableOver, inningsSummaries, lastSeq }` · `404` |
| `POST /api/matches` | Admin | Match definition | `201 { match }` · `401` / `403` |
| `GET /api/matches/:id/balls` | Public | `?since=<seq>` (default `0`) | `200 { balls: [...] }` strictly after `seq`, sorted asc · `400` |
| `GET /api/matches/:id/summaries` | Public | — | `200 { summaries: [...] }` |
| `POST /api/matches/:id/simulate` | Admin | `{}` or `{ action, forcedOutcome, count }` | `200 { ok, ball, scorecard }` · `401` · `403` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) | `201 { prediction }` · `400` · `409` locked/duplicate |
| `GET /api/matches/:id/predictions/me` | Bearer | — | `200 { predictions: [...] }` |
| `GET /api/matches/:id/leaderboard` | Public | — | `200 { leaderboard: [...] }` |
| `GET /api/matches/:id/chat` | Public | `?limit=50` | `200 { messages: [...] }` |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` | `201 { message }` · `422` moderated · `429` rate limited (`Retry-After`) |
| `POST /api/matches/:id/ask` | Optional | `{ question }` | `200 { answer, refused, grounded, factsUsed, provider }` |
| `GET /api/push/public-key` | Public | — | `200 { enabled, publicKey }` |
| `POST /api/push/subscribe` | Optional | `{ endpoint, keys: { p256dh, auth }, matchId? }` | `201 { ok: true }` |
| `POST /api/push/unsubscribe` | Public | `{ endpoint }` | `200 { ok: true }` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Optional `since` query param | Every ball has `{ "type": "ball", "seq": <increasing int>, ... }`; missed balls replay in order before live ones |

---

## Running Tests

```bash
# Unit tests (cricket scoring, AI guardrails/refusals, rate limiter)
npm run test:unit

# Full API + WebSocket contract tests (uses mongodb-memory-server)
npm run test:contract

# Run everything (29 tests)
npm test

# Load test 50 concurrent WebSocket fans against ANY live URL
npm run test:load -- wss://<your-live-url>/ws?matchId=demo --clients=50 --balls=3 --check-replay
```

---

## Simple Deployment (Render or Railway — No Docker Needed!)

Both **Render** and **Railway** deploy plain Node.js directly:

1. Push this repo to a **public GitHub repository**.
2. Create a free **MongoDB Atlas** M0 cluster and copy your `mongodb+srv://...` connection string.
3. In **Render** (**New → Web Service → Runtime: Node**) or **Railway** (**New Project → Deploy from GitHub**):
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Add these **Environment Variables** in the dashboard:
   - `NODE_ENV=production`
   - `MONGODB_URI=<your-atlas-uri>`
   - `JWT_SECRET=<random-32-char-string>`
   - `CORS_ORIGIN=https://<your-deployed-url>`
   - `ENABLE_SIMULATOR=true`
   - `SEED_ADMIN_PASSWORD=<strong-password>`
   - `SEED_FAN_PASSWORD=<strong-password>`
   - `GEMINI_API_KEY=<your-google-ai-studio-key>` *(optional — works with deterministic fallback too)*
   - `REDIS_URL=<your-upstash-redis-url>` *(optional — enables G1 Redis pub/sub)*
   - `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` *(optional — run `npx web-push generate-vapid-keys`)*
5. Open `https://<your-deployed-url>/api/health` to confirm `status: "ok"` and `db: "connected"`.

For the deep-dive walkthrough notes (reconnect replay, AI anti-hallucination guardrails, and 100k-fan bottlenecks), see **[ARCHITECTURE.md](./ARCHITECTURE.md)**.

---

## AI Usage Log

Honest breakdown of where AI helped vs. where plain deterministic code was deliberately chosen:

| Area | How AI Was Used | How It Was Verified | Why Deterministic Code Was Used Where It Matters |
| :--- | :--- | :--- | :--- |
| **Scaffolding & UI components** | Accelerated initial Express route structure, React/Tailwind components, and docs. | Code review, `npm run build`, automated unit + contract tests, and live browser testing. | Kept simple plain ESM JavaScript (no Docker/Nginx/TS build complexity) so every line is easy to read and explain. |
| **Cricket math & scoring** | Listed edge cases (wides, no-balls, byes, leg-byes, strike swap, runouts). | Unit tests in `server/tests/unit/cricketEngine.test.js`. | **100% deterministic** (`cricketEngine.js`): LLMs never calculate runs, wickets, overs, or points. |
| **WebSocket replay** | Helped review buffering order and Mermaid sequence diagram. | Contract test disconnects mid-match, bowls wide + wicket, reconnects with `?since=`, checks zero duplicates/gaps. | **100% deterministic** state machine (`replaying → liveBuffer → live`) with monotonic `seq`. |
| **Runtime Q&A (`/ask`)** | Gemini/Groq/OpenRouter phrases answers over a verified JSON snapshot. | Pre-LLM refusal gate + post-LLM numeric check + unit tests for out-of-scope refusals. | Falls back to deterministic template answers if no key, timeout, or any unverified number appears. |
| **Runtime chat moderation** | Secondary LLM check for subtle harassment/toxicity. | Tested HTTP `422` block path and HTTP `429` (`5/10s`) rate limit. | Fast rule-based blocklist runs *first* before calling any LLM. |
| **Ball commentary & summaries** | Async commentary & 3-highlight innings summary off the critical path. | Verified live WS balls broadcast immediately (~20ms local / 50-client replay PASS on Render) without waiting on LLM. | Template commentary fallback keeps the feed lively even without an API key or during free-tier `429` bursts. |
