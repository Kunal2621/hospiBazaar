# HospiBazaar Backup & Disaster Recovery Runbook

## Scope & Environments

- **Database:** MySQL 8.4 (InnoDB, `utf8mb4`, `utf8mb4_unicode_ci`, explicit UTC `default-time-zone=+00:00`).
- **Uploaded documents:** Public files (`uploads/`) and private verification/bank/invoice documents (`uploads/private/` locally; S3-compatible bucket prefixes `public/` and `private/` in staging/production).
- **Configuration & secrets:** Managed **outside** Git and **outside** backup archives (hosting environment variables / secrets manager). Never write `.env` or secret values into backups, logs, or manifests.

## RPO / RTO Targets (Proposed Launch Defaults)

| Tier | Component | Target RPO | Target RTO | Mechanism |
| --- | --- | --- | --- | --- |
| Tier 1 | MySQL 8.4 transactional DB | **<= 15 min** (with PITR / binlog or managed continuous backup) / **<= 24 h** (logical dump only) | **<= 60 min** | Managed daily snapshot + binary-log PITR (owner to enable on host) plus nightly `backup.ps1` logical dump |
| Tier 1 | Uploaded documents (S3 / disk) | **<= 15 min** (S3 versioning + replication) / **<= 24 h** (local zip) | **<= 60 min** | S3 bucket versioning + cross-region/offsite replication (or encrypted `uploads.zip` nightly) |
| Tier 2 | App runtime & static client | **0** (stateless container from Git tag) | **<= 15 min** | Redeploy pinned image via `Dockerfile` + verified environment secrets |

> Local single-host rehearsal measures script execution speed on synthetic data only. Real production RTO depends on DB size, object storage transfer bandwidth, managed provider restore latency, and owner cutover approval.

## Automated Repeatable Tooling (`hospi-bazaar/server/scripts/dr/`)

| Script | Purpose |
| --- | --- |
| `backup.ps1` | Consistent InnoDB `mysqldump` (`--single-transaction --quick --routines --triggers --events --set-gtid-purged=OFF --no-tablespaces --hex-blob --default-character-set=utf8mb4`) + `uploads.zip` archive + per-file SHA-256 `manifest.json` + `SHA256SUMS.txt`. Refuses non-loopback DB hosts unless `-AllowNonLoopback` is passed and refuses writing inside the Git repo. |
| `restore.ps1` | Runs full read-only preflight **before** any DB or filesystem write: enforces strict `SHA256SUMS.txt` allowlist (`database.sql`, `uploads.zip` only, no duplicates/missing/traversal), matches hashes against `manifest.json`, validates zip entry paths against traversal (Zip Slip), verifies both target DB (tables/views/routines/events) and target uploads dir are empty and outside the Git repo, then imports SQL via direct raw-byte stdin streaming to `mysql.exe` (no shell interpolation) in explicit UTC, extracts uploads, and invokes `verify.js`. |
| `verify.js` | Verifies exact table inventory and row counts vs manifest, zero pending migrations, 19 relational orphan checks, 16 monetary/uniqueness invariants (paise-exact), byte-size + SHA-256 hash of every restored document and DB `uploaded_files` row, required `platform_settings` keys, `terms_versions` (`buyer` & `supplier`), active `super_admin`, and pending job queues. |
| `seed-synthetic.js` | Seeds multi-tenant synthetic commerce rows and valid-magic-byte synthetic PDF/PNG/JPG/WebP documents into a fresh disposable `hb09_*` schema (never touches `.env` or real uploads). |
| `rehearse-local.ps1` | End-to-end isolated rehearsal on loopback MySQL 8.4 (`127.0.0.1:3389`, temp datadir, UTC `+00:00`), including negative tests for tampered checksum, `SHA256SUMS.txt` allowlist/traversal, missing checksum entry, non-empty uploads dir rejected before DB creation, non-empty DB overwrite rejected before uploads creation, and a backup path containing spaces & `&`. |

## Backup Cadence, Retention & Least Privilege

1. **Schedule:** Daily full backup at `02:00 UTC` (plus managed DB PITR if enabled on hosting provider).
2. **Retention:** `7` daily, `4` weekly, `12` monthly copies encrypted at rest (SSE-KMS / `age` / GPG) in a **separate account/region** from primary infrastructure.
3. **Least-privilege DB backup account (production owner setup):**
   - Grant only `SELECT`, `SHOW VIEW`, `TRIGGER`, `LOCK TABLES`, `EVENT` on `<prod_db>.*` (no `SUPER`, `DROP`, `INSERT`, `UPDATE`, `DELETE`).
   - Pass credentials via `MYSQL_PWD` environment variable or restricted `~/.my.cnf` (`0600`), never on command line arguments.
4. **Retention pruning:** Pass `-RetentionDays <N>` to `backup.ps1` to remove expired `hb-backup-*` folders only after offsite upload succeeds.

## Recovery Procedure (Fresh Schema / Clean Target)

### Phase 0 — Freeze & Protect
1. Set **`RUN_JOBS=false`** on the recovering API service so background workers (email dispatch, negotiation expiry, delivery auto-confirm) do not fire before verification finishes.
2. Put hosting edge/proxy in maintenance mode (or stop old API replicas) to stop concurrent writes during cutover.
3. Confirm required production secrets exist in the secrets manager (do **not** print or log values):
   - `NODE_ENV=production`
   - `JWT_SECRET` (min 32 chars, distinct from `FILE_LINK_SECRET`)
   - `FILE_LINK_SECRET` (min 32 chars, distinct from `JWT_SECRET`)
   - `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`
   - `CLIENT_ORIGIN` (exact HTTPS origin, not `*`)
   - `PAYMENT_MODE=razorpay`, `RAZORPAY_KEY_ID` (`rzp_live_*`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (when using S3 storage)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`

### Phase 1 — Verify & Restore Backup
```powershell
# Example (local loopback rehearsal or dedicated jump host; add -AllowNonLoopback only after verifying target!)
$env:MYSQL_PWD = "<read-from-secrets-manager>"
powershell -NoProfile -ExecutionPolicy Bypass -File "hospi-bazaar\server\scripts\dr\restore.ps1" `
  -MySqlBinDir "<path-to-mysql-8.4-bin>" `
  -DbHost "127.0.0.1" -DbPort 3306 -DbUser "<restore_user>" `
  -BackupDir "<external-path>\hb-backup-<timestamp>-<label>" `
  -TargetDb "<fresh_empty_schema>" `
  -TargetUploadsDir "<fresh_empty_uploads_dir>" `
  -VerifyReportOut "<external-path>\verify-report.json"
Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
```

> **S3 / Object Storage restore:** If production uses S3, restore objects into a fresh target bucket or prefix (`public/`, `private/`) from S3 versioning/cross-region backup before running `verify.js` against a synced local check directory.

### Phase 2 — Verify Before Cutover
1. Confirm `verify.js` exits `0` (`failed_count: 0`, `pending_migrations: []`).
2. Inspect `job_queues` in `verify-report.json`:
   - `pending_emails` — decide whether to re-enable SMTP immediately or mark stale emails skipped if older than incident window.
   - `due_auto_confirms` — confirm orders past `auto_confirm_at` should auto-confirm once `RUN_JOBS=true` (or pause if a dispute was raised offline during outage).
   - `expired_open_negotiations` / `expired_submitted_quotations` — safe to sweep automatically on restart.
3. Run `node db/migrate.js --status` against the restored schema (confirm zero pending migrations).
4. Start API with `RUN_JOBS=false` pointing at the restored DB + uploads/bucket and verify:
   - `GET /api/health` returns `200 { "ok": true, "db": "up" }`.
   - Smoke check login, marketplace catalog, an order/invoice PDF download, and a private file signed link (`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`).
5. Switch `DB_NAME` / DNS / proxy to the restored instance, then restore **`RUN_JOBS=true`** and monitor logs for 15 minutes.

### Phase 3 — Post-Incident Payment Reconciliation
1. Compare Razorpay Dashboard settlements/captures/refunds since backup timestamp against `payments` and `refunds` rows.
2. Replay any missed webhooks or use `POST /api/admin/disputes/:id/reconcile-refunds` for in-flight disputes.
3. Confirm `payments.captured_at`, `supplier_payouts.status`, and `orders.status` match gateway ground truth before releasing any supplier payout.

## Rollback Plan
- Keep the pre-restore schema/bucket read-only for at least **7 days** after cutover.
- If post-cutover smoke checks fail, switch `DB_NAME`/proxy back, keep `RUN_JOBS=false`, investigate `verify-report.json` and logs, and retry against a fresh schema.
