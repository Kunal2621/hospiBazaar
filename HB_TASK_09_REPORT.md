# HospiBazaar Task 09 — Defensive Security Review, Backup & Disaster Recovery Report

Completed defensive security hardening, positive/negative authorization verification, repeatable MySQL 8.4 + uploaded-document backup/restore tooling, RPO/RTO definition, recovery runbook ([RECOVERY_RUNBOOK.md](hospi-bazaar/docs/RECOVERY_RUNBOOK.md)), and an isolated synthetic restore rehearsal. **No `.env` or secret values were read, copied, or staged; no Git history rewrite or credential rotation was performed; no CodeRabbit or external review/upload was run; no staging/production access, commit, push, deploy, or Task 10 work was performed.** All pre-existing dirty work from Tasks 01–08 was preserved.

## Defensive Security Review & Fixes Applied

| # | Area | Finding | Minimal Defensive Fix |
| --- | --- | --- | --- |
| 1 | Secure configuration (`server/src/config.js`, `.env.example`) | `production` allowed short/dev-placeholder secrets, wildcard `CLIENT_ORIGIN=*`, and partial S3 env vars; no opt-in `DB_SSL` toggle. | Enforced `>= 32` char non-placeholder `JWT_SECRET` and `FILE_LINK_SECRET` (distinct) in `staging`/`production`, rejected `CLIENT_ORIGIN=*` in strict envs, enforced all-or-nothing S3 vars in `production`, and added opt-in `DB_SSL=true` (`{ rejectUnauthorized: true }`). Updated `.env.example` with defaults and documentation (no real values). |
| 2 | Secret exclusion (`.gitignore`) | Local backup archives (`backups/`, `*.sql.gz`, `*.dump`) and key files (`*.pem`, `*.key`) were not explicitly ignored. | Added those patterns to `hospi-bazaar/.gitignore`. Verified `hospi-bazaar/.env` is already staged as deleted (`D`) and untracked in index (history still contains commit `930cf92` — **owner action**). |
| 3 | Security headers & error logging (`server/src/app.js`) | Helmet CSP/COOP config applied only to `staging`, not `production`; unhandled errors logged full `err` objects (risking stack/metadata leakage). | Extended Helmet CSP/COOP to `production`; replaced raw `console.error(err)` with structured `{ name, code, message }` (stack only in `development`). |
| 4 | Mailer secret/PII logging (`server/src/services/mailer.js`) | When `SMTP_HOST` was empty, full email bodies (including password-reset/verification links and recipient addresses) were printed outside `test`. | Restricted full console printing to `development`; in `staging`/`production`, log only a redacted warning with truncated subject (no recipient, body, or token). |
| 5 | JWT session handling & same-second revocation (`server/src/middleware/auth.js`, `server/src/routes/auth.js`, `server/src/routes/events.js`) | `jwt.sign`/`jwt.verify` did not pin `HS256` or strictly validate integer `sub`. In addition, `payload.iat < Math.floor(password_changed_at)` failed to revoke tokens issued in the **same second** right before a password reset/change (reproduced by `task08_perf_regressions.test.js:260`). | Pinned `HS256`, required positive integer `sub`, and added `pca` (password-changed-at epoch) claim + shared `isTokenRevokedByPasswordChange(tokenIat, tokenPca, passwordChangedAt)` helper used by both HTTP `authenticate` and SSE `events.js`. Same-second tokens fail closed (`401`) unless explicitly minted with the current `password_changed_at` epoch; transparent legacy `bcrypt -> scrypt` upgrades leave `password_changed_at` unchanged so existing sessions remain valid. |
| 6 | Safe file/download headers (`server/src/routes/orders.js`, `server/src/routes/reports.js`, `server/src/routes/adminAnalytics.js`) | Invoice `Content-Disposition` interpolated `supplier_invoice_number` directly without sanitization and lacked `X-Content-Type-Options: nosniff`. Excel exports lacked `nosniff`. | Sanitized invoice filenames (`[^A-Za-z0-9._-]+` → `-`, trimmed leading/trailing `._-`, capped at 60 chars, fallback `invoice`) and added `X-Content-Type-Options: nosniff` on invoice PDF and Excel exports. |
| 7 | Payment gateway path encoding (`server/src/services/payments.js`) | Razorpay payment/refund IDs were interpolated into REST URL paths without `encodeURIComponent`. | Wrapped dynamic IDs in `encodeURIComponent(...)` for `/payments/:id/refund`, `/payments/:id`, `/refunds/:id`, and `/payments/:id/refunds`. |
| 8 | Admin settings input bounds (`server/src/routes/adminOps.js`) | Numeric check `!(Number(value) >= 0)` rejected `NaN`/`-1` but allowed `Infinity`. | Tightened to `!Number.isFinite(Number(value)) || Number(value) < 0`. |

### Reviewed & Verified Without Changes

- **Tenant & role guards:** All non-public route modules enforce `authenticate` plus role/org scoping (`hospitalId` / `supplierId` / `adminRole`). Only `catalog.js` (public catalog/terms) and `files.js` (public `/uploads/:name` + HMAC-signed `/files/:name`) intentionally omit `authenticate`.
- **SQL parameterization:** Dynamic SQL fragments across `server/src/routes/` are restricted to allowlisted enum sorts, static column names, and `?` placeholders (`db.js` pins computed `SESSION_OFFSET`).
- **Uploads & MIME verification:** `uploads.js` + `services/storage.js` validate magic bytes (`PDF`, `JPG`, `PNG`, `WEBP`), store under random 32-hex filenames, keep private files under `uploads/private/` or S3 `private/`, and require `FILE_LINK_SECRET`-signed short-lived links (`private, no-store`, `nosniff`).
- **Payment verification configuration:** Production rejects `mock` mode, incomplete keys, and `rzp_test_*` keys; webhook verification checks raw bytes with `crypto.timingSafeEqual`.
- **Client safety:** No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `document.write` found in `client/src`. JWT stored in `sessionStorage` (`client/src/api.js`); `target="_blank"` links use `rel="noreferrer"`.
- **Dependencies & lockfiles:** Three separate `lockfileVersion=3` lockfiles present (`hospi-bazaar`: 26 packages, `server`: 323 packages, `client`: 127 packages); zero new dependencies added.

### Test Assertion Note (Invoice Header Safety)

The initial `task09_security_auth.test.js` assertion `assert.ok(!inv.headers['content-disposition'].includes('X-Bad'))` failed on seeded input `INV-09";X-Bad:1` because the sanitizer safely neutralized `";` and `:` into `-`, producing `inline; filename="INV-09-X-Bad-1.pdf"`. That assertion disagreed with the intended safe contract (preserving alphanumeric invoice characters like `INV/2026-27/001` → `INV-2026-27-001.pdf` while eliminating header/parameter injection). It was replaced with stronger contract assertions: exact `^inline; filename="[A-Za-z0-9._-]+\.pdf"$` match, quote count `=== 2`, absence of `;`/`:`/`\r`/`\n` in the parameter, `inv.headers['x-bad'] === undefined`, CRLF-injection test (`INV-09\r\nX-Injected: yes`), and punctuation-only fallback (`";:/\\..` → `invoice.pdf`).

## Backup & Disaster Recovery Tooling + Runbook

Delivered under `hospi-bazaar/server/scripts/dr/` and documented in [RECOVERY_RUNBOOK.md](hospi-bazaar/docs/RECOVERY_RUNBOOK.md):

- **`backup.ps1`:** Consistent InnoDB `mysqldump` (`--single-transaction --quick --routines --triggers --events --set-gtid-purged=OFF --no-tablespaces --hex-blob --default-character-set=utf8mb4`), `uploads.zip` archive with per-file SHA-256 inventory, `manifest.json`, `SHA256SUMS.txt`, optional `-RetentionDays` pruning, loopback guard, and refusal to write inside the Git repo. Uses native .NET SHA-256 (`SHA256::Create`) for Windows PowerShell compatibility.
- **`restore.ps1`:** Full read-only preflight **before** any DB or filesystem write:
  1. Validates `manifest.json` artifact names (`database.sql`, `uploads.zip`) and 64-hex SHA-256 format.
  2. Enforces strict `SHA256SUMS.txt` **allowlist** (`database.sql`, `uploads.zip` only; rejects malformed lines, path traversal, extra entries, duplicates, missing required entries, and manifest mismatches).
  3. Validates `TargetUploadsDir` is outside the Git repo, not a file, and empty; validates every `uploads.zip` entry against Zip Slip path traversal.
  4. Validates `TargetDb` contains zero tables/views/routines/events.
  5. Only after all preflight checks pass, creates `TargetDb`, streams raw bytes from `database.sql` directly into `mysql.exe` stdin via `System.Diagnostics.ProcessStartInfo` (`UseShellExecute = $false`, explicit CreateProcessW argument quoting — **zero `cmd.exe` / shell interpolation**), extracts `uploads.zip`, and executes `verify.js`.
- **`verify.js`:** Checks table inventory & exact row counts vs manifest, zero pending migrations, 19 relational orphan checks, 16 paise-exact monetary/uniqueness invariants, byte-size + SHA-256 of every restored file and DB `uploaded_files` row, required `platform_settings`, `terms_versions` (`buyer` & `supplier`), active `super_admin`, and pending job queues.
- **`seed-synthetic.js` & `rehearse-local.ps1`:** Isolated synthetic fixture seeding and end-to-end loopback MySQL 8.4 rehearsal with automatic cleanup.

### Defined RPO / RTO Targets (Proposed Launch Defaults)

| Tier | Component | Target RPO | Target RTO | Mechanism |
| --- | --- | --- | --- | --- |
| Tier 1 | MySQL 8.4 DB | `<= 15 min` (with managed PITR/binlog) / `<= 24 h` (logical dump only) | `<= 60 min` | Managed snapshot + PITR + nightly logical dump |
| Tier 1 | Uploaded documents | `<= 15 min` (S3 versioning + replication) / `<= 24 h` (local zip) | `<= 60 min` | S3 versioning + offsite replication / encrypted nightly zip |
| Tier 2 | App runtime & client | `0` (stateless image) | `<= 15 min` | Redeploy pinned container + verified secrets |

## Isolated DR Rehearsal Results (Synthetic Data Only)

Executed on **2026-12-19T08:38:06Z** via `rehearse-local.ps1 -Port 3389` against a fresh temp datadir running **MySQL `8.4.13`** (`@@global.time_zone=+00:00`, `@@session.time_zone=+00:00`, `TZ=UTC`, loopback `127.0.0.1:3389`).

- **Source → Restore:** `hb09_src_20261219083746` → `hb09_restore_20261219083746` (from backup directory `backup with spaces & ampersand` confirming zero shell interpolation).
- **Artifacts:** `database.sql` (`85,380` bytes, `46` tables), `uploads.zip` (`1,225` bytes, `6` files across public/private PDF/PNG/JPG/WebP).
- **Verification (`verify.js`):** **`44/44` checks passed, `0` failed, `0` pending migrations** (15/15 applied).
  - Exact row counts matched across all 46 tables (incl. `users=5`, `hospitals=2`, `suppliers=2`, `products=2`, `orders=2`, `order_items=2`, `payments=2`, `refunds=1`, `supplier_payouts=2`, `order_disputes=1`, `warranties=1`, `service_requests=1`, `uploaded_files=6`, `audit_logs=1`, `notifications=1`).
  - Jobs/config prerequisites verified: all 8 required `platform_settings` keys present, `buyer` & `supplier` terms present, `1` active `super_admin`, queue snapshot `{ pending_emails: 1, failed_emails: 0, expired_open_negotiations: 0, expired_submitted_quotations: 0, due_auto_confirms: 0 }`.
- **Negative preflight tests (`5/5` passed):**
  1. Tampered `database.sql` checksum rejected before creating target schema or uploads dir.
  2. Non-allowlisted `SHA256SUMS.txt` entry (`../evil.txt`) rejected before creating target schema or uploads dir.
  3. Missing required `SHA256SUMS.txt` entry (`uploads.zip`) rejected before any writes.
  4. Non-empty `TargetUploadsDir` rejected **before** creating `TargetDb`.
  5. Non-empty `TargetDb` overwrite rejected **before** creating `TargetUploadsDir`.
- **Measured local timings (synthetic dataset, single laptop host):**
  - MySQL 8.4 init + boot: **`6,468 ms`**
  - Backup total: **`1,294 ms`** (`db_dump_ms=710`, `uploads_archive_ms=208`, script overhead incl. metadata/hashes)
  - Restore + verify total: **`6,160 ms`** (`dbRestoreMs=5,508`, `uploadsRestoreMs=40`, `verifyMs=459`, `verify_only_ms=166`)

> Local rehearsal timings are **not** production RTO guarantees; real RTO scales with DB size, network bandwidth, managed provider restore time, and cutover approval. Raw summary written to `%TEMP%\hb09-rehearsal-results.json`.

## Regression Verification

| Check | Environment | Result |
| --- | --- | --- |
| `node server/scripts/run-tests.js` (12 suites incl. `task08_perf_regressions.test.js` & `task09_security_auth.test.js`) | Fresh isolated MySQL 8.4 (`127.0.0.1:3392`, temp datadir, UTC `+00:00`, mock payments, empty SMTP) | **71/71 PASS, 0 FAIL, 0 CANCELLED, 0 SKIP** (`TEST_SUITE_EXIT=0`; wall clock `1527.6s` due to an ~18m host sleep during test #45 — no errors) |
| `npm --prefix client run build` | Local Vite 6.4.6 production build | **PASS** (`✓ built in 29.41s`; pre-existing chunk-size advisory for `index-*.js` at `552.06 kB`) |

Note: During `commerce.test.js` test #15, one non-blocking log line appeared (`Verification email failed: Client network socket disconnected before secure TLS connection was established`). No `.env` was inspected; verify SMTP test isolation separately if desired.

## Exact Files Added / Modified in Task 09

- **Modified:**
  - `hospi-bazaar/server/src/config.js`
  - `hospi-bazaar/server/src/app.js`
  - `hospi-bazaar/server/src/middleware/auth.js`
  - `hospi-bazaar/server/src/routes/auth.js`
  - `hospi-bazaar/server/src/routes/events.js`
  - `hospi-bazaar/server/src/routes/orders.js`
  - `hospi-bazaar/server/src/routes/reports.js`
  - `hospi-bazaar/server/src/routes/adminAnalytics.js`
  - `hospi-bazaar/server/src/routes/adminOps.js`
  - `hospi-bazaar/server/src/services/mailer.js`
  - `hospi-bazaar/server/src/services/payments.js`
  - `hospi-bazaar/server/test/config_security.test.js`
  - `hospi-bazaar/.env.example`
  - `hospi-bazaar/.gitignore`
- **Added:**
  - `hospi-bazaar/server/test/task09_security_auth.test.js`
  - `hospi-bazaar/server/scripts/dr/backup.ps1`
  - `hospi-bazaar/server/scripts/dr/restore.ps1`
  - `hospi-bazaar/server/scripts/dr/verify.js`
  - `hospi-bazaar/server/scripts/dr/seed-synthetic.js`
  - `hospi-bazaar/server/scripts/dr/rehearse-local.ps1`
  - `hospi-bazaar/docs/RECOVERY_RUNBOOK.md`
  - `HB_TASK_09_REPORT.md`

## Remaining Provider / Owner Actions (Cannot Be Done Locally)

1. **HB-01 (Secret Rotation & Git History Cleanup):** Commit `930cf92` previously tracked `hospi-bazaar/.env` in Git history. Rotate all previously exposed credentials (DB, `JWT_SECRET`, `FILE_LINK_SECRET`, Razorpay, SMTP) in the hosting secrets manager, ensure `JWT_SECRET` and `FILE_LINK_SECRET` are distinct `>= 32`-char random values, and decide on Git history cleanup (`git filter-repo` / fresh repo).
2. **Managed MySQL 8.4 Backups & Least Privilege:** Enable automated daily snapshots + binary-log PITR (required for `<= 15 min` RPO), enforce TLS (`DB_SSL=true`), confirm `default-time-zone=+00:00`, and create a dedicated least-privilege backup DB user (`SELECT`, `SHOW VIEW`, `TRIGGER`, `LOCK TABLES`, `EVENT`).
3. **Object Storage (S3) Durability:** Enable bucket versioning, default encryption (SSE-KMS/AES-256), private ACL / block-public-access, and cross-region/offsite replication for `public/` and `private/` prefixes; restrict API IAM keys to that bucket only.
4. **Encrypted Offsite Logical Backups & Scheduling:** Schedule nightly `backup.ps1` (or Linux equivalent) at `02:00 UTC` with archive encryption (`age`/GPG/KMS) to a separate account/region, retaining `7d / 4w / 12m`, and run a quarterly non-production restore drill against anonymized/staging data.
5. **Staging / Production Pre-Launch Gates:** Verify `npm audit` against the target deployment registry/policy, confirm reverse proxy disables buffering for SSE (`X-Accel-Buffering: no`) and preserves HTTPS/HSTS, complete Razorpay Test Mode & real-webhook verification (`RAZORPAY-VERIFICATION.md`), and resolve HB-10 email-verification policy.
6. **Same-second double password change (residual edge case):** The stateless `pca` JWT claim prevents same-second pre-change tokens from staying valid after one password change/reset. Two separate password changes within the **exact same integer second** would share the same `DATETIME` second; if strict sub-second revocation is later required, add a forward migration (`DATETIME(3)` or integer `token_version` column on `users`).
