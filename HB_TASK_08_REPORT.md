# HospiBazaar Task 08 — Local Load, Stress & Recovery Testing Report

Completed repeatable, authorized **local-only** load, stress, propagation, shared-NAT, idempotency, and recovery testing for HospiBazaar against a disposable loopback Express server (`127.0.0.1:4088`) and an isolated MySQL 8.4.13 instance (`127.0.0.1:3388`, explicit UTC `+00:00`, fresh temp data directory). **Zero new npm dependencies** were added. **No `.env` or secrets** were read, copied, or staged; **no Railway, staging, or production environments**, **no attack/exploit traffic**, **no CodeRabbit/external review**, **no commit/push/deploy**, and **no Task 09 work** were performed. All pre-existing edits from Tasks 01–07 were preserved.

## Safety Controls & Environment

| Setting | Value |
| --- | --- |
| Loopback guard | `server/scripts/load/guard.js` rejects non-loopback HTTP/DB hosts, non-`http:` protocols, remote-looking URLs (`railway`/`prod`/`staging`/etc.), non-`hb08_*` database names, `NODE_ENV=production|staging`, non-`mock` `PAYMENT_MODE`, and non-empty `SMTP_HOST`. |
| App target | `http://127.0.0.1:4088` via `server/scripts/load/server-wrapper.js` (`NODE_ENV=development` so real rate limiters are active; zero routes added to `src/app.js`). |
| Database | Installed MySQL 8.4.13.1-winx64 (`%TEMP%\hbqa-1797335917850\mysql-8.4.13.1-winx64\bin`), fresh temp data dir (`%TEMP%\hb08-mysql-20261219121542`), `bind-address=127.0.0.1`, `port=3388`, `default-time-zone=+00:00`, `TZ=UTC`, `max_connections=300`, `innodb_buffer_pool_size=256M`, `slow_query_log=1`, `long_query_time=0.25`. Started hidden detached via `Start-Process -WindowStyle Hidden`. |
| Gateway & email | `PAYMENT_MODE=mock`, `SMTP_HOST=''` (no-op email; console spam suppressed in child wrapper). |
| Synthetic data | `2` admins, `220` verified hospitals, `30` verified suppliers, `250` initial approved products (growing during product-creation/approval probes), `100` initial historical orders, `500` initial notifications; test-only RFC-5737 `X-Forwarded-For` IPs (`192.0.2.x`, `198.51.100.x`, `203.0.113.x`) for distinct-IP runs and `203.0.113.77` for shared-NAT runs. |

## Machine Limits (Local Single-Host)

- **CPU:** Intel Core i3-10110U @ 2.10 GHz (`4` logical processors, 15W mobile part)
- **RAM:** `7.84 GiB` (`8,416,186,368` bytes)
- **Runtime:** Node.js `v22.14.0`, Windows PowerShell 5.1
- **Contention note:** Load generator, Express API server, and MySQL 8.4 all shared the same 4-thread laptop CPU and RAM over loopback.

## Repeatable Commands

Run from repository root (`C:\Users\LENOVO\Downloads\hospiBazaar`):

```powershell
# Full Task 08 suite (baseline, idempotency, NAT realism, all 3 launch targets, bounded stress, recovery, invariants)
powershell -NoProfile -ExecutionPolicy Bypass -File "hospi-bazaar\server\scripts\load\run-local.ps1" -Phase "all" -Tag "after-full" -PoolLimit 30 -QueueLimit 500 -ActiveMs 35000 -StressActiveMs 20000 -SessionsCount 200 -Nat "both"

# Focused rerun (Target 2, Target 3, bounded stress, recovery, invariants)
powershell -NoProfile -ExecutionPolicy Bypass -File "hospi-bazaar\server\scripts\load\run-local.ps1" -Phase "target_active,target_burst,stress,recovery,invariants" -Tag "after-v3" -PoolLimit 30 -QueueLimit 500 -ActiveMs 35000 -StressActiveMs 20000 -SessionsCount 100

# Target 1 steady-state rerun (offered 240/min: 15s warmup + 60s steady-state + drain, requiring sse.ready.ok)
powershell -NoProfile -ExecutionPolicy Bypass -File "hospi-bazaar\server\scripts\load\run-local.ps1" -Phase "target_sessions" -Tag "target1-steady" -PoolLimit 30 -QueueLimit 500 -SessionsRatePerMin 240 -SessionsWarmupMs 15000 -SessionsSteadyMs 60000 -Nat "both"
```

Raw JSON outputs were saved in `%TEMP%\hb08-results-before-core.json`, `%TEMP%\hb08-results-before-sessions.json`, `%TEMP%\hb08-results-after-full.json`, `%TEMP%\hb08-results-after-v2.json`, `%TEMP%\hb08-results-after-v3.json`, and `%TEMP%\hb08-results-target1-steady.json`.

## Pass Thresholds (Local Launch Gates)

| Gate | Threshold | Post-Fix Result | Status |
| --- | --- | --- | --- |
| Target 1: `200` new customer sessions/min | `>= 200` successful complete sessions per actual measured steady-state minute (warmup & drain separated, `0%` errors, `sse.ready.ok` required), `p95 < 2000 ms` | Offered `240/min` (`15s` warmup + `60.00s` steady + `0.00s` drain, `scrypt$32768$8$1$` verified on all `252` accounts). **Shared NAT:** **`240.00/min`** (`240/240` steady, `60/60` warmup, `0` errors, steady `p95=309.85 ms`). **Distinct IP:** **`240.00/min`** (`240/240` steady, `60/60` warmup, `0` errors, steady `p95=192.33 ms`). *(Prior 200-only non-warmed run measured `199.39/min` and `197.51/min` due to final-request drain past 60s.)* | **PASS** |
| Target 2: `200` simultaneously active users | Exact `200` active workers + SSE attached, `0%` 5xx, `p95 < 2000 ms` | `200` active workers, `204` SSE (`178` auth + `21` public + probe listeners), `serverPeakInFlight=172`, `3,543/3,543` (`0%` err), `80/80` checkouts, `p95=1,554.51 ms`, `0` row lock waits. | **PASS** |
| Target 3: `200` simultaneous request burst | Exact `200` in-flight achieved, `0%` 5xx, clean drain | Read burst: `200/200` (`0%` err, `serverPeakInFlight=200`, `p95=2,068.08 ms`). Mixed burst: `200/200` (`0%` err, `serverPeakInFlight=200`, `p95=2,216.04 ms`). | **PASS** |
| 2-second cross-panel propagation under load | `100%` delivered `<= 2000 ms`, `0` missed | Target 2 (200 active): **`35/35` (`100%`)**, `max=617.47 ms`. Stress (250 active): **`14/14` (`100%`)**, `max=1,755.19 ms`. | **PASS** |
| Shared NAT handling (single IP) | `0` collateral `429`s for 75 checkouts, 65 public SSE, 315 logins across accounts; per-account/user caps intact | `75/75` checkouts (`201`), `65/65` public SSE (`200`), `315/315` logins (`401`, no `429`). Post-auth per-user write caps enforced (`60/15m` checkout, `120/15m` negotiations). | **PASS** |
| Safe idempotency | Duplicate capture/webhook/approve/empty-cart rejected or idempotent without double charge | `7/7` cases passed. | **PASS** |
| Persisted business invariants | `0` violations across all 15 SQL invariants | `15/15` passed (`0` violations across `720` orders, `482` captured payments, `482` payouts, `3,650` notifications, `1,938` audit logs). | **PASS** |
| Recovery | `/api/health` `200`, graceful shutdown exit `0`, SSE stale-cursor `resync`, baseline error rate `0%` | Passed (`exitCode=0`, `forced=false`, `gotResync=true`, recovery baseline `95/95` `0%` err, `p50=27.44 ms`, `poolQPeak=0`). | **PASS** |

## Concrete Local Bottlenecks Found & Fixed

| # | Root Cause (with Baseline Evidence) | Minimal Fix Applied | Verified Impact |
| --- | --- | --- | --- |
| 1 | Pure-JS `bcryptjs` cost-12 blocked Node's main V8 thread (`2,324 ms` per compare, max `~26 logins/min`). Under `20` sessions launched at `200/min`, `18/20` hit `ETIMEDOUT` (`achieved=5.18/min`, `elP95=518 ms`). Under `300/min` stress, `19/20` timed out (`2.87/min`). | Added zero-dependency `server/src/services/password.js` using native C++ `crypto.scrypt` (`N=32768, r=8, p=1`, `32 MiB` memory-hard, libuv threadpool) with seamless `bcryptjs` fallback + transparent login upgrade (`needsRehash`). Updated `auth.js`, `adminUsers.js`, `team.js`. | Target 1 `200/min`: `200/200` (`0%` err, `199.39/min` shared NAT, `197.51/min` distinct IP). Stress `300/min`: `100/100` (`0%` err, `296.18/min`, `p95=850.5 ms`). |
| 2 | Default `DB_POOL_LIMIT=10` & `DB_QUEUE_LIMIT=100` capped concurrency at `111`, throwing unhandled `Queue limit reached.` HTTP `500`s (`45%` err on 200 read burst, `46.5%` on 200 mixed burst, `56%` on 250 mixed burst, `8.67%` on 200 active users) while MySQL used only `11/300` connections. | Raised defaults in `server/src/config.js` to `DB_POOL_LIMIT=30`, `DB_QUEUE_LIMIT=500` (env overrides and validation preserved). Mapped pool queue/limit/connection-lost errors to HTTP `503` + `Retry-After: 2` in `server/src/app.js`. | Read burst `200`: `45% → 0%` err (`serverPeakInFlight=200`). Mixed bursts `200/250/300`: `46.5–56% → 0%` err. |
| 3 | `routes/cart.js` `cartId()` ran `INSERT IGNORE INTO carts` on every `GET /api/cart`, producing `66/68` slow queries (`>250 ms`) and `513` InnoDB row lock waits under 200 active users. | Read-first `SELECT id FROM carts` in `cartId()`; `GET /api/cart` passes `{ create: false }` so empty carts perform zero DB writes. | `INSERT IGNORE INTO carts` disappeared from slow log. |
| 4 | `POST /api/cart/items` (`SELECT ... FROM cart_items ... FOR UPDATE` on empty gap) caused **24/25 `ER_LOCK_DEADLOCK` (1213)** HTTP `500`s under concurrent adds; `POST /api/cart/checkout` `loadLines(..., { lock: true })` took `FOR UPDATE` X-locks across joined `products`/`suppliers`/`supplier_verification` (`94` slow queries in `after-v2`). | Serialized per-user cart mutations by locking parent `carts` row by PK (`SELECT id FROM carts WHERE id = ? FOR UPDATE`) and removed gap-locking `FOR UPDATE` on `cart_items` / joined catalog tables inside `cart.js`. | Target 2 active `200`: `34/84 → 0/80` errors (`80/80` checkouts), `rowLockWaits`: `513 → 0`. Mixed burst `200/250/300`: `0` HTTP `500`s. |
| 5 | `POST /api/payments/mock-capture` generated `pay_mock_${Date.now()}` without entropy, colliding on `uq_payments_rzp_payment` when two hospitals captured in the same ms (`2/26` `409`s in `after-full`). | Appended `crypto.randomBytes(4).toString('hex')` in `server/src/routes/payments.js`. | `0` mock-capture collisions in `after-v2` and `after-v3`. |
| 6 | Shared hospital NAT IP (`203.0.113.77`) hit `429` at `60` checkouts, `120` negotiation writes, `50` public SSE streams, and `300` logins (`15/75`, `15/135`, `15/65`, `15/315` blocked). | Raised shared-NAT IP backstops in `app.js` (`login: 300→1000`, `checkout/pay: 60→600`, `rfq/nego: 120→1000`) while keeping strict per-account login (`20/15m`) and adding post-auth per-user write caps (`60/15m` checkout in `cart.js`, `120/15m` negotiations in `negotiations.js`). Raised `MAX_PUBLIC_CONNS_PER_IP` (`50→250`, global `500` unchanged) in `realtime.js`. | `75/75` checkouts (`201`), `65/65` public SSE (`200`), `315/315` logins (`401`, no `429`). |
| 7 | Redundant 2nd `SELECT UNIX_TIMESTAMP(password_changed_at) FROM users` on every authenticated request and every 20s SSE heartbeat; unsynchronized 20s heartbeat wave. | Added `loadContextWithMeta()` in `middleware/auth.js` (single `users` query; does not leak field on `req.user`), reused in `routes/events.js`. Added `0–5s` jitter to heartbeat interval in `services/realtime.js`. | Cuts auth DB queries by `33–50%` per request/heartbeat. |
| 8 | **Review fix — Legacy password upgrade race in `POST /api/auth/login`:** Initial fix issued an unconditional `UPDATE users SET password_hash = ?, last_login_at = NOW() WHERE id = ?`, which could overwrite a concurrent password reset/change/suspension or issue a session token from stale credentials. | Updated `server/src/routes/auth.js` to keep `verifyPassword`/`hashPassword` outside DB locks and compare-and-swap via `WHERE id = ? AND status = 'active' AND password_hash = ? AND UNIX_TIMESTAMP(password_changed_at) <=> ?` (both upgrade and non-upgrade paths). On `affectedRows !== 1`, re-reads current row: returns `403` for suspended/invited, `401` if `password_changed_at` changed or hash changed to a non-matching password (including same-second updates), and only allows legitimate concurrent legacy upgrades after re-verifying against the winning `scrypt$` hash without bumping `password_changed_at`. Re-checks `loadContext(row.id)` before issuing token. | Verified deterministically across `7/7` barrier-synchronized race scenarios in `task08_perf_regressions.test.js` (reset, change-password, user suspension, same-second hash swap, non-upgrade change, legitimate twin upgrades preserving prior sessions, and hospital membership suspension). |

## Raw Results Summary (BEFORE vs AFTER)

| Scenario | Run | Reqs | Errors | Rate % | RPS | `p50` ms | `p95` ms | `p99` ms | `max` ms | Peak Client / Server In-Flight | Peak SSE | Peak RSS MB | `elP95` ms | Pool / Q Peak | MySQL QPS | Lock Waits | Slow Q |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline (10 active, 15s) | BEFORE | 130 | 0 | 0.00 | 7.93 | 21.28 | 96.08 | 211.99 | 237.86 | 4 / 5 | 14 | 117.7 | 37.91 | 8 / 0 | 72.35 | 5 | 0 |
| Baseline (10 active, 15s) | AFTER (`after-full`) | 150 | 0 | 0.00 | 9.18 | 24.10 | 75.56 | 171.08 | 218.79 | 4 / 4 | 14 | 121.1 | 40.08 | 8 / 0 | 83.93 | 1 | 0 |
| Target 1: 200/min (`n=20` BEFORE) | BEFORE (`distinct`) | 28 | 18 | 64.29 | — | 15,011* | 15,033* | 15,043* | 15,043* | 20 / 20 | 0 | 104.6 | 518.26 | 10 / 1 | 5.00 | 0 | 0 |
| Target 1: 200/min (`n=200`) | AFTER (`shared NAT`) | 1,000 | 0 | 0.00 | 16.62 | 19.71 | 479.01 | 569.15 | 1,084.46 | 7 / 7 | 8 | 175.7 | 65.90 | 4 / 0 | 50.29 | 0 | 0 |
| Target 1: 200/min (`n=200`) | AFTER (`distinct IP`) | 1,000 | 0 | 0.00 | 16.46 | 20.43 | 1,269.88 | 1,625.38 | 2,040.48 | 12 / 11 | 10 | 232.7 | 103.61 | 7 / 0 | 49.87 | 0 | 0 |
| Target 2: 200 active (35s) | BEFORE | 3,783 | 328 | 8.67 | 99.14 | 512.38 | 1,502.03 | 1,872.84 | 2,393.12 | 200 / 112 | 204 | 232.1 | 311.16 | 10 / 100 | 497.98 | 513 | 45 |
| Target 2: 200 active (35s) | AFTER (`after-v3`) | 3,543 | **0** | **0.00** | 92.62 | 732.25 | 1,554.51 | 1,700.10 | 2,060.11 | 200 / 172 | 204 | 265.6 | 364.38 | 30 / 141 | 440.18 | **0** | 17 |
| Target 3: Burst 200 read | BEFORE | 200 | 90 | 45.00 | 116.08 | 1,146.27 | 1,580.63 | 1,637.74 | 1,644.95 | 200 / 111 | 0 | 119.7 | 157.29 | 10 / 100 | 162.32 | 0 | 0 |
| Target 3: Burst 200 read | AFTER (`after-v3`) | 200 | **0** | **0.00** | 91.62 | 1,868.20 | 2,068.08 | 2,102.11 | 2,106.38 | 200 / **200** | 0 | 128.3 | 181.53 | 30 / 141 | 215.10 | 0 | 0 |
| Target 3: Burst 200 mixed | BEFORE | 200 | 93 | 46.50 | 97.85 | 1,397.93 | 1,926.62 | 1,975.12 | 1,975.99 | 200 / 111 | 0 | 120.1 | 387.45 | 10 / 100 | 278.73 | 69 | 0 |
| Target 3: Burst 200 mixed | AFTER (`after-v3`) | 200 | **0** | **0.00** | 85.29 | 1,965.94 | 2,216.04 | 2,239.59 | 2,250.39 | 200 / **200** | 0 | 141.1 | 434.11 | 30 / 170 | 398.72 | **0** | 0 |
| Stress: Burst 250 mixed | BEFORE | 250 | 140 | 56.00 | 89.99 | 1,485.65 | 2,672.91 | 2,686.46 | 2,690.57 | 250 / 111 | 0 | 120.3 | 542.64 | 10 / 100 | 224.54 | 73 | 0 |
| Stress: Burst 250 mixed | AFTER (`after-v3`) | 250 | **0** | **0.00** | 65.88 | 3,200.21 | 3,643.02 | 3,664.10 | 3,677.86 | 250 / **250** | 0 | 136.3 | 656.93 | 30 / 220 | 328.50 | **0** | 0 |
| Stress: Burst 300 mixed | AFTER (`after-v3`) | 300 | **0** | **0.00** | 94.07 | 2,607.32 | 3,042.98 | 3,058.18 | 3,065.72 | 300 / **300** | 0 | 158.2 | 382.99 | 30 / 268 | 436.50 | **0** | 0 |
| Stress: Active 250 (20s) | BEFORE | 2,311 | 561 | 24.28 | 102.10 | 679.22 | 1,714.19 | 2,346.99 | 2,434.41 | 250 / 113 | 254 | 220.8 | 467.66 | 10 / 100 | 439.23 | 241 | 21 |
| Stress: Active 250 (20s) | AFTER (`after-v3`) | 2,071 | 6† | 0.29† | 90.56 | 998.46 | 1,981.73 | 2,275.32 | 3,295.22 | 250 / 249 | 254 | 277.5 | 450.10 | 30 / 215 | 415.82 | **0** | 15 |
| Stress: Sessions 300/min | BEFORE (`n=20`) | 24 | 19 | 79.17 | 1.15 | 15,012 | 15,016 | 15,017 | 15,017 | 20 / 20 | 0 | 221.7 | 304.35 | 10 / 0 | 4.65 | 0 | 0 |
| Stress: Sessions 300/min | AFTER (`n=100`) | 500 | **0** | **0.00** | 24.68 | 16.19 | 586.87 | 814.61 | 1,013.30 | 9 / 9 | 13 | 381.4 | 51.74 | 30 / 0 | 74.33 | 0 | 0 |
| Recovery baseline (10 active) | AFTER (`after-v3`) | 95 | **0** | **0.00** | 8.65 | 27.44 | 142.64 | 337.79 | 337.79 | 4 / 4 | 10 | 277.0 | 41.22 | 30 / 0 | 55.24 | **0** | 2 |

\* BEFORE Target 1 latency column shows `POST /api/auth/login` latency (`18/20` hit `ETIMEDOUT` at 15s).
† All `6` errors in `after-v3` Stress Active 250 were `404` on `POST /api/orders/:id/confirm` caused by leftover `cart_items` from the preceding uncleaned `burst_250/300_mixed` run splitting checkout into a second supplier order (not a server `500` or lock failure; `0` HTTP `500`s and `0` lock waits).

### Target 1 Steady-State Verification (`target1-steady`, `offered = 240/min`, `scrypt$32768$8$1$`)

All `252/252` `@hb08.test` accounts were verified in MySQL to hold `scrypt$32768$8$1$` hashes (`SCRYPT_N=32768, SCRYPT_R=8, SCRYPT_P=1`, `32 MiB` memory-hard; **no weakening**, **no rate-limit changes**). Each complete session required `POST /api/auth/login` (`200`), `GET /api/events` (`ready` event received), `GET /api/auth/me` (`200`), `GET /api/products?page=1&limit=12` (`200`), `GET /api/categories` (`200`), and `GET /api/products/:slug` (`200`).

| Mode | Warmup (`[0s, 15s)`) | Steady-State (`[15s, 75s)`, exact `60.000s`) | Drain (`>= 75s`) | Overall (`elapsed`) | Steady Completions/min | Steady Session `p50` / `p95` / `p99` / `max` ms | Login `p50` / `p95` / `max` ms | HTTP Reqs / Errs | Pool / Q Peak | `elP95` ms | MySQL QPS / Lock Waits / Slow Q |
| --- | --- | --- | --- | --- | ---: | --- | --- | ---: | ---: | ---: | --- |
| **Shared NAT** (`127.0.0.1`) | `60` launched, `60` ok, `0` fail | `240` launched, `240` ok, `0` fail | `0` launched, `0` ok, `0` fail (`0.00s`) | `300/300` (`74.92s`, `240.26/min`) | **`240.00`** | `156.60 / 309.85 / 366.38 / 394.25` | `150.32 / 286.55 / 373.63` | `1,500 / 0` | `5 / 0` | `45.58` | `60.42 / 0 / 0` |
| **Distinct IP** (RFC-5737) | `60` launched, `60` ok, `0` fail | `240` launched, `240` ok, `0` fail | `0` launched, `0` ok, `0` fail (`0.00s`) | `300/300` (`74.90s`, `240.31/min`) | **`240.00`** | `147.84 / 192.33 / 261.47 / 327.86` | `134.29 / 179.66 / 309.19` | `1,500 / 0` | `4 / 0` | `46.83` | `60.45 / 0 / 0` |

*(Historical note: the initial `after-full` run launched exactly `200` sessions without warmup and recorded `199.39/min` shared NAT and `197.51/min` distinct IP because the final session drained `0.18–0.76s` past `60.00s`. Those figures are preserved unrounded in the table above.)*

### Target 1 Login Latency (`POST /api/auth/login`, `n=200`, historical `after-full`)

- **Shared NAT (`200/200`, `199.39/min`):** `min=322.44 ms`, `mean=461.10 ms`, `p50=445.79 ms`, `p90=524.14 ms`, `p95=569.15 ms`, `p99=878.81 ms`, `max=1,084.46 ms`
- **Distinct IP (`200/200`, `197.51/min`):** `min=381.90 ms`, `mean=1,079.17 ms`, `p50=1,119.84 ms`, `p90=1,474.04 ms`, `p95=1,625.38 ms`, `p99=1,914.42 ms`, `max=2,040.48 ms`

### Cross-Panel 2-Second Propagation Under Load (`after-v3`)

Measured end-to-end from mutation HTTP start to SSE `invalidate` arrival across public, supplier, admin, and hospital streams while 200 (or 250) users ran concurrently:

| Channel | Target 2 (200 active, `n=5` probes) `p50` / `p95` / `max` ms | Stress (250 active, `n=2` probes) `p50` / `max` ms |
| --- | --- | --- |
| Product approve → Public SSE | `170.69 / 609.66 / 609.66` | `68.78 / 590.26` |
| Product approve → Supplier SSE | `170.83 / 609.79 / 609.79` | `69.03 / 590.36` |
| Product approve → Admin SSE | `170.93 / 609.90 / 609.90` | `69.24 / 590.43` |
| Order confirm → Hospital SSE | `81.66 / 220.50 / 220.50` | `124.02 / 1,422.40` |
| Order confirm → Supplier SSE | `22.68 / 81.17 / 81.17` | `123.72 / 288.17` |
| Order confirm → Admin SSE | `22.78 / 81.45 / 81.45` | `123.91 / 288.29` |
| Negotiation offer → Supplier SSE | `62.80 / 617.47 / 617.47` | `1,478.06 / 1,755.19` |
| **Overall** | **`35/35` (`100%`) `<= 2000 ms`** (`p50=81.45`, `p95=609.90`, `max=617.47`) | **`14/14` (`100%`) `<= 2000 ms`** (`p50=288.17`, `max=1,755.19`) |

*(Baseline propagation note: `after-full` baseline `10` active also delivered `28/28` (`100%`) within 2s, `p50=36.36 ms`, `p95=63.97 ms`, `max=104.84 ms`.)*

### Shared NAT Realism (`after-full`, single IP `203.0.113.77`, real rate limiters enabled)

- `75` checkouts across buyers: **BEFORE** `60× 201, 15× 429` → **AFTER** `75× 201` (`0` `429`s)
- `65` concurrent public SSE connections: **BEFORE** `50× 200, 15× 429` → **AFTER** `65× 200` (`0` `429`s)
- `135` negotiation writes (`product_id=1`, repeated buyer): **BEFORE** `120× 201, 15× 429` → **AFTER** `15× 201, 120× 409` (duplicate-open-negotiation domain guard; `0` `429`s)
- `315` logins across distinct emails: **BEFORE** `300× 401, 15× 429` → **AFTER** `315× 401` (`0` `429`s)

### Idempotency & Business Invariants

- **Idempotency (`after-full`, `7/7` pass):** `checkout_pay_capture` (`ok`), `duplicate_mock_capture_no_double_charge` (`409` safe rejection of newly-generated mock payment ID), `conflicting_webhook_payment_id_409` (`409`), `duplicate_empty_cart_checkout_400` (`400`), `duplicate_same_webhook_idempotent_200` (`[200, 200]`), `duplicate_product_approve_409` (`409`), `bad_webhook_signature_400` (`400`).
- **Persisted SQL invariants (`after-v3`, `15/15` pass, `0` violations):** zero duplicate `order_number`/`po_number`, zero order total mismatches, zero orders missing items or history, zero overcaptured orders, zero paid orders missing capture, zero paid orders with payout count `<> 1`, zero payout net mismatches, zero duplicate `negotiation_id` in `order_items`, zero negative prices/MOQ/cart amounts, zero duplicate `razorpay_payment_id`, zero captured payments missing `captured_at`.

### Recovery (`after-v3`)

- `/api/health` immediately post-stress: `200 { ok: true, db: "up" }`
- Graceful shutdown: `exitCode=0`, `forced=false`
- Reconnect with stale cursor `a0634aa040b73674:375`: received `resync` with new epoch `73fed720e4825b8f`
- Post-stress baseline (`10` active, 10s): `95/95` (`0%` err), `p50=27.44 ms`, `poolQPeak=0`, `rowLockWaits=0`

## Regression Verification

| Suite | Schema | Result |
| --- | --- | --- |
| Full server suite (`npm --prefix server test`, before final `cart.js`/`payments.js`/`auth.js` review edits) | Fresh isolated `hb08_unit_test_6a9cb50b` (dropped after) | **64/64 PASS, 0 FAIL, 0 SKIP** (`209.6s`) |
| Targeted commerce/cart/payments/realtime suite (`commerce.test.js`, `checkout_payments_uploads.test.js`, `realtime.test.js`, `task08_perf_regressions.test.js`) | Fresh isolated `hb08_final_reg_*` (dropped after) | **31/31 PASS, 0 FAIL, 0 SKIP** (`121.7s`) |
| Final review regression suite (`api.test.js`, `admin_task05.test.js`, `panel_workflows.test.js`, `realtime.test.js`, `task08_perf_regressions.test.js` after atomic login race fix) | Fresh isolated `hb08_rev_test_*` (dropped after) | **30/30 PASS, 0 FAIL, 0 SKIP** (`100.9s`) |

New regression tests in `server/test/task08_perf_regressions.test.js` (`9` tests, including bad paths for wrong/empty/malformed/excessive-memory scrypt hashes, legacy bcrypt verify + transparent upgrade, invalid pool/queue config, `503 Retry-After` mapping, read-only empty `GET /api/cart`, non-leaking `loadContextWithMeta` + pre-change token `401`, shared-NAT public SSE cap `>50` and `429` above `250`, `25` concurrent `POST /api/cart/items` with `0` deadlocks, and `7` deterministic barrier-synchronized login/upgrade race scenarios covering reset, password change, user suspension, same-second hash change, non-upgrade login race, legitimate concurrent upgrades preserving prior sessions, and hospital membership suspension).

## Exact Files Added / Modified

- **App fixes:**
  - Added `hospi-bazaar/server/src/services/password.js`
  - Modified `hospi-bazaar/server/src/routes/auth.js`
  - Modified `hospi-bazaar/server/src/routes/adminUsers.js`
  - Modified `hospi-bazaar/server/src/routes/team.js`
  - Modified `hospi-bazaar/server/src/middleware/auth.js`
  - Modified `hospi-bazaar/server/src/routes/events.js`
  - Modified `hospi-bazaar/server/src/config.js`
  - Modified `hospi-bazaar/server/src/app.js`
  - Modified `hospi-bazaar/server/src/routes/cart.js`
  - Modified `hospi-bazaar/server/src/routes/negotiations.js`
  - Modified `hospi-bazaar/server/src/routes/payments.js`
  - Modified `hospi-bazaar/server/src/services/realtime.js`
- **Tests & repeatable load harness:**
  - Added `hospi-bazaar/server/test/task08_perf_regressions.test.js`
  - Added `hospi-bazaar/server/scripts/load/guard.js`
  - Added `hospi-bazaar/server/scripts/load/metrics.js`
  - Added `hospi-bazaar/server/scripts/load/server-wrapper.js`
  - Added `hospi-bazaar/server/scripts/load/seed.js`
  - Added `hospi-bazaar/server/scripts/load/runner.js`
  - Added `hospi-bazaar/server/scripts/load/run-local.ps1`
- **Report:** Added `HB_TASK_08_REPORT.md`

## Local vs Staging Capacity Distinction & Residual Risks

1. **Local single-host capacity != staging/production capacity.** These measurements ran on one 4-thread laptop (`i3-10110U`, `7.84 GiB` RAM) with generator + Node API + MySQL 8.4 sharing the host over loopback, mock Razorpay, and empty SMTP. Real staging/production introduces:
   - Network RTT, TLS termination, reverse proxy buffering (SSE `X-Accel-Buffering: no` must be confirmed on hosting proxy).
   - Real Razorpay HTTP latency, webhook retries, and rate limits (cannot be measured in mock mode).
   - Real SMTP latency (background email queue runs every 15s; invoice PDF generation runs inline for `order_paid`).
   - Managed DB `max_connections` limits (`DB_POOL_LIMIT` default `30` must be tuned per replica count × DB plan limit!).
   - In-memory rate limiters and in-memory SSE pub/sub (`services/realtime.js`): **single-process only**. Horizontal scaling beyond 1 replica requires Redis-backed rate limiting and pub/sub.
2. **Database scale indexing:** Only `34` slow-log entries appeared in `after-v3` (`SELECT o.id, ...` from `GET /api/orders` queueing under 250 active users). At production scale (`10k+` orders / products), review composite indexes on `orders (hospital_id, id)`, `orders (supplier_id, id)`, and `products (status, id)` with staging-scale data.
3. **Burst tail latency:** While error rate is `0%` at `200`/`250`/`300` simultaneous bursts, `p95` was `2,068–3,643 ms` because `DB_POOL_LIMIT=30` queues bursts on this 4-thread laptop. Multi-core servers and tuned `DB_POOL_LIMIT` will lower tail latency, or read caching / CDN can absorb public catalog bursts.
4. **Legacy bcrypt login spikes:** Existing users with `$2a$`/`$2b$` hashes incur one slow legacy `bcryptjs.compare` (~2.3s on this CPU) on their first login before transparent upgrade to `scrypt`.
5. **Harness state note:** `runner.js` did not clear leftover `cart_items` between `burst_250/300_mixed` and `stress_active_250`, causing `6` harmless `404`s on `/orders/:id/confirm` when checkout split across a leftover supplier.
6. **Pre-existing owner items remain open & untouched:** HB-01 (credential rotation / git history cleanup), HB-10 (email-verification policy), and staging/production Razorpay Test Mode & real-device checks. **Task 09 was not started.**
