# Chauwa Astha — Technical Requirements Document (TRD)

## 1. Tech Stack Overview

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Backend Runtime** | Node.js `>=22.13` (ESM) | Built-in `node:sqlite`, `node:crypto`, `node:perf_hooks`, minimal third-party attack surface |
| **Web / Realtime** | Express `^5.3.0`, Socket.IO `^4.8.1` | REST endpoints (`/health`, `/config`, `/privacy`, `/terms`, `/api/admin/*`) + low-latency duplex gameplay events |
| **Database** | SQLite (WAL mode) via `node:sqlite` | Single-file ACID storage, `BEGIN IMMEDIATE` write locks, 7 covering/lookup indexes |
| **Cache (Optional Redis)** | `CacheLayer` (Bounded LRU + TTL + optional RESP3 Redis client) | Reduces DB reads on profiles, `/config`, RBAC role resolution, and leaderboards |
| **Background Queue** | `AsyncJobQueue` + `CircuitBreaker` + exponential backoff w/ jitter | Runs async logging/external notifications without blocking gameplay event loop |
| **Frontend App** | Flutter SDK (Dart `>=3.x`), `socket_io_client`, `shared_preferences`, `audioplayers`, `google_mobile_ads`, `share_plus`, `url_launcher` | Android / iOS / Web responsive UI with custom 2D/3D canvas rendering |
| **Assets & Typography** | Local `Baloo2-Variable.ttf`, `LilitaOne-Regular.ttf`, local SFX WAV/MP3 | Zero external font CDNs; runtime artwork rendered via `CustomPaint` vector painters |
| **Process / CI** | PM2 (`ecosystem.config.cjs`), GitHub Actions (`.github/workflows/ci.yml`) | Zero-downtime restarts, automated secret hygiene scan, `npm test`, `flutter analyze`, `flutter test` |

---

## 2. Production API & Connectivity
- **Primary Endpoint**: `https://api.chauwaastha.cloud` (configured in `frontend/lib/core/config.dart`, overridable at build time via `--dart-define=SERVER_URL=...`).
- **Stale URL Migration**: `GameClient.init()` automatically upgrades saved legacy/local URLs to `AppConfig.defaultServerUrl` whenever a production `https://` endpoint is configured without `--dart-define`.
- **CORS Policy**: Non-blocking dynamic `Origin` reflection for browser/Web clients when an `Origin` header is sent (`Access-Control-Allow-Origin: <origin>`, `Vary: Origin`, `204` preflight handling) + Socket.IO `cors: { origin: true }`, while omitting wildcard `*` headers on non-browser requests.

---

## 3. Architecture & Data Flow
```
  Flutter Client (Offline-first LocalStore + Socket.IO)
        │  JWT Auth (Bearer / hello.token) + reqId idempotency keys
        ▼
  Express + Socket.IO Server (Stateless Worker Logic)
   ├── RateLimiter (Per-IP & Per-Player sliding window + persistent ip_blocks)
   ├── Security Guard (Prototype-pollution check, HTML strip, bounded payload)
   ├── CacheLayer (Users 5s TTL, Leaderboards 15s TTL, Config 60s TTL)
   ├── RoomManager (In-memory active tables, bot pacing, turn/reconnect timers)
   └── Store (SQLite WAL, BEGIN IMMEDIATE transactions, Idempotency, Audit/Error logs)
        └── BackupManager (Scheduled sqlite.backup / VACUUM INTO -> rotated snapshots)
```

### Stateless Authentication (Horizontal Scale Ready)
- Player & Admin authentication uses signed **HS256 JWTs** (`signJwt` / `verifyJwt` with timing-safe HMAC verification and 30-day expiry for players, 12h expiry for admins).
- Because session identity resides inside the verified JWT rather than sticky server memory, REST & WebSocket auth works identically behind multi-instance load balancers when paired with shared DB/Redis.
- `JWT_SECRET` should be set via environment variable (`>= 32` chars) in production; if unset in single-node deployments, a persistent 256-bit `0600` key is generated alongside the DB file.

---

## 4. Security Architecture ("Trust No One")
1. **Transport & HTTP Hardening**:
   - `x-powered-by` disabled; JSON body limit capped at `32kb`; Socket.IO buffer capped at `16kb`.
   - Security headers applied to all responses: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-DNS-Prefetch-Control: off`, `Permissions-Policy`, strict `Content-Security-Policy` (`script-src 'self'; frame-ancestors 'none'`).
2. **Input Sanitization & Anti-Injection**:
   - `assertSafePayload()` recursively rejects `__proto__`, `constructor`, `prototype` keys, excessive nesting (`depth > 6`), and oversized arrays/objects (`> 64` items).
   - `cleanName()`, `cleanEmail()`, `safeReqId()`, `safeStake()`, `safeVariant()`, `safeColor()`, and `safeRules()` coerce and clamp every field.
   - All SQL queries exclusively use prepared statements with positional `?` bindings — zero string interpolation in SQL.
   - Quick chats reject `<` / `>` and strip control characters.
3. **Password & Admin Protection**:
   - Admin accounts use per-user 16-byte random salt + `crypto.scryptSync` (64-byte key) + `timingSafeEqual`.
   - One-time owner bootstrap (`/api/admin/bootstrap`) disabled once an owner exists or protected via `ADMIN_BOOTSTRAP_KEY` with timing-safe comparison.
4. **Role-Based Access Control (RBAC)**:
   - Tables: `roles`, `permissions`, `role_permissions`, `user_roles`.
   - Built-in roles: `owner` (`*`), `admin`, `moderator`, `support`, `player`.
   - Granular permissions: `view_ops`, `view_users`, `ban_user`, `grant_coins`, `manage_backup`, `manage_roles`, `view_audit`.
5. **Rate Limiting & Persistent IP Blocking**:
   - Separate sliding-window buckets per IP (`http`, `ws_connect`, `hello_ip`, `admin_login`) and per authenticated player (`game`, `room`, `reward`, `profile`, `chat`, `lb`).
   - Repeated abuse escalates automatically into persisted `ip_blocks` rows so blocks survive process restarts; memory bucket maps evict oldest entries at capacity (`maxBuckets`) to prevent OOM under DDoS.

---

## 5. Offline-First & Concurrency Guarantees
- **Idempotency**: Reward mutations (`reward:spin`, `reward:spinDouble`, `reward:daily`, `reward:ad`, `reward:referral`, and admin `/economy/grant`) wrap execution in `store.runIdempotent(reqId, playerId, scope, fn)`, replaying the exact cached response if retried after network drops or rapid double-taps (`1,000` clicks = `1` credit).
- **Atomic Ledger**: Match stakes (`deductStakes`) and payouts (`settle`) execute inside `BEGIN IMMEDIATE` transactions with `COALESCE(coins, 0)` non-negative guards.
- **Offline Sync Queue**: Client edits to name/avatar/gender/email made while offline are stored in `LocalStore.pendingProfilePatches` and flushed automatically upon reconnection.
- **Event Loop & Graceful Shutdown**: `monitorEventLoopDelay` exposed via `/health`; `SIGINT`/`SIGTERM` cleanly close intervals, active sockets, and SQLite WAL checkpoints.

---

## 6. Socket.IO & HTTP Contracts
- **Public HTTP**:
  - `GET /health` → server stats, memory MB, event-loop p99, cache & queue health
  - `GET /config` → cached stakes, spin prizes, daily rewards, quick chats, board size
  - `GET /privacy`, `GET /terms` → dynamic legal pages (`COMPANY_NAME`, `SUPPORT_EMAIL`)
- **Admin HTTP (`/api/admin/*`, Bearer JWT + RBAC)**:
  - `POST /bootstrap`, `POST /login`
  - `GET /ops` (`view_ops` / `view_audit`)
  - `POST /backup` (`manage_backup`)
  - `POST /economy/grant` (`grant_coins`)
  - `POST /users/ban` (`ban_user`)
  - `POST /roles/assign` (`manage_roles`)
- **Socket Events**:
  - Auth/Profile: `hello`, `profile:get`, `profile:update`, `profile:transactions`, `account:delete`
  - Rewards/Social: `reward:spin`, `reward:spinDouble`, `reward:daily`, `reward:ad`, `reward:referral`, `leaderboard`
  - Rooms/Gameplay: `room:quick`, `room:create`, `room:join`, `room:bots`, `room:local`, `room:start`, `room:leave`, `game:roll`, `game:move`, `chat:emoji`, `chat:quick`
