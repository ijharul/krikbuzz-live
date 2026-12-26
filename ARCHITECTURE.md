# Architecture Notes

This doc covers the design of Krikbuzz Live and walks through the three main topics for the project walkthrough:

1. How reconnecting clients get missed balls with no gaps or duplicates
2. How the AI is stopped from making up cricket stats
3. What breaks first at 100,000 concurrent fans

## 1. Overview

Everything runs in one Node.js + Express process that serves the built React app (`client/dist`), REST routes (`/api/*`), WebSocket hub (`/ws`), and the background ball simulator for `demo` (one ball every 2.5 seconds).

Keeping all of them on the same URL keeps deployment simple on Render or Railway with zero CORS setup and native same-origin `wss://` upgrades. Adding `REDIS_URL` turns on Redis pub/sub in `pubsub.js` so multiple Node instances can share live balls and chat rate limits.

For Render stability, `server/src/index.js` sets `keepAliveTimeout = 120000` and `headersTimeout = 121000` (above the proxy's idle timeout to prevent `502` disconnects), `client/public/sw.js` falls back to cached shell/scorecard responses on `502`/`503`/`504` (tagging cached API reads with `X-Krikbuzz-Cache: offline`), and `.github/workflows/keep-alive.yml` pings `/api/health` every 10 minutes (within ~744 of Render's 750 free hours/month; note GitHub pauses schedules after 60 days without commits).

```mermaid
flowchart TD
    Fans["Web & Mobile Fans (React PWA)"]
    SW["Service Worker (Offline Cache + Push)"]
    Server["Node.js + Express + ws"]

    subgraph Core["server/src"]
        Sim["ballSimulator.js (2.5s loop, monotonic seq)"]
        Engine["cricketEngine.js (scorecard math)"]
        Hub["wsHub.js (replay buffer + broadcast)"]
        PubSub["pubsub.js (local or Redis)"]
    end

    Mongo["MongoDB Atlas"]
    Redis["Redis (optional)"]
    LLM["Gemini / Groq / OpenRouter"]
    Push["Web Push (VAPID)"]

    Fans -->|"HTTPS /api + WSS /ws"| Server
    Fans --- SW
    Server --- Sim
    Server --- Hub
    Sim -->|"atomic seq + save"| Mongo
    Sim -->|"compute stats"| Engine
    Sim -->|"publish"| PubSub
    PubSub -.->|"if REDIS_URL set"| Redis
    Redis -.->|"other instances"| Hub
    PubSub -->|"broadcast"| Hub
    Hub <-->|"replay seq > since"| Mongo
    Sim -.->|"async commentary / summary"| LLM
    Server -.->|"Ask + moderation"| LLM
    Sim -.->|"throttled wicket alerts"| Push
    Push -.-> SW
```

Fallback behavior when optional services are missing:

| Service | When configured | When missing or down |
| :--- | :--- | :--- |
| Redis (`REDIS_URL`) | Redis pub/sub + distributed rate limiting | In-process events + in-memory rate limiter |
| LLM key (`GEMINI_API_KEY` etc.) | Grounded commentary, Q&A, summary, secondary moderation (auto-discovers and rotates Flash models on `404`/`429`/`5xx`) | Template responses + rule-based moderation |
| VAPID keys | Background Web Push notifications (45s cooldown per match) | Auto-generated dev keys locally; in-tab browser notifications in prod when unset |
| Local MongoDB | Persistent MongoDB or Atlas | `USE_IN_MEMORY_MONGO=true` starts an in-memory DB in dev |

## 2. Data Model

Schemas live in `server/src/db/models.js`:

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
        int lastSeq "always increasing"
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
        string text
        date createdAt
    }

    InningsSummary {
        string matchId
        int cycle
        int innings "1 | 2"
        string headline
        string[] highlights "3 highlights"
    }
```

Main indexes:
- `Ball`: `{ matchId: 1, seq: 1 }` unique (blocks duplicate writes, fast `?since=` replay) and `{ matchId: 1, cycle: 1, seq: 1 }` (scopes current match cycle)
- `Prediction`: `{ matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 }` unique (prevents double predictions even on concurrent requests) and `{ matchId: 1, status: 1, points: -1 }`
- `ChatMessage`: `{ matchId: 1, createdAt: -1 }`
- `InningsSummary`: `{ matchId: 1, cycle: 1, innings: 1 }` unique

## 3. Reconnect Replay (`wsHub.js`)

If you query MongoDB for missed balls first and only subscribe to live updates after, any ball bowled while that query runs gets skipped.

To avoid that race, `wsHub.js` registers the client in `replaying` mode **before** querying the database:

```mermaid
sequenceDiagram
    participant C as Client (wsClient.js)
    participant W as WS Hub (wsHub.js)
    participant P as Pub/Sub
    participant D as MongoDB

    Note over C: Drops at lastSeq = 40
    C->>W: Reconnect /ws?matchId=demo&since=40
    W->>W: Join room in "replaying" mode, liveBuffer = []

    par Live ball arrives mid-query
        P-->>W: ball seq = 43
        W->>W: Push seq = 43 into liveBuffer
    and Replay query runs
        W->>D: Ball.find({ matchId: "demo", seq: { $gt: 40 } }).sort({ seq: 1 })
        D-->>W: Balls 41, 42, 43
    end

    W-->>C: ball seq=41, 42, 43 (replay: true), highestSentSeq = 43
    W-->>C: replay_complete (replayedCount: 3, lastSeq: 43)
    W->>W: Drain liveBuffer, drop seq <= 43, switch to "live"
    P-->>W: ball seq = 44
    W-->>C: ball seq = 44 (live)
```

For fresh connections without `since`, `wsHub.js` also coalesces concurrent snapshot builds and caches the serialized JSON for 1s behind a per-match `cacheEpoch` counter. Whenever any ball/chat/summary event fires, the cache invalidates and `cacheEpoch` increments so an older in-flight query cannot overwrite fresh data.

When `demo` loops after innings 2 ends, `currentCycle` increments (`1 -> 2 -> 3`) while `seq` keeps growing forever via atomic `$inc: { lastSeq: 1 }` guarded by a MongoDB distributed match lease (`simLockOwner` / `simLockUntil`) plus optimistic CAS on `{ lastSeq, simLockOwner }` and `lastBallAt` cadence checking so overlapping instances during a rolling deploy can never write stale or duplicate ball states. Scoreboards filter by `cycle`, so scores reset cleanly while `?since=<seq>` keeps working. Old cycles beyond `RETAIN_CYCLES` (default `3`) are pruned automatically.

## 4. Keeping AI Answers Grounded (`aiService.js`)

JavaScript calculates every cricket stat. The LLM only turns already-computed facts into readable sentences.

```mermaid
flowchart LR
    Q["Question"] --> Snap["Compute stats (cricketEngine.js)"]
    Snap --> Gate{"Out of scope?"}
    Gate -->|"odds / weather / salary / external players"| Ref["Refuse (refused: true)"]
    Gate -->|"Match stat"| LLM["LLM prompt (facts JSON only)"]
    LLM -->|"No key / timeout / error"| Det["Deterministic answer"]
    LLM -->|"Reply text"| Check{"Every number in allowlist?"}
    Check -->|"Yes"| OK["Return answer (grounded: true)"]
    Check -->|"No"| Det
    Det --> OK
```

- Out-of-scope questions (win odds, weather, player salaries, past World Cups, unknown players) are refused before hitting any LLM.
- `verifyNumericGrounding()` pulls every number out of the LLM reply and checks it against the snapshot allowlist. If any number is not in the match data, the reply is discarded and the deterministic template answer is returned instead.
- Ball commentary runs async off the critical path after each ball is already broadcast over WS.
- Chat moderation runs a fast rule-based filter first, then calls the LLM for subtler abuse (`422` if blocked).

## 5. What Breaks First at 100,000 Fans

Right now on one Node process, 50 simultaneous clients get each ball in ~20ms locally (`min=17.3ms, max=19.9ms, spread=2.55ms`) and 50/50 with exact replay on Render's free `0.1 vCPU` tier (`p50` 43-129ms after trimming duplicate `overByOver` / `recentBalls` from WS snapshots and cutting unchanged `innings1` tables from innings-2 ball updates).

At 100,000 concurrent fans, bottlenecks would hit roughly in this order:

1. **Single-process sockets, RAM, and event loop** - 100k open WebSockets take gigabytes of RAM and hit file-descriptor limits, and looping `ws.send()` 100k times blocks one event loop. Fix: run ~20 stateless WS gateway servers connected by Redis pub/sub (or move edge gateways to `uWebSockets.js` / Go).
2. **Replay storm on MongoDB** - A network blip or deploy dropping 100k clients triggers 100k `?since=` queries at once. Fix: keep the last ~500 balls in a Redis stream/ring buffer and add reconnect jitter (already in `wsClient.js`).
3. **Slow mobile sockets buffering RAM** - Slow clients stop reading TCP frames and fill outbound memory. Fix: enforce `WS_MAX_BUFFERED_BYTES` (already set to 1 MB) and disconnect slow sockets so they catch up via `?since=`.
4. **Chat fan-out noise** - Chat volume easily dwarfs ball updates at scale. Fix: separate ball and chat pub/sub channels and batch chat broadcasts every 150-250ms.
5. **Prediction write spikes before over lock** - Thousands of fans submit picks in the same second. Fix: batch writes through a queue (`bulkWrite`) and track rankings in Redis sorted sets.
6. **LLM rate limits on `/ask`** - Repeated questions like "top scorer?" hit provider limits fast. Fix: cache answers by `(matchId, lastSeq, normalizedQuestion)` and fall back cleanly to deterministic replies.

## 6. Trade-offs

- **One Node server (Render/Railway):** simplest way to host persistent WebSockets, the 2.5s simulator, and the frontend on one URL with no Docker/Nginx. Trade-off: single instance until `REDIS_URL` is added.
- **MongoDB + Mongoose:** matches embedded teams/rosters and ball replay queries cleanly, with unique indexes preventing duplicates. Trade-off: less relational tooling than Postgres.
- **Plain ES Modules JS + Zod:** no server compile step, easy to read and explain line by line, with runtime validation on request bodies. Trade-off: no static TypeScript checks.
- **Async commentary:** keeps live score updates fast even when an LLM is slow or rate-limited. Trade-off: a new ball briefly waits for its commentary patch.
- **Hybrid rules + LLM:** fast baseline safety and guaranteed numeric accuracy. Trade-off: strict number checking can sometimes reject a valid paraphrased reply and use the template instead.
