# Krikbuzz Live — Architecture & Walkthrough Guide

This document explains how **Krikbuzz Live** works under the hood, focusing directly on the three key questions for the 20-minute AI walkthrough:

1. How a reconnecting fan gets every missed ball without duplicates or gaps
2. How we stop the AI from inventing cricket stats
3. What breaks first at **100,000 concurrent fans** (and how to fix it)

---

## 1. High-Level Architecture

Krikbuzz Live runs as **one persistent Node.js + Express server** serving:
- The built React/Vite frontend (`client/dist`)
- The REST API (`/api/*`)
- The WebSocket hub (`/ws`)
- The continuous demo ball simulator (`demo`, 1 ball every 2.5s)

Keeping everything on one URL means **zero CORS issues**, seamless **same-origin `wss://` WebSocket upgrades**, and straightforward deployment on **Render or Railway** using just `npm install --include=dev && npm run build` and `npm start`.

If you want to scale horizontally (G1), setting `REDIS_URL` switches `pubsub.js` from in-memory local broadcast to **Redis pub/sub** so multiple Node instances share live balls and rate limits.

```mermaid
flowchart TD
    Fans["Mobile & Desktop Fans (React PWA)"]
    SW["Service Worker (Offline Scorecard + Wicket Push)"]
    Server["Node.js + Express + ws Server"]

    subgraph Services["Core Modules (server/src)"]
        Sim["ballSimulator.js (2.5s Loop, Monotonic seq)"]
        Engine["cricketEngine.js (Deterministic Stats)"]
        Hub["wsHub.js (Replay Buffer + Broadcast)"]
        PubSub["pubsub.js (Local or Redis Pub/Sub)"]
    end

    Mongo["MongoDB (Users, Matches, Balls, Predictions, Chat)"]
    Redis["Redis (Optional — Multi-Instance Pub/Sub)"]
    LLM["Gemini / Groq / OpenRouter (Async + Fallback)"]
    Push["Web Push (VAPID, Optional)"]

    Fans -->|"HTTPS /api + WSS /ws"| Server
    Fans --- SW
    Server --- Sim
    Server --- Hub
    Sim -->|"Atomic seq + Write"| Mongo
    Sim -->|"Scorecard Math"| Engine
    Sim -->|"Publish Event"| PubSub
    PubSub -.->|"If REDIS_URL set"| Redis
    Redis -.->|"Fan-out to Other Nodes"| Hub
    PubSub -->|"Local Fan-out"| Hub
    Hub <-->|"Missed Ball Replay"| Mongo
    Sim -.->|"Async Commentary / Summary"| LLM
    Server -.->|"Ask Q&A + Moderation"| LLM
    Sim -.->|"Wicket Alerts"| Push
    Push -.-> SW
```

### Graceful Fallbacks When Optional Services Are Off

| Optional Service | When Enabled | When Off / Unreachable |
| :--- | :--- | :--- |
| **Redis** (`REDIS_URL`) | Multi-instance pub/sub + distributed rate limits | In-process pub/sub + in-memory rate limiter |
| **LLM Key** (`GEMINI_API_KEY` etc.) | Grounded AI commentary, Q&A, innings summary, moderation (auto-discovers active Gemini Flash models & rotates on `429`/`5xx`) | Deterministic templates + rule-based moderation |
| **VAPID Keys** | Wicket Web Push notifications (calm copy, 45s per-match cooldown) | Auto-generates dev VAPID keys locally; falls back cleanly to in-tab browser notifications in prod when unset |
| **Local MongoDB** (dev only) | Persistent MongoDB / Atlas | `USE_IN_MEMORY_MONGO=true` starts an in-memory DB automatically |

---

## 2. Data Model (MongoDB / Mongoose)

All 7 schemas live in `server/src/db/models.js`:

```mermaid
erDiagram
    User ||--o{ Prediction : "places"
    User ||--o{ ChatMessage : "posts"
    Match ||--o{ Ball : "records"
    Match ||--o{ Prediction : "scopes"
    Match ||--o{ ChatMessage : "hosts"
    Match ||--o{ InningsSummary : "summarizes"

    User {
        ObjectId _id PK
        string email UK
        string passwordHash
        string name
        string role "fan | admin"
    }

    Match {
        string matchId UK
        string status "scheduled | live | innings_break | completed"
        int oversLimit
        int currentCycle
        int currentInnings "1 | 2"
        int lastSeq "strictly increasing forever"
        bool isLooping
    }

    Ball {
        string matchId
        int seq "unique per matchId"
        int cycle
        int innings "1 | 2"
        int over
        int ballInOver
        int totalRuns
        bool isLegal
        bool isWicket
        int teamRuns
        int teamWickets
        string commentaryStatus "pending | ready | fallback"
    }

    Prediction {
        string matchId
        int cycle
        ObjectId userId FK
        int innings
        int over
        string bucket "0-5 | 6-10 | 11+"
        string status "open | scored"
        int points "10 | 3 | 0"
    }

    ChatMessage {
        string matchId
        ObjectId userId FK
        string userName
        string text "max 400 chars"
        date createdAt
    }

    InningsSummary {
        string matchId
        int cycle
        int innings "1 | 2"
        string headline
        string[] highlights "3 grounded highlights"
    }
```

### Key Indexes

| Collection | Index | Why It Exists |
| :--- | :--- | :--- |
| `Ball` | `{ matchId: 1, seq: 1 }` (unique) | Prevents duplicate ball writes & makes `seq > since` replay fast |
| `Ball` | `{ matchId: 1, cycle: 1, seq: 1 }` | Scopes scorecard & Q&A strictly to the current match cycle |
| `Prediction` | `{ matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 }` (unique) | Guarantees one prediction per fan per over even on double-clicks/concurrent requests |
| `Prediction` | `{ matchId: 1, status: 1, points: -1 }` | Fast leaderboard sorting |
| `ChatMessage` | `{ matchId: 1, createdAt: -1 }` | Fast recent chat history lookup |
| `InningsSummary` | `{ matchId: 1, cycle: 1, innings: 1 }` (unique) | Guarantees one summary per innings per cycle |

---

## 3. Walkthrough 1 — How a Reconnecting Fan Gets Missed Balls

**The tricky bug:** If you query MongoDB for missed balls (`seq > since`) *first* and subscribe to live WebSocket broadcasts *after*, any ball bowled during that database query is **lost forever** (or arrives out of order).

**Our fix (`server/src/ws/wsHub.js`):** Register the socket in `replaying` mode **before** querying MongoDB, buffer live balls in memory while the query runs, send missed balls in order, deduplicate using `highestSentSeq`, drain the buffer, and *then* flip to `live`.

```mermaid
sequenceDiagram
    participant C as Client (wsClient.js)
    participant W as WS Hub (wsHub.js)
    participant P as Pub/Sub (Local or Redis)
    participant D as MongoDB (Ball)

    Note over C: Drops network at lastSeq = 40
    C->>W: Reconnect /ws?matchId=demo&since=40

    Note over W: 1. Put socket in replaying mode BEFORE DB query
    W->>W: mode = "replaying", liveBuffer = []

    par Ball arrives mid-replay
        P-->>W: Live ball seq = 43
        W->>W: Store seq = 43 in liveBuffer
    and DB replay query runs
        W->>D: Ball.find({ matchId: "demo", seq: { $gt: 40 } }).sort({ seq: 1 })
        D-->>W: Balls 41, 42, 43
    end

    Note over W: 2. Send DB replay & track highestSentSeq
    W-->>C: ball seq=41 (replay: true)
    W-->>C: ball seq=42 (replay: true)
    W-->>C: ball seq=43 (replay: true), highestSentSeq = 43
    W-->>C: replay_complete (replayedCount: 3, lastSeq: 43)

    Note over W: 3. Drain liveBuffer, drop seq <= highestSentSeq
    W->>W: Drop duplicate seq=43; flip mode = "live"

    P-->>W: Live ball seq = 44
    W-->>C: ball seq=44 (live)
```

### Why Looping Demo Doesn't Break `since`

When `demo` finishes innings 2 and restarts, **`currentCycle` increments (`1 → 2 → 3`) while `seq` keeps increasing forever** (e.g., cycle 1 ends at `seq=74`, cycle 2 begins at `seq=75`) via atomic `$inc: { lastSeq: 1 }`. Scoreboards and Q&A filter by `cycle`, so the match cleanly resets to `0/0 (0.0 ov)` while reconnecting clients never get confused by `seq` jumping back to `1`.

Old cycles beyond `RETAIN_CYCLES` (default `3`) are pruned automatically so database size stays bounded over weeks.

---

## 4. Walkthrough 2 — Stopping the AI from Inventing Stats

LLMs are great at phrasing sentences and bad at guaranteed arithmetic. So **JavaScript owns every number; the LLM only writes prose over verified facts.**

```mermaid
flowchart LR
    Q["Fan Question"] --> Snap["1. Compute Exact Stats (cricketEngine.js)"]
    Snap --> Gate{"2. Out-of-Scope Check"}
    Gate -->|"Future winner / weather / salary / unknown player"| Ref["Refuse (refused: true)"]
    Gate -->|"Answerable from match"| LLM["3. Strict Prompt (JSON Facts Only)"]
    LLM -->|"No key / timeout / error"| Det["5. Deterministic Answer Fallback"]
    LLM -->|"Draft reply"| Num{"4. Numeric Verifier"}
    Num -->|"Every number exists in snapshot"| OK["Return Answer (grounded: true)"]
    Num -->|"Invented number found"| Det
    Det --> OK2["Return Verified Answer"]
```

- **Pre-LLM refusal:** Questions about who will win, weather/pitch, player salaries, career stats, or players not in the match are refused immediately without even calling the LLM.
- **Post-LLM numeric check:** `verifyNumericGrounding()` extracts every number in the AI's reply and confirms it exists in the computed snapshot/balls allowlist. If the LLM invents `"73"` or `"148.5"`, we discard it and serve the exact deterministic answer instead.
- **Non-blocking commentary:** Every live ball broadcasts immediately with `commentaryStatus: "pending"`. AI commentary runs in the background afterward and patches the ball via a follow-up `{ type: "commentary" }` WS event — a slow LLM never delays the scoreboard.
- **Hybrid chat moderation:** Fast rule-based profanity/spam checks run first (zero latency, works even offline/no key), followed by an optional LLM toxicity check (`HTTP 422` when blocked).

---

## 5. Walkthrough 3 — What Breaks First at 100,000 Fans

On one Node.js server, 50 concurrent WebSocket fans receive every ball in **~20ms locally** (`npm test`: `min=17.3ms, max=19.9ms, spread=2.55ms`) and **50/50 connected** on the live Render Free tier (`0.1 vCPU`, `p50` 43–129ms with 0 drops/duplicates). We also added **epoch-guarded coalesced snapshot caching** (300 simultaneous Atlas queries → ~6), trimmed duplicate `overByOver`/`recentBalls` from WS snapshots (`66.4 KB → 35.1 KB`), and omitted unchanged `innings1` tables from innings-2 `ball` events. At **100,000 concurrent fans**, things break in this order:

| Rank | What Breaks First | Why | How to Fix It |
| :--- | :--- | :--- | :--- |
| **1** | **Single-process RAM, file descriptors & WS loop** | 100k sockets hold ~2.5–5 GB of memory and hit OS open-file limits. Calling `ws.send()` 100k times per ball blocks one Node event loop (even though we already call `JSON.stringify()` only once per broadcast!). | Split across ~20 stateless WS gateway servers (5k sockets each), use Redis pub/sub between them, raise OS `ulimit -n`, or adopt `uWebSockets.js` / Go for edge gateways. |
| **2** | **MongoDB replay thundering herd** | If a deploy/network blip drops 100k fans at once, all 100k reconnect with `?since=` and slam MongoDB with 100k `Ball.find()` queries at the same second. | Keep the last ~500 balls in a **Redis ring buffer / stream** (sub-ms O(1) reads) and add random jitter to client reconnect backoff (already built into `wsClient.js`). |
| **3** | **Slow mobile clients eating RAM** | Fans on flaky 3G/4G stop reading TCP packets; outbound buffers grow until Node runs out of RAM. | Cap `ws.bufferedAmount` (already enforced via `WS_MAX_BUFFERED_BYTES=1MB`) and drop slow sockets so they catch up cleanly via `?since=`. |
| **4** | **Redis pub/sub chatter from fan chat** | At 100k fans, chat traffic dwarfs ball updates (`msg/s × gateway count`). | Put **score updates** and **fan chat** on separate pub/sub channels; shard chat by match and batch messages every 150–250ms. |
| **5** | **Prediction write spikes at over end** | Tens of thousands of fans click Predict right before an over locks, creating Mongo write/index contention. | Buffer predictions through a queue with batched `bulkWrite`, and store live leaderboards in Redis Sorted Sets (`ZINCRBY` / `ZREVRANGE`). |
| **6** | **`/ask` LLM quota & latency limits** | Viral moments trigger thousands of identical "who is top scorer?" calls per minute. | Cache answers by `(matchId, lastSeq, normalizedQuestion)` for the current ball and fall back gracefully to deterministic answers when rate-limited. |

---

## 6. Key Trade-offs

| Decision | Choice | Why | Trade-off |
| :--- | :--- | :--- | :--- |
| **Hosting** | Single Node.js server (Render / Railway) | Persistent WebSockets + continuous 2.5s simulator + same-origin `/api` and `/ws` with zero Docker/Nginx needed. | Single instance unless you add `REDIS_URL` and scale horizontally. |
| **Database** | MongoDB + Mongoose | Clean document fit for balls, embedded team rosters, and fast `{ matchId, seq }` replay queries; unique indexes prevent duplicates. | Less relational join tooling than Postgres, handled cleanly in `cricketEngine.js`. |
| **Language** | Plain ES Modules JS + Zod | Zero server build step, easy to read and debug every single line in the walkthrough, runtime request validation at every endpoint. | No compile-time TypeScript checks. |
| **Commentary** | Async, off critical path | Live score updates stay under 50ms even if Gemini is slow or offline. | Ball briefly displays `pending` before commentary patches in. |
| **Moderation & Q&A** | Hybrid rules + LLM | Sub-ms safety floor and guaranteed grounded numbers with zero dependency on external LLM uptime. | Conservative number checking can occasionally fall back to templates when an LLM paraphrases creatively. |
