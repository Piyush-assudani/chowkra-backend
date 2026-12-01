# Chauwa Astha (Chowkra) — Product Requirements Document (PRD)

## 1. Product Overview
**Chauwa Astha** (branded in-game as **Chowkra — Chauwa Astha**) is a cross-platform mobile and web digital adaptation of the traditional Indian 5×5 four-cowrie board game. Designed for ultra-lightweight footprint, low data usage, and high reliability across low-end Android phones, iPhones, and modern browsers.

## 2. Core Objectives
- **Zero-lag gameplay**: Real-time Socket.IO room state with deterministic step-by-step piece animation and server-authoritative move validation.
- **Cost-efficient infrastructure**: Single authoritative game server backed by SQLite WAL (with optional Redis scaling), minimal read/write IOPS via bounded in-memory caching, and zero paid external APIs required.
- **Zero dummy / fake data**: Every player metric, coin ledger, leaderboard entry, streak, and rule is persisted and computed live from real server state.
- **Store & Compliance Ready**: Instant in-app account deletion, configurable Privacy Policy & Terms of Service endpoints, GDPR/AdMob consent hooks, and clear virtual-currency disclosures (no real-money gambling or cash-out).

## 3. Game Modes & Variants
### Game Modes
1. **Vs Computer**: 1 human vs 1–3 AI bots (`2P`, `3P`, `4P`) with selectable difficulty (`easy`, `medium`, `hard`) and natural human-paced turn timing.
2. **Pass & Play**: Local hot-seat on one phone (`2P`, `3P`, `4P`), customizable player names and distinct seat colors, hosted in an isolated server room so state stays authoritative and reconnectable.
3. **Play Online (Quick Match)**: Real-time public matchmaking (`2P` or `4P`), selectable stakes (`Free`, `100`, `500`, `1,000`, `5,000` coins) with configurable wait timer before bot backfill.
4. **Play With Friends**: Private 6-digit numeric room codes (`2P`–`4P`), host-controlled start, optional coin stakes.

### Rule Variants
1. **Classic (`5×5`)**: 4 pieces per player; outer-ring clockwise track into anti-clockwise inner ring (`Kill-gate`: 1st capture required before entering inner ring); Pakka twin-piece pairs; safe crosses (`✕`).
2. **Quick (`2 Pieces` / `4 Pieces`)**: Fast 12-second turn timer for quick sessions.
3. **Time Mode (`blitz`)**: 3-minute points sprint using Chauwa Astha scoring rules.

## 4. Economy & Retention System
- **Starting Balance**: New players begin with virtual coins recorded in the `transactions` ledger.
- **Entry Fee & Table Pot**: Online staked games atomically deduct stakes inside a SQLite `BEGIN IMMEDIATE` transaction at match start and award `floor(stake × players × 0.90)` (10% virtual sink) to the winner.
- **Daily Streak**: 7-day escalating UTC-aligned reward ladder (`50 → 75 → 100 → 150 → 200 → 300 → 500` coins).
- **Lucky Spin**: Weighted prize wheel (`50` to `2,500` coins) with configurable cooldown (`SPIN_COOLDOWN_MS`, default 24h) and optional 2× Rewarded Ad double-up within a 10-minute window.
- **Rewarded Ads**: Up to `10` rewarded video claims/day (`50` coins each) on Android/iOS via Google AdMob (`Ads` wrapper safely disabled on Web/unsupported targets).
- **Referral System**: Mutual `200` coin bonus on first valid friend code redemption (self-referral and reuse blocked transactionally).
- **Leaderboards**: `All Time`, `Weekly`, and `Monthly` rankings sorted by verified coin winnings.

## 5. UX, Accessibility & Responsiveness
- **Localization**: Full English (`en`) and Hindi (`hi`) strings.
- **Device & Viewport Safety**: Portrait lock on mobile, safe-area padding for notched iPhones/Androids, `viewInsets` keyboard-aware scrollable sheets, `FittedBox`/`Flexible` text sizing to prevent horizontal overflow down to 320px screens, and `SecretField` show/hide password eye toggles for credential/admin inputs.
- **Feedback & Error Handling**: Clear loading overlays preventing double-taps, instant error/success popups on failed connections or actions, automatic mid-match reconnect on foreground resume.
- **Offline-First Cache**: Instant hydration of cached profile, leaderboard, transaction history, and queued offline profile patches via `LocalStore`.

## 6. Success & Reliability Criteria
- Zero double-spend or duplicate coin payouts under `1,000+` concurrent requests (enforced via SQLite `BEGIN IMMEDIATE` + idempotency keys).
- Zero silent drops of persistent player data during server restarts or code upgrades (WAL checkpoint + hot `VACUUM INTO` backups).
- Zero leaked secrets or personal identifiers in client/server code (enforced in GitHub CI).
