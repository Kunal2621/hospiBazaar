# HOSPI BAZAAR — Consolidated Bugs & Improvements Report (Static + Runtime)

**Date:** 2026-12-13  
**Scope:** Test & list only (zero product code, config, `.env`, or git changes).  
**Scratch Database Used:** `hospi_bazaar_audit` (XAMPP MariaDB `10.4.32` on `127.0.0.1:3306`; existing `.env` untouched, `DB_NAME=hospi_bazaar_audit` passed via environment variable).  
**Baseline:** Merged [AUDIT_REPORT.md](file:///C:/Users/LENOVO/Downloads/hospiBazaar/AUDIT_REPORT.md) (static audit) + live runtime test suite, load tests, API journey walkthroughs, and `/browser` UI/accessibility audit.

> **Important Corrections from Independent & Runtime Verification**
> 1. **Private files DO have signed-link access control:** `files.js:23-32`, `uploads.js:54-61`, and `storage.js:37-50` enforce HMAC-SHA256 signed URLs with 5-minute expiry (`403` without signature/tampered/expired; `404` via `/uploads/`). The real P0 issue is key separation: the signing key derives from `JWT_SECRET` (`storage.js:37`) rather than a dedicated `FILE_LINK_SECRET`.
> 2. **The ₹5,00,000 online cap IS checked on the full cart total before supplier split and on RFQ accept:** Verified both in `cart.js:151-167` / `rfqs.js:191-201` and at runtime (`₹5,00,000` across 2 suppliers → `201` online orders; `₹5,00,001` across 2 suppliers → `202` single manual request, 0 online orders). Placing multiple separate checkouts each under ₹5,00,000 remains possible and is listed under **Decisions Needed from Owner**, not as a code bug.

---

## 1. Runtime Proof: Migrations & Server Test Suite

### Commands Executed
```powershell
cd C:\Users\LENOVO\Downloads\hospiBazaar\hospi-bazaar
$env:DB_NAME="hospi_bazaar_audit"; node db/migrate.js --fresh

cd C:\Users\LENOVO\Downloads\hospiBazaar\hospi-bazaar\server
$env:NODE_ENV="test"; $env:DB_NAME="hospi_bazaar_audit"; node --test --test-concurrency=1 "test/api.test.js" "test/commerce.test.js"
```

### Results
- **Migrations (`hospi_bazaar_audit` from empty):** **12 / 12 applied** (`001_identity.sql` through `012_private_files.sql`).
- **Test Suite:** **13 tests total — 11 passed, 2 failed** (`duration_ms: 62200`).
- **Failing Tests (verbatim):**
  1. `hospital verification flow (decision 7)` (`server/test/api.test.js:106:1`)  
     Error: `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal: 409 !== 200` at `api.test.js:114:10` (caused by `hospitals.js:27` rejecting `/api/hospitals/me/request-verification` when `email_verified_at` is null).
  2. `supplier registration, checklist, verify / reject / re-apply (§19)` (`server/test/api.test.js:126:1`)  
     Error: `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal: 409 !== 200` at `api.test.js:143:10` (caused by `admin.js:95-97` rejecting `/api/admin/suppliers/:id/start-verification` when owner `email_verified_at` is null).
- **Note on test runner:** `npm test` in `server/package.json:10` uses POSIX `NODE_ENV=test ...` syntax, which fails directly under Windows PowerShell/cmd unless `NODE_ENV` is exported separately.

### Coverage Gaps (Money, Auth, & Boundary Paths Untested in `server/test/`)
1. **Webhook idempotency & double capture:** No test posts `payment.captured` webhook twice or after `/mock-capture` (runtime check passed `200`, `orders.js:106`).
2. **Refund gateway failure:** No test exercises Razorpay `refundPayment` throwing mid-dispute resolution (`adminOps.js:242-250`).
3. **Payout release preconditions:** No test verifies releasing while an open dispute exists (`adminOps.js:208-209`), releasing a `held` payout, or non-support role access.
4. **Online cap exact boundaries & multi-supplier split:** `commerce.test.js` tests ₹5,60,000 single-supplier cart only; no existing tests for `₹5,00,000` allowed vs `₹5,00,001` blocked across 2+ suppliers, or RFQ accept above cap.
5. **Negotiation threshold boundary:** No existing test checks `₹5,000` rejected (`400`) vs `₹5,001` allowed (`201`) (`negotiations.js:59-66`).
6. **Cross-tenant IDOR matrix:** No automated tests for Hospital B accessing Hospital A's cart/warranties/orders/invoices/signed file links, or Supplier B accessing Supplier A's products/unassigned RFQs.
7. **Private file signed-link security:** No tests for `/files/:name` unsigned (`403`), expired (`403`), tampered signature (`403`), or `/uploads/:name` on private files (`404`).
8. **Production config / mock payment guards:** No tests verifying `NODE_ENV=production` refuses startup without `JWT_SECRET` or with mock payments enabled.
9. **Password reset, email verification, & Excel/PDF exports:** Zero automated tests for `passwordReset.js`, `011_email_verification.sql` flows, `/api/orders/:id/invoice`, or `/api/reports/*`.

---

## 2. Load Test Results (Local-Machine Numbers)

> **Environment:** Local-machine numbers only (single Node `v22.14.0` process on `127.0.0.1:4000` + local XAMPP MariaDB `10.4.32`, seeded `hospi_bazaar_audit`, `RUN_JOBS=false`). Not representative of production hardware/network.

### Command & Tool
Custom Node.js `fetch` + `perf_hooks` concurrency harness (`scratch/load_test.js`) against `http://127.0.0.1:4000/api`:
```powershell
node "C:\Users\LENOVO\.gemini\antigravity\brain\23910a5f-0e87-44f1-819f-9843c2ee8739\scratch\load_test.js"
```

### Measured Latency & Error Rates

| Endpoint | Concurrency | Requests | RPS | p50 (ms) | p95 (ms) | Max (ms) | Error Rate | Status Breakdown |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `GET /api/products?q=Bed` | 10 | 100 | 338.4 | 22.08 | 75.31 | 93.80 | 0% | `200: 100` |
| `GET /api/products?q=Bed` | 50 | 150 | 439.4 | 102.55 | 137.40 | 153.80 | 0% | `200: 150` |
| `GET /api/products?q=Bed` | 100 | 200 | 529.8 | 161.47 | 226.07 | 245.71 | 0% | `200: 200` |
| `GET /api/products/:slug` | 10 | 100 | 501.8 | 18.96 | 30.04 | 34.74 | 0% | `200: 100` |
| `GET /api/products/:slug` | 50 | 150 | 530.6 | 89.43 | 107.64 | 112.96 | 0% | `200: 150` |
| `GET /api/products/:slug` | 100 | 200 | 535.8 | 162.67 | 214.56 | 234.20 | 0% | `200: 200` |
| `POST /api/rfqs` | 10 | 100 | 105.4 | 73.76 | 182.74 | 185.26 | 0% | `201: 100` |
| `POST /api/rfqs` | 50 | 150 | 167.2 | 271.80 | 437.64 | 491.18 | 0% | `201: 150` |
| `POST /api/rfqs` | 100 | 200 | 157.1 | 510.77 | 727.37 | 776.66 | 0% | `201: 200` |
| `POST /api/negotiations/1/messages` | 10 | 100 | 126.2 | 68.11 | 178.64 | 191.13 | 0% | `201: 100` |
| `POST /api/negotiations/1/messages` | 50 | 150 | 166.7 | 276.02 | 415.67 | 463.59 | 0% | `201: 150` |
| `POST /api/negotiations/1/messages` | 100 | 200 | 173.1 | 484.85 | 739.50 | 834.88 | 0% | `201: 200` |
| `POST /api/auth/login` | 10 | 30 | 10.9 | 904.79 | 1309.15 | 1314.55 | 0% | `200: 30` |
| `POST /api/auth/login` | 50 | 50 | 10.9 | 4531.29 | 4565.49 | 4566.66 | 0% | `200: 50` |
| `POST /api/auth/login` | 100 | 100 | 54.5 | 1756.72 | 1827.78 | 1832.94 | **81%** | `200: 19`, **`429: 81`** |

*(Note: `POST /api/auth/login` batch sizes were capped at 30/50/100 so `c=50` measured real `bcrypt.compare` latency before the 100/15min IP rate limit tripped during `c=100`.)*

### Observed Bottlenecks (With Evidence)
1. **First bottleneck — Single-process pure-JS `bcryptjs` (`auth.js`) + `/api/auth` IP rate limiter (`app.js:24`):**  
   `POST /api/auth/login` plateaued at **10.9 RPS** from `c=10` through `c=50`, spiking p95 latency from `1309 ms` to **`4565 ms`** because `bcryptjs` runs synchronously/CPU-bound on the single Node event loop. At `c=100`, the shared `/api/auth` IP limiter (`100` req/15 min, `app.js:24`) rejected **81% of requests (`429`)**.
2. **Second bottleneck — DB pool queuing (`connectionLimit: 10`, `db.js:16`) & row-lock contention on writes:**  
   `POST /api/rfqs` and `POST /api/negotiations/1/messages` plateaued at **157–173 RPS** while p50/p95 scaled ~7× from `c=10` (`p95 ~180 ms`) to `c=100` (`p95 ~727–740 ms`) as 50–100 concurrent transactions queued behind 10 MySQL connections and `FOR UPDATE` row locks (`negotiations.js:36,153`).

---

## 3. Journey Walkthroughs & Runtime Security Checks

**Method:** API end-to-end walkthrough scripts against `http://127.0.0.1:4000` (`hospi_bazaar_audit`) + visual/DOM inspection from the `/browser` Chrome DevTools pass across desktop (`1280×800`) and mobile (`390×844`) on `http://localhost:5173`.

| Journey / Check | Observed Result & Breaks / Confusions |
|---|---|
| **1. Hospital direct/negotiated flow** (`register → verify → search → counter-offer → agree → cart → mock pay → delivery/install → warranty → SR`) | **API flow passed end-to-end** (`order=7`, `warranties=1`, `HB-SR-000003`); `5000` blocked (`400`) vs `5001` allowed (`201`). **UI Breaks:** (a) Public Product Detail renders `specifications` JSON string character-by-character (`0: {`, `1: "`, ...); (b) `request-verification` blocked (`409`) if email unverified, yet `verifiedHospital` order guard (`guards.js:26-31`) does not itself check `email_verified_at`; (c) Cart/PDP quantity `<input type="number">` reports `valuemax=0` in Chrome a11y tree; (d) Marketplace search input stays `"ICU"` after clicking "Browse products". |
| **2. Hospital RFQ flow** (`create → quotes → compare → accept → order`) | **API flow passed** (`HB-RFQ-000004` → `HB-ORD-000008`). **UI/Compliance Breaks:** (a) `client/src/pages/hospital/Rfqs.jsx:157` renders `"Lowest"` badge and `.is-best` styling (§7 violation); (b) List renders `"1 suppliers"` / `"1 items"` and `"quotes due "` with blank text when `quotes_due_by` is null. |
| **3. Hospital >₹5L flow** (`blocked message → manual order → offline payments → lifecycle`) | **API flow passed:** exact `₹5,00,000` (2 suppliers) → `201` (2 orders); `₹5,00,001` (2 suppliers) → `202` manual request (`over_cap: true`); admin converts → staged offline payment (`paid: true`). **Confusion:** Manual orders skip supplier confirmation without explicit supplier acknowledgement screen; `> cap` vs `>= cap` ambiguity vs §17. |
| **4. Supplier flow** (`register → docs → verify → product → approve → RFQ quote → confirm → dispatch → payout`) | **API flow passed:** registration upload (`201`), admin `start-verification` guarded before email verify (`409`) and passed after (`200`), checklist verify (`200`), payout release (`200`), invoice PDF (`200`, `3329` bytes). **Confusion/Break:** (a) Suppliers have no dedicated Payouts view (only dashboard pending sum); (b) Editing an already-approved product shows `"Saved as a draft..."` footer hint (`Products.jsx:151`); (c) Supplier can embed phone/email in `product.specifications` (`POST /api/supplier/products` returned `201` bypassing `contactGuard.js`). |
| **5. Admin flow** (`verification, product approval, manual orders, payouts, disputes, settings`) | **API flow passed:** Excel export (`200`, `10809` bytes), dispute close (`200`), settings cache clear (`online_order_cap` updated to `750000` immediately reflected on `/api/cart`). **Breaks:** (a) `/api/admin/stats` returns `hospitals_pending: 0` when 1 hospital is `under_review` (`adminOps.js:283`); (b) `GET /api/admin/audit-logs` returns `404` (no UI/API to view `audit_logs`); (c) Admin Settings inputs all have identical label `"Value"` (`Admin.jsx:281`) and expose internal spec notes (`"Decision 7"`, `"§18"`). |
| **Runtime Security & Config Checks** | - Private file without signature (`/files/<name>`): **`403`**<br>- Private file via public path (`/uploads/<name>`): **`404`**<br>- Private file expired link / tampered signature: **`403`**<br>- Owner `/api/uploads/link/:name` → signed download: **`200`**<br>- Other hospital `/api/uploads/link/:name`: **`403`**<br>- Other hospital `GET /api/orders/1` (IDOR): **`404`**<br>- `NODE_ENV=production` + `PAYMENT_MODE=mock`: **Server config still resolved `{ env: 'production', paymentMode: 'mock' }`** (does NOT refuse startup!). |

---

## 4. Consolidated Bugs List (P0 → P3)

### P0 — Launch Blockers (Must Fix Before Any Real User)

| ID | Title | Evidence | User Impact | Suggested Fix Direction | Est. Effort |
|---|---|---|---|---|---|
| **P0-1** | **Committed `.env` with secrets; missing `.gitignore` rules** | `hospi-bazaar/.env` tracked in git (`930cf92`); `hospi-bazaar/.gitignore` ignores only `node_modules/`, `client/dist/`, `*.log`. Keys exposed: `JWT_SECRET`, `SMTP_USER`, `SMTP_PASS`, `DB_PASSWORD`. | Anyone with repo access can forge JWTs, hijack admin/hospital/supplier sessions, and abuse the SMTP account. | Owner rotates `JWT_SECRET`/`SMTP_PASS`/`DB_PASSWORD` & purges history/makes repo private; add `.env` & `.env.*` (except `.env.example`) to `.gitignore` and `git rm --cached`. | 2h (incl. owner rotation) |
| **P0-2** | **Mock payment mode permitted when `NODE_ENV=production`** | `server/src/config.js:35` + runtime check `NODE_ENV=production PAYMENT_MODE=mock` returned `{ env: 'production', paymentMode: 'mock' }`; `payments.js:41-51` exposes `/api/payments/mock-capture`. | Production orders could be "paid" with fake money if `PAYMENT_MODE=mock` is set or Razorpay keys are omitted. | Throw on startup if `env === 'production'` and payment mode is `mock` or Razorpay keys missing; return `403`/`404` on `/mock-capture` in prod. | 1h |
| **P0-3** | **RFQ comparison displays `"Lowest"` badge & highlights "best" offer (§7 violation)** | `client/src/pages/hospital/Rfqs.jsx:157` renders `className="is-best"` and `<span className="rfq__who">Lowest</span>`; observed in `/browser` on `HB-RFQ-000001`. | Violates working document §7 ("platform must NOT automatically label a supplier best"); biases buyers toward cheapest quote regardless of warranty/delivery. | Remove `"Lowest"` badge and `.is-best` class from `Rfqs.jsx:157`; keep neutral comparison table. | 1h |
| **P0-4** | **Known high-severity dependency vulnerabilities** | `npm audit`: Server `9` (`3 high`: `unzipper <=0.12.4`, `zod <4.6.6`, plus `6 moderate` via `exceljs`/`glob`/`uuid`); Client `4` (`2 high`: `react-router`/`react-router-dom`, `2 moderate`: `esbuild`/`vite`). | Exposes server to Zip Slip / ReDoS / memory exhaustion (`zod`) and client to open-redirect / ReDoS advisories in `react-router`. | Upgrade `zod`, `react-router-dom`, and `exceljs` chain (or replace/pin safe versions without breaking regressions) and verify tests/build. | 4h |
| **P0-5** | **File-link signing key derived from `JWT_SECRET`** | `server/src/services/storage.js:37`: `crypto.createHash('sha256').update(\`file-links:${config.jwt.secret}\`)`. | Rotating `JWT_SECRET` invalidates link derivation and couples private file signatures to auth token secret (blast-radius overlap). | Introduce dedicated `FILE_LINK_SECRET` env var (required in production; dev fallback with startup warning). | 1.5h |
| **P0-6** | **Product Detail `Specifications` renders raw JSON string char-by-char** | Runtime `GET /api/products/icu-5-function-motorized-bed-1` returns `typeof specifications === 'string'`; `ProductPage.jsx:105` calls `Object.entries(p.specifications)`, rendering 113+ rows (`0: {`, `1: "`, ...). | Every product page on the public marketplace displays broken unreadable specifications to hospital buyers. | Parse `specifications` with `JSON.parse` safely on API response (`products.js:269`) or in `ProductPage.jsx` before `Object.entries`. | 0.5h |

### P1 — Must Fix Before Pilot Scale

| ID | Title | Evidence | User Impact | Suggested Fix Direction | Est. Effort |
|---|---|---|---|---|---|
| **P1-1** | **Admin Overview shows `0 Hospitals to verify` when hospitals are `under_review`** | `server/src/routes/adminOps.js:283` queries `verification_status IN ('pending','under_verification')`, while `001_identity.sql:56` enum is `('unverified','under_review','verified','rejected')`; runtime confirmed `stats.hospitals_pending=0` vs `1` `under_review`. | Admin verifiers miss hospitals waiting for review on the Overview dashboard. | Change `adminOps.js:283` query to `WHERE verification_status = 'under_review'`. | 0.5h |
| **P1-2** | **Two API tests fail due to email-verification guard mismatch** | `api.test.js:114` & `api.test.js:143` fail `409 !== 200` against `hospitals.js:27` & `admin.js:95`. | CI / test suite cannot reach 100% green pass; masks regressions in verification routes. | Update `api.test.js` to test both unverified-email `409` rejection and verified-email `200` flow. | 1.5h |
| **P1-3** | **EMI option not offered at checkout (§17)** | `005_orders_payments.sql:123` has `is_emi` column, `payments.js:109` persists it, but `Orders.jsx:86-93` has no EMI option/UI. | Hospitals cannot opt for EMI at checkout as promised in §17. | Enable/configure Razorpay EMI method options in checkout payload and display EMI guidance on payment modal. | 8h |
| **P1-4** | **Rate limits missing on payment, checkout, and negotiation endpoints** | `app.js:19-25` only rate-limits `/api/auth*` and `/api/uploads/registration`; `/api/orders/:id/pay`, `/api/cart/checkout`, `/api/negotiations` are unlimited. | Vulnerable to automated checkout/RFQ/negotiation spam and payment-order creation floods. | Add per-user/IP rate limiters on checkout, pay, RFQ creation, and negotiation endpoints. | 2h |
| **P1-5** | **Refund API failure not handled atomically with dispute resolution** | `adminOps.js:242-250` calls `payments.refundPayment` inside DB transaction without compensation/retry state if gateway call fails or partially succeeds. | Partial multi-payment refunds or gateway timeouts can leave dispute open or payment state out of sync. | Record refund intent (`requested`), call Razorpay outside/before state commit or track per-payment refund failure cleanly. | 4h |
| **P1-6** | **Double capture overwrites `razorpay_payment_id` if status wasn't `captured`** | `orders.js:106-110` checks `pay.status === 'captured'` only; does not guard `pay.razorpay_payment_id` already set on another state. | Edge-case concurrent payment states could overwrite gateway payment ID audit trail. | Guard `pay.razorpay_payment_id` immutability and log duplicate capture attempts safely. | 2h |
| **P1-7** | **Agreed-price expiry race between GET `/cart` and POST `/cart/checkout`** | `cart.js:43-48` reverts expired locks on read (`GET /cart`), while `cart.js:141-151` (`POST /checkout`) runs `loadLines` inside transaction—ensure `price_locked_until` is checked before `totals()` without silent price jump on submit. | Buyer could unexpectedly be charged listed price instead of agreed price if lock expired mid-checkout. | Reject checkout with `409` if an agreed item's `price_locked_until` expired since cart load instead of silently repricing mid-submit. | 3h |
| **P1-8** | **Email verification not enforced on `verifiedHospital` order guard** | `guards.js:26-31` checks `verification_status = 'verified'` only, not `email_verified_at` (though `request-verification` checks it). | Manually verified or pre-existing hospitals with unverified user emails can still place orders. | Check `req.user.emailVerified` in `verifiedHospital` (or per-action buyer guard) and return clear error. | 2h |
| **P1-9** | **No magic-byte / content verification on file uploads (`multer` MIME only)** | `uploads.js:30` trusts `f.mimetype` header from client multipart upload without inspecting file magic bytes. | Spoofed `Content-Type: image/png` or `application/pdf` can upload arbitrary payloads to disk. | Inspect buffer magic bytes (PDF/JPEG/PNG/WebP signatures) in `uploads.js` before saving. | 2h |
| **P1-10** | **No graceful shutdown (`SIGTERM`/`SIGINT`) or backup/restore runbook** | `server/src/index.js:9-11` has no signal handlers to close HTTP server, stop `jobs.js` intervals, or drain `pool.end()`. | Rolling deploys drop in-flight transactions and leave background jobs half-executed. | Add `SIGTERM`/`SIGINT` handler closing server, clearing `jobs.js` timers, and calling `pool.end()`. | 2h |
| **P1-11** | **`bcryptjs` single-thread CPU bottleneck + shared `/api/auth` IP rate limit** | Load test: `POST /api/auth/login` stuck at `10.9 RPS`, `p95 = 4565 ms` at `c=50`; `81% 429` errors at `c=100` (`app.js:24` counts `/api/auth/me` + `/login` together under 100/15min per IP). | Hospitals/institutions behind a shared NAT IP get locked out with `429` during normal concurrent staff usage; logins lag >4.5s at 50 concurrent users. | Scope rate limiter specifically to `/api/auth/login` & `/register` (not `/me`), key by email+IP, and switch to native `bcrypt`/`argon2` or worker pool. | 4h |
| **P1-12** | **DB connection pool too small (`10`) for concurrent transactional writes** | `server/src/db.js:16` (`connectionLimit: 10`); load test showed `POST /api/rfqs` & `negotiations` p95 jumping ~4× (`180 ms` → `740 ms`) from `c=10` to `c=100`. | Under bursts of 50–100 concurrent buyers, write endpoints queue behind 10 MySQL connections. | Increase `connectionLimit` via env (`DB_POOL_LIMIT`, default 30–50) and add query/connection timeout handling. | 1h |

### P2 — Should Fix

| ID | Title | Evidence | User Impact | Suggested Fix Direction | Est. Effort |
|---|---|---|---|---|---|
| **P2-1** | **No admin API or UI to view `audit_logs`** | Runtime `GET /api/admin/audit-logs` → `404`; `006_postsale_platform.sql:82-96` writes logs only. | Ops/admins cannot investigate who verified, approved, or changed settings without direct DB access. | Add paginated `GET /api/admin/audit-logs` (`super_admin`) and an Audit Logs screen in Admin. | 4h |
| **P2-2** | **Contact guard bypassed in product `specifications` / `description`** | Runtime `POST /api/supplier/products` with `{ SupportPhone: "9876543210", Email: "bypass@example.com" }` returned `201`; `contactGuard.js` not called in `products.js`. | Suppliers can leak phone numbers/emails in product listings to take deals off-platform. | Run `assertNoContact` across `short_description`, `description`, and `specifications` values on create/update. | 2h |
| **P2-3** | **Reports chart and tables clip horizontally on `390×844` mobile** | `/browser` audit on `/admin/reports` (`390×844`): SVG bar chart clips past `"Jul"` (hiding `"Dec 26"`) and `"Orders by status"` rightmost `"Value"` column truncates. | Mobile users on all 3 panels see cut-off financial figures in Reports. | Wrap chart in scrollable container or responsive width (`viewBox`/compact labels) and enforce `.table-wrap` scroll. | 3h |
| **P2-4** | **Public mobile header hides Marketplace & Supplier links with no menu** | `layouts.jsx:42-43` uses `site-nav__link--hide-sm`; `/browser` at `390×844` showed no link to `/marketplace` on Landing header or footer. | Mobile visitors cannot discover or navigate to the Marketplace from Landing. | Add mobile menu toggle or keep "Browse products" visible on mobile header & footer. | 2h |
| **P2-5** | **Authenticated shell lacks `<main>` landmark & interactive `<li>` accessibility** | Lighthouse `/admin/reports` flagged `landmark-one-main` (`layouts.jsx:226-241` uses `<div className="shell__main">`); `admin/Suppliers` & `Hospitals` use clickable `<li tabIndex={0}>`. | Screen-reader and keyboard navigation suffers on authenticated screens and admin queues. | Replace `.shell__main`/content wrapper with `<main>` and convert clickable `<li>` queue rows to `<button>`. | 2h |
| **P2-6** | **Cap check uses `>` vs `>=` ambiguity vs §17 wording** | `cart.js:153` & `rfqs.js:191` block `total > cap` (`₹5,00,000` allowed, `₹5,00,001` blocked); §17 says "exceeds ₹5 lakh" vs `B2.2`. | Clarify & align with owner decision (`>` matches "exceeds", `>=` if ₹5,00,000 itself must be manual). | Confirm boundary with owner (`>` vs `>=`) and update `cart.js`/`rfqs.js` + copy if needed. | 1h |
| **P2-7** | **Per-line GST rounding (`round2`) vs invoice total + no DB-down circuit breaker** | `money.js:6-14` rounds GST per line before summing; `db.js:13-20` waits indefinitely when DB down. | Possible ₹1 rounding variance across multi-line orders; requests hang if MariaDB stalls. | Add explicit `connectTimeout` / health DB ping and document line-level GST rounding rule. | 4h |
| **P2-8** | **JWT 8h fixed expiry without refresh & per-email reset throttling** | `config.js:24` (`8h` expiry, no refresh); `app.js:20` limits `/forgot-password` by IP (5/15m) not per target email. | Long sessions log users out mid-workday; targeted email reset bombing possible across IPs. | Add per-email cooldown on password reset and optional sliding refresh/session warning. | 6h |
| **P2-9** | **Windows test script compatibility & migration idempotency/rollback** | `server/package.json:10` uses POSIX `NODE_ENV=test`; `db/migrations/*.sql` have no rollback scripts. | Tests fail out-of-the-box on Windows `npm test`; failed production DDL requires manual repair. | Use `cross-env` in `server/package.json` and document backup-before-migrate / rollback playbook. | 4h |

### P3 — Polish & Minor UX Issues

| ID | Title | Evidence | User Impact | Suggested Fix Direction | Est. Effort |
|---|---|---|---|---|---|
| **P3-1** | **Marketplace Search input desyncs after clearing filters** | `/browser` audit: searching `"ICU"` then clicking "Browse products" resets URL to `/marketplace` (loads 7 items) while search box still holds `"ICU"`. | Confusing UI state when resetting search via header navigation. | Sync search input state `q` with `params.get('q') || ''` via `useEffect` in `Marketplace.jsx:14`. | 0.5h |
| **P3-2** | **Admin Settings inputs share identical `"Value"` accessible label & expose spec notes** | `Admin.jsx:280-281` sets `label="Value"` on every setting; `007_seed_reference.sql` descriptions mention `"Decision 7"`, `"(§18)"`. | Screen readers cannot distinguish which setting an input edits; internal spec jargon shown to admins. | Pass setting-specific `aria-label` (or `label(s.setting_key)`) and clean admin-facing descriptions. | 1h |
| **P3-3** | **Minor copy, casing, pluralization, & footer polish** | `/browser` audit: `"Brand oem"` / `"Iso 13485"` / `"Default gst rate"` casing; `"1 suppliers"` / `"1 items"`; blank `"quotes due "` when null (`Rfqs.jsx:139`); `".."` in dispute banner; `"Saved as a draft..."` hint when editing approved product (`Products.jsx:151`). | Minor visual rough edges across Marketplace, RFQs, and Supplier Product edit. | Fix acronym map in `lib.js`, singular/plural helper, conditional `"quotes due"`, and status-aware save hint. | 2h |
| **P3-4** | **Landing SEO metadata & `robots.txt`** | Lighthouse on `/`: SEO `60` (missing `<meta name="description">`, invalid `robots.txt` handled by Vite fallback). | Search engines lack meta description on public landing page. | Add `<meta name="description">` in `client/index.html` and valid `client/public/robots.txt`. | 0.5h |
| **P3-5** | **Demo seed script `seed-all.js` notification had `entity_id = NULL` on order 6** | `/browser` audit: `"HB-ORD-000006 awaiting payment"` linked to `/hospital/orders/null` (`seed-all.js:455`). | Clicking that seeded demo notification opens `/hospital/orders/null` (`404`). | Capture `o6` return object in `seed-all.js` and pass `o6.orderId` to `notifications` insert. | 0.25h |
| **P3-6** | **README discrepancies & SMS/WhatsApp / S3 stubs** | `README.md:6,30` mentions "9 migrations" (actual: 12) & "13 API tests"; SMS/WhatsApp channels (`006_postsale_platform.sql:67`) and S3 `storage.js` are unimplemented. | Misleads new developers on migration/test counts; SMS/WhatsApp unavailable until integrated. | Update `README.md` counts; plan SMS/WhatsApp & S3 adapters post-pilot. | 1h (README) / 24h (integrations) |

---

## 5. Consolidated Improvements List

### (a) Three-Panel UI Differentiation

Currently all three authenticated panels share `AppShell` (`layouts.jsx:179-244`) with identical visual hierarchy, flat sidebars, and mixed-purpose Overviews.

| Panel | Role Mindset | Proposed IA & Screen Changes | Shared Components to Keep | Est. Effort |
|---|---|---|---|---|
| **My Hospital** | **Procurement & Compliance** | Group sidebar into *Procure* (RFQs, Cart, Negotiations, Orders), *Assets & Service* (Warranty, Service Requests), *Governance* (Verification status, Team, Spend Reports). Remove "Marketplace" from workspace sidebar (keep prominent header CTA). Show verification gate & spend/order-action KPIs up front; add RFQ comparison export & delivery/installation tracker. | `AppShell`, `PageHead`, `Timeline`, `StateBadge`, `Stat`, `Dialogs`, `NotificationBell`, `Facts`, `Empty` | **40h** |
| **My Business (Supplier)** | **Sales, Fulfilment & Cashflow** | Group sidebar into *Orders & Dispatch* (Confirmations, To Dispatch, All Orders), *Sales* (RFQs to Quote, My Quotations, Negotiations), *Catalogue* (Products), *Finance & Post-Sale* (add **Supplier Payouts** view with held/eligible/released ledger + UTR, Warranty, Service). Reorder Overview to put Orders to Confirm & Dispatch first; add Delivery Challan print & quick stock/price table actions. | Same shared UI kit + `FileField`, `FileLink`, `QuickUpdate` | **48h** |
| **Admin Panel** | **Queues, Risk & Control** | Group sidebar into *Verification Queues* (Suppliers, Hospitals, Product Approval), *Operations* (Manual Orders, Orders, Payouts, Disputes), *Control* (Users, Settings, add **Audit Logs**). Fix `hospitals_pending` stat (`adminOps.js:283`), add inline PDF/image document preview pane in Supplier/Hospital verification, and show queue ageing / SLA indicators. | Same shared UI kit + `ReasonDialog`, `Dialog` | **40h** |

*(Total UI differentiation effort: **~128h** across the three panels; Public Marketplace already distinct.)*

### (b) Performance & Scale Improvements
1. **Native password hashing / worker offload + targeted auth rate limiting:** Replace pure-JS `bcryptjs` (`10.9 RPS` ceiling) or move hash verification off the main thread; separate `/api/auth/login` limiter from `/api/auth/me` so active users don't burn login quota behind shared hospital IPs.
2. **Configurable larger MySQL pool + statement timeouts:** Raise `connectionLimit` (`db.js:16`) from `10` to `30–50` via `DB_POOL_LIMIT` env var.
3. **Leader-only background jobs (`jobs.js:84-90`):** Running `node index.js` across 2+ instances will double-execute `autoConfirmDeliveries` and `sendPendingEmails` unless `RUN_JOBS=true` is restricted to one dedicated worker instance or backed by DB advisory locks.
4. **External object storage (`storage.js`) & CDN:** Swap local `server/uploads` for S3/R2 before horizontal scaling so uploaded files aren't trapped on one container/VM.
5. **Eager-load RFQ comparison items (`rfqs.js:152-155`):** Replace per-quotation query loop with a single batched `WHERE quotation_id IN (...)` query.
6. **Cache headers & compression:** Add `compression` middleware and `Cache-Control` headers on public product images/read endpoints; consider FULLTEXT/dedicated search index beyond 50k–100k SKUs.

### (c) Missing / Half-Wired Features vs Working Document (v2.1)
1. **EMI at checkout (§17):** `payments.is_emi` column exists in DB and `orders.js:109`, but no Razorpay checkout EMI configuration or buyer UI exists.
2. **Audit log viewer (§9):** `audit_logs` writes across flows, but no `GET /api/admin/audit-logs` API or Admin screen exists.
3. **SMS / WhatsApp notification channels (§16):** `notifications.channel` enum includes `'sms','whatsapp'`, but `notify.js` only inserts `'in_app'` and `'email'`.
4. **Placeholder sections §21 (Logistics) & §22 (GST):** Logistics has only `logistics_type` + manual carrier/tracking fields (no courier API/rate calculator); GST computes CGST+SGST/IGST splits on orders, with no e-invoicing (IRN/QR) or GSTR export.
5. **Contact guard coverage:** Enforced on RFQ notes and negotiation messages, missing on product `specifications` / `description`.

### (d) Extra Features Built Beyond Document — Keep / Risk Assessment

| Feature | Assessment | Risk / Action |
|---|---|---|
| **Payout holding & manual UTR release (`supplier_payouts`)** | **Keep (High Value)** — Protects hospital until delivery/installation confirmed. | Low risk; add Supplier-side Payouts visibility and update spec §8/§15. |
| **Order disputes (`order_disputes`)** | **Keep (High Value)** — Blocks auto-confirm & holds payout on disputes. | Medium risk on refund gateway failure (fix P1-5); document in §8. |
| **72h price-lock expiry & 7d negotiation auto-close** | **Keep** — Prevents stale negotiated quotes. | Low risk; fix P1-7 checkout expiry edge case; document in §18. |
| **7d auto-confirm delivery (`jobs.js`)** | **Keep** — Prevents indefinite payout holds. | Low risk when single-worker job lock is in place; document in §8. |
| **Contact hiding (`contactGuard.js`)** | **Keep** — Prevents platform disintermediation. | Extend to product `specifications`/`description` (P2-2). |
| **Hospital team invites (`team.js`) & Admin User management** | **Keep** — Essential for multi-role hospital onboarding. | Low risk; document in §4. |
| **Excel/PDF exports (`reports.js`, `invoice.js`)** | **Keep** — Directly useful for finance & procurement teams. | Fix `exceljs` transitive audit advisories (P0-4) and mobile chart clipping (P2-3). |
| **Email verification (`011_email_verification.sql`) & Password reset (`010_password_reset.sql`)** | **Keep** — Critical hygiene for B2B accounts. | Enforce on `verifiedHospital` guard (P1-8) and update `api.test.js` (P1-2). |
| **Private signed file links (`012_private_files.sql`)** | **Keep** — Properly protects sensitive KYC/invoice PDFs. | Separate `FILE_LINK_SECRET` from `JWT_SECRET` (P0-5). |

### (e) Operations Readiness

| Area | Current State | Required Before Production |
|---|---|---|
| **Secrets & Repo Hygiene** | `.env` committed in git history; `.gitignore` missing `.env` | Rotate `JWT_SECRET`, `SMTP_PASS`, `DB_PASSWORD`; purge history or make repo private; gitignore `.env`. |
| **Razorpay Live Checklist** | Currently `mock` mode (`RAZORPAY_*` empty) | Set `RAZORPAY_KEY_ID`, `KEY_SECRET`, `WEBHOOK_SECRET`; disallow `mock` in prod (P0-2); point webhook to `/api/payments/webhook` (`payment.captured`, `payment.failed`); allow `checkout.razorpay.com` in Helmet CSP (`app.js:13`). |
| **Email Deliverability** | `nodemailer` configured with Gmail SMTP in `.env`; job polls every 15s (`jobs.js:89`) | Move off personal Gmail (~500/day cap) to SES/Postmark/Resend with SPF/DKIM/DMARC; run `jobs.js` on a single dedicated process. |
| **Backups & DB Ops** | Forward-only migrations (`001`–`012`); no backup/restore scripts | Schedule automated daily `mysqldump` / point-in-time snapshots + test restore procedure before pilot. |
| **Logging & Monitoring** | `console.error` only; `/api/health` does not check DB connectivity | Add structured JSON request/error logging, DB ping in `/api/health`, and process alerting + graceful shutdown (P1-10). |

---

## 6. Decisions Needed from Owner

1. **Secret Rotation & Repository Visibility (Blocking P0):** Confirm `Kunal2621/hospiBazaar` is private (or `.env` purged from git history) and `JWT_SECRET`, `SMTP_PASS`, and `DB_PASSWORD` have been rotated/revoked.
2. **Multi-Checkout ₹5,00,000 Cap Policy:** Full cart total is checked before supplier split, and RFQ accept checks quotation total. However, a hospital can still place two separate `₹4,00,000` orders back-to-back online. Should the cap stay **per checkout**, or become a **daily / rolling window cap per hospital**? Also confirm whether `₹5,00,000` exact should be allowed (`> cap`, current) or blocked (`>= cap`).
3. **Three-Panel UI Scope:** Approve whether to ship **pilot with current shared UI + P0/P2 bug fixes only**, or schedule the **~128h three-panel UI differentiation** (especially Supplier Payouts view & Admin Audit Log viewer) before/after pilot.
4. **EMI & Razorpay Timeline (§17):** Confirm whether EMI selection at checkout (`P1-3`, ~8h) is required for Day-1 pilot or Phase 2.
5. **Document Updates:** Approve updating Working Document v2.1 (§7, §8, §9, §15, §17, §18, §19, §20) to align with extra implemented features (payouts, disputes, auto-confirm, private files).

---

## 7. Suggested Fix Order (Upon Owner Approval)

| Phase | Scope | Included Items | Est. Total Effort |
|---|---|---|---|
| **Phase 1 — Security & Launch Blockers** | Stop secrets exposure, lock prod payments, fix broken PDP specs & §7 neutrality, key separation, dependency upgrades, add regression tests for all P0s + coverage gaps. | `P0-1`, `P0-2`, `P0-3`, `P0-4`, `P0-5`, `P0-6`, `P1-1`, `P1-2` + regression tests | **~12–16h** |
| **Phase 2 — Pre-Pilot Reliability & Money Safety** | Auth rate-limit split + native hashing, DB pool config, refund atomicity, double-capture & price-lock race guards, upload magic bytes, graceful shutdown, mobile Reports/nav fixes, a11y fixes. | `P1-4` through `P1-12`, `P2-2`, `P2-3`, `P2-4`, `P2-5`, `P3-1`–`P3-5` | **~24–30h** |
| **Phase 3 — Pilot Completeness & Ops** | EMI at checkout (if required), Admin Audit Log API/UI, S3 storage adapter, automated backups, structured logging, Razorpay live verification. | `P1-3`, `P2-1`, `P2-7`–`P2-9`, Ops readiness | **~28–36h** |
| **Phase 4 — Panel UI Differentiation** | Distinct Hospital (procurement), Business (sales/fulfilment/payouts), and Admin (queues/control) workspaces. | Improvement section 5(a) | **~128h** |
