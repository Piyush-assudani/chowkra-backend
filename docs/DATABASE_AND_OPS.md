# Database Schema, Backup Strategy & Server Operations

## 1. SQLite Configuration & Schema (`backend/src/store/db.js`)

SQLite runs with production pragmas tailored for single-node concurrency and crash resilience:
- `journal_mode = WAL` — concurrent reads + serialized transactional writes without blocking readers
- `synchronous = NORMAL` — safe ACID commits in WAL mode with low fsync overhead
- `busy_timeout = 5000` — queues contended writers up to 5 seconds cleanly
- `foreign_keys = ON` — strict referential integrity for RBAC mappings

### Core Tables
1. **`users`**: `player_id` (PK), `user_id` (UNIQUE 7-digit code), `name`, `avatar`, `gender`, `email`, `coins`, `wins`, `losses`, `xp`, `last_spin_at`, `last_spin_won`, `last_spin_double_at`, `daily_day`, `daily_date`, `ads_date`, `ads_count`, `last_ad_at`, `referral` (UNIQUE), `referred_by`, `password_hash`, `role`, `banned_until`, `app_version`, `created_at`, `updated_at`.
2. **`transactions`**: `id` (PK), `player_id`, `amount`, `reason`, `ref`, `created_at`.
3. **`idempotency_keys`**: Composite PK `(key, player_id, scope)`, `response_json`, `expires_at` (24h retention, pruned periodically on write).
4. **`roles`**, **`permissions`**, **`role_permissions`**, **`user_roles`**: Normalized RBAC authorization graph (`ON DELETE CASCADE`).
5. **`ip_blocks`**: `ip` (PK), `reason`, `blocked_until`, `strikes`, `updated_at`.
6. **`error_logs`**: Bounded operational error tracker (auto-capped at latest `500` rows).
7. **`audit_logs`**: Bounded admin audit trail (auto-capped at latest `2,000` rows).

### Indexes
- `idx_users_referral` on `users(referral)` — instant referral code lookup
- `idx_users_coins` on `users(coins DESC)` — fast wealth queries
- `idx_tx_player_time` on `transactions(player_id, id DESC)` — instant per-user history pagination
- `idx_tx_reason_time_player` on `transactions(reason, created_at, player_id, amount)` — covering index for `All Time`, `Weekly`, and `Monthly` leaderboards
- `idx_idemp_exp` on `idempotency_keys(expires_at)` — O(log N) expired key pruning
- `idx_err_created` on `error_logs(created_at DESC)` & `idx_audit_created` on `audit_logs(created_at DESC)`

---

## 2. Keeping the Database Safe on Your Server

Your SQLite database files live inside **`backend/data/`** (by default `DB_PATH=data/chowkra.db`, accompanied by `chowkra.db-wal`, `chowkra.db-shm`, and `.jwt_secret`). Because `backend/data/` is listed in `backend/.gitignore`, Git pulls/resets never overwrite your live database—as long as you never delete `backend/data/` or run `git clean -fd` with `-x`.

### Recommended Server Environment (`backend/.env`)
```env
NODE_ENV=production
PORT=3000
DB_PATH=/var/lib/chauwaastha/chowkra.db
JWT_SECRET=<generate-64-hex-chars-with-openssl-rand-hex-32>
BACKUP_DIR=/var/lib/chauwaastha/backups
ADMIN_BOOTSTRAP_KEY=<strong-random-key>
```
Storing `DB_PATH` outside the git working tree (`/var/lib/chauwaastha/chowkra.db`) is the safest setup of all: even deleting and re-cloning the app code folder leaves the database and backups untouched.

---

## 3. Automated Backups & Instant Manual Snapshots

`BackupManager` (`backend/src/infra/backup.js`) creates hot, WAL-consistent SQLite snapshots using Node's native `sqlite.backup()` (and `VACUUM INTO` for synchronous calls) without stopping the server:
- **Automatic Schedule**: Every **6 hours** (`21,600,000 ms`), keeping the latest **7 snapshots** automatically rotated.
- **Integrity Check**: `verifyBackup(file)` runs `PRAGMA integrity_check` to confirm every backup file is uncorrupted.
- **On-demand Admin Backup**: `POST /api/admin/backup` (requires `manage_backup` permission).

### Manual CLI Backup & Restore Commands (Run on Server)
```bash
# 1. Create a guaranteed hot WAL-safe snapshot using SQLite CLI:
sqlite3 /var/lib/chauwaastha/chowkra.db ".backup '/var/lib/chauwaastha/backups/manual-$(date +%F-%H%M).db'"

# 2. Verify backup integrity (must print 'ok'):
sqlite3 /var/lib/chauwaastha/backups/manual-*.db "PRAGMA integrity_check;"

# 3. Safe server code update WITHOUT losing DB (using PM2):
cd /path/to/backend
git pull origin main
npm ci --omit=dev
npm test
pm2 reload ecosystem.config.cjs --update-env

# 4. Restore from a snapshot (stop server cleanly first so WAL isn't overwritten):
pm2 stop all
rm -f /var/lib/chauwaastha/chowkra.db-wal /var/lib/chauwaastha/chowkra.db-shm
cp /var/lib/chauwaastha/backups/chowkra-YYYYMMDD-HHMMSS.db /var/lib/chauwaastha/chowkra.db
pm2 start ecosystem.config.cjs
```
