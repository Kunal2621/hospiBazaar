# HospiBazaar Task 04 — Cross-panel real-time updates

Implemented cross-panel updates within **2 seconds** on active screens using **Server-Sent Events (SSE)** over the existing Express API and TanStack Query (`@tanstack/react-query`) cache from Task 03. **Zero new dependencies** and **zero database schema migrations** were added. Task 05 was not started.

## Architecture & mechanism

- **Chosen mechanism:** Single fetch-based SSE invalidation stream per active browser tab (`GET /api/events` for authenticated users, `GET /api/events/public` for signed-out catalog pages).
  - Avoids polling every screen/endpoint every 2 seconds. Over an idle 5-second window with active admin, supplier and public marketplace tabs open, **0 data polling requests** were emitted.
  - Works seamlessly with Railway's single-container HTTPS reverse proxy (`X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, 20s `: ping` heartbeat, `sleepApplication: true` with zero background timers when idle, and `realtime.closeAll()` on graceful `SIGTERM`/`SIGINT` shutdown before `server.close()`).
  - **No sensitive data broadcast:** SSE frames carry only `{ prefixes: ["/orders", ...] }` invalidation hints (or `ready`, `resync`, `auth_changed`). Amounts, names, emails, bank references, tokens, messages, documents, and entity IDs are never broadcast; clients refetch their own authorized REST endpoints.
  - **Zero write replay:** the stream is strictly read-only (`GET`). Reconnects and invalidations only refetch active non-errored `GET` queries.
  - **Task 01 & Task 03 compatibility:**
    - `invalidateActivePrefixes` and `resyncQueries` in `client/src/query.js` refetch only active (mounted) non-errored queries, mark inactive matching queries stale (`refetchType: 'none'`) without bursting background traffic, and **never** auto-retry failed reads paused by Task 01 (`status === 'error' && error.kind !== 'cancelled'`).
    - Exact prefix/child matching prevents sibling leakage (e.g., `/orders` matches `/orders` and `/orders/5`, not `/orders-other`).
    - `keepPrevious`, `usePageClamp`, `<Pagination />`, URL-synced Marketplace filters/page, and React form drafts (`ProductForm`, `QuoteForm`, `PlatformSettings`, modals/dialogs) are preserved across incoming events.
    - Burst coalescing (50 ms window) merges rapid multi-event updates into a single invalidation pass per active query.
    - `useAutoRefresh` relaxes to a 60s safety net when SSE is connected (20s when disconnected). `NotificationBell` uses `120s` when connected (`20s` when disconnected), still paused on error.

## Authorization, tenant isolation & reconnect resilience

- **No JWT in URLs:** `client/src/realtime.js` uses `fetch()` streaming with the existing `Authorization: Bearer <token>` header and `middleware/auth.js` (`authenticate`). `GET /api/events` rejects missing/invalid tokens with HTTP `401`.
- **Fail-closed audience scoping (`server/src/services/realtime.js`):**
  - `public`: only `/products`, `/categories`, `/brands` are allowed on `GET /api/events/public` (even if a caller passed private prefixes).
  - `hospitals`: strictly delivered to active `hospital_user` sessions whose `hospitalId` matches.
  - `suppliers`: strictly delivered to active `supplier_user` sessions whose `supplierId` matches.
  - `users`: strictly delivered to that exact `userId` (e.g., cart changes, notification mark-read).
  - `admins` / `adminRoles`: strictly delivered to active `admin` sessions matching role (`super_admin` matches all admin roles).
- **Auth changes while connected:**
  - `adminUsers` suspend, `team` deactivate, `auth` password reset/change emit `event: auth_changed` (`reason: 'revoked'`) and immediately close open streams; subsequent reconnects receive `401`. Client transitions cleanly to `SessionExpired` and clears private cache.
  - `adminUsers` role change, `team` role change, `auth` email verify/profile update emit `event: auth_changed` (`reason: 'updated'`), triggering `GET /api/auth/me` refresh (and clearing private cache if role/org changed).
  - The 20s heartbeat also re-verifies `loadContext()` and `password_changed_at` for open authenticated streams so out-of-band DB revocations are caught promptly.
  - `req.tokenIat` and `req.tokenExp` are captured in `middleware/auth.js` for expiry and password-rotation enforcement.
- **Connection caps:** per-user limit `10` concurrent authenticated streams (`429` beyond limit); public stream limits `50` per IP and `500` total.
- **Reconnect & missed update recovery:**
  - Each event carries `id: <boot-epoch>:<seq>`. Server retains a 500-event ring buffer.
  - Reconnect sends `Last-Event-ID`. Same-epoch gaps within the buffer replay merged missed prefixes immediately; unknown/old epochs (e.g., server restart) or gaps older than the buffer emit `event: resync`, prompting one safe refetch of active non-errored queries.
  - If the initial stream attempt fails before receiving a cursor (`hadFailedAttempt && !cursor`), the client triggers `resyncQueries` upon recovering so updates missed while offline are synchronized immediately.
  - Exponential backoff with +25% jitter (`1s → 2s → 4s → 8s → 15s max`) plus immediate reconnect on `online` and `visibilitychange` (visible).
  - HTTP `401` on `/api/events` stops reconnecting and invokes `onUnauthorized`; HTTP `403` stops reconnecting.

## Files changed

### New files
- `hospi-bazaar/server/src/services/realtime.js` — SSE hub, tenant/role filtering, ring buffer replay, auth revocation, connection caps, convenience post-commit publishers.
- `hospi-bazaar/server/src/routes/events.js` — `GET /api/events` (authenticated) and `GET /api/events/public` (catalog-only).
- `hospi-bazaar/client/src/realtime.js` — zero-dep SSE parser, backoff, fetch stream client, burst coalescer, `Last-Event-ID` & `hadFailedAttempt` resync recovery.
- `hospi-bazaar/client/tests/realtime/realtime.test.mjs` — client unit tests.
- `hospi-bazaar/client/tests/realtime/browser.mjs` — 6-context (+ public) real Chrome E2E timing, reconnect, auth-change, draft-preservation, efficiency & tenant-isolation suite.
- `hospi-bazaar/server/test/realtime.test.js` — server SSE integration tests (auth, tenant isolation, replay/resync, zero sensitive leakage, auth revocation, 429 cap).

### Modified files
- Server wiring & post-commit publishing:
  - `hospi-bazaar/server/src/app.js` (mount `/api/events`)
  - `hospi-bazaar/server/src/index.js` (`realtime.closeAll()` before `server.close()`)
  - `hospi-bazaar/server/src/middleware/auth.js` (attach `req.tokenIat` and `req.tokenExp`)
  - `hospi-bazaar/server/src/routes/products.js`
  - `hospi-bazaar/server/src/routes/admin.js`
  - `hospi-bazaar/server/src/routes/adminOps.js`
  - `hospi-bazaar/server/src/routes/adminUsers.js`
  - `hospi-bazaar/server/src/routes/auth.js`
  - `hospi-bazaar/server/src/routes/cart.js`
  - `hospi-bazaar/server/src/routes/orders.js`
  - `hospi-bazaar/server/src/routes/payments.js`
  - `hospi-bazaar/server/src/routes/rfqs.js`
  - `hospi-bazaar/server/src/routes/negotiations.js`
  - `hospi-bazaar/server/src/routes/postsale.js`
  - `hospi-bazaar/server/src/routes/hospitals.js`
  - `hospi-bazaar/server/src/routes/suppliers.js`
  - `hospi-bazaar/server/src/routes/team.js`
  - `hospi-bazaar/server/src/jobs.js`
- Client wiring:
  - `hospi-bazaar/client/src/query.js` (`invalidateActivePrefixes`, `resyncQueries`)
  - `hospi-bazaar/client/src/auth.jsx` (mount `RealtimeClient`, handle `auth_changed` updated/revoked, role-change cache clear, public stream only on `/marketplace` and `/products/:slug`)
  - `hospi-bazaar/client/src/lib.js` (relax `useAutoRefresh` while SSE connected)
  - `hospi-bazaar/client/src/components/common.jsx` (relax `NotificationBell` polling while SSE connected)
- Existing test update:
  - `hospi-bazaar/client/tests/validation/browser.mjs` (1-line mock response for `/events` and `/events/public` so strict `unexpected === []` check passes)

## Inventory of active screens & events

### Active screens covered
- **Public catalog:** `/marketplace`, `/products/:slug` (public stream when signed out, authenticated stream when signed in).
- **Hospital panel:** `/hospital` (`/hospitals/me`, `/summary`), `/hospital/cart` (`/cart`), `/hospital/rfqs`, `/hospital/rfqs/:id`, `/hospital/negotiations`, `/hospital/negotiations/:id`, `/hospital/orders`, `/hospital/orders/:id`, `/hospital/warranty`, `/hospital/service`, `/hospital/service/:id`, `/hospital/reports`, `/hospital/team`, `NotificationBell`.
- **Supplier panel:** `/supplier` (`/suppliers/me`, `/suppliers/me/checklist`, `/summary`), `/supplier/products`, `/supplier/products/new` & `/:id` (drafts preserved), `/supplier/rfqs`, `/supplier/rfqs/:id`, `/supplier/negotiations`, `/supplier/negotiations/:id`, `/supplier/orders`, `/supplier/orders/:id`, `/supplier/warranty`, `/supplier/service`, `/supplier/service/:id`, `/supplier/reports`, `NotificationBell`.
- **Admin panel:** `/admin` (`/admin/stats`), `/admin/suppliers`, `/admin/hospitals`, `/admin/products`, `/admin/orders`, `/admin/orders/:id`, `/admin/manual`, `/admin/payouts`, `/admin/disputes`, `/admin/users`, `/admin/settings`, `/admin/reports`, `NotificationBell`.

### Published post-commit events

| Domain | Triggering endpoints / jobs | Target audiences | Invalidated prefixes |
| --- | --- | --- | --- |
| Products & catalog | `POST/PUT/DELETE /supplier/products*`, `PATCH /supplier/products/:id/price-stock`, `POST /supplier/products/:id/submit|activate|deactivate`, `POST /admin/products/:id/approve|reject` | Supplier owner, catalog admins, public (when live visibility/price changes), affected cart users | `/supplier/products`, `/summary`, `/admin/products`, `/admin/stats`, `/products`, `/cart`, `/notifications` (when notified) |
| Supplier verification | `POST /auth/register/supplier`, `POST /suppliers/me/documents|reapply`, `POST /admin/suppliers/:id/start-verification|verify|reject` | Supplier, verifier/support admins, public on verify/reject | `/suppliers/me`, `/suppliers/me/checklist`, `/summary`, `/admin/suppliers`, `/admin/stats`, `/admin/lookup/suppliers`, `/products`, `/notifications` |
| Hospital verification | `POST /auth/register/hospital`, `POST /hospitals/me/request-verification`, `POST /admin/hospitals/:id/verify|reject` | Hospital, verifier/support admins | `/hospitals/me`, `/summary`, `/admin/hospitals`, `/admin/stats`, `/admin/lookup/hospitals`, `/notifications` |
| Cart | `POST /cart/items`, `POST /cart/items/negotiated`, `PATCH/DELETE /cart/items/:id`, `POST /cart/checkout` | Acting user (plus counterparty negotiation on negotiated add) | `/cart`, `/summary`, `/negotiations` |
| RFQs & quotations | `POST /rfqs`, `POST /rfqs/:id/cancel|accept`, `GET /supplier/rfqs/:id` (viewed), `POST /supplier/rfqs/:id/quote|decline|withdraw`, `jobs.expireQuotations` | Hospital, recipient supplier(s), support admins on manual requests | `/rfqs`, `/supplier/rfqs`, `/summary`, `/admin/manual-requests`, `/admin/stats`, `/notifications` |
| Negotiations / offers | `POST /negotiations`, `POST /negotiations/:id/messages|close`, `negotiations.sweepExpired` | Buyer hospital, supplier | `/negotiations`, `/cart`, `/summary`, `/notifications` |
| Orders, payments, payouts & refunds | `POST /cart/checkout`, `POST /admin/orders`, `POST /admin/orders/:id/payments`, `PATCH /admin/manual-requests/:id`, `POST /orders/:id/confirm|reject|dispatch|mark-delivered|mark-installed|cancel|payment-status|confirm-delivery|confirm-installation|dispute`, `POST /payments/verify|mock-capture|webhook`, `POST /admin/payouts/:id/release`, `POST /admin/disputes/:id/resolve|reconcile-refunds`, `jobs.autoConfirmDeliveries` | Buyer hospital, supplier, admins | `/orders`, `/summary`, `/admin/stats`, `/admin/payouts`, `/admin/disputes`, `/admin/manual-requests`, `/reports/summary`, `/warranties`, `/notifications` |
| Warranties & service | `PATCH /warranties/:id`, `POST /service-requests`, `POST /service-requests/:id/updates|close` | Buyer hospital, supplier, admins | `/service-requests`, `/warranties`, `/summary`, `/notifications` |
| Notifications | `POST /notifications/:id/read`, `POST /notifications/read-all` | Exact user | `/notifications` |
| Team & admin users | `POST/PATCH /team/*`, `POST/PATCH /admin/users/*`, `POST /auth/reset-password|change-password|verify-email`, `PATCH /auth/profile` | Exact hospital / `super_admin` / exact user | `/team`, `/admin/users`, plus `auth_changed` control event |
| Platform settings | `PUT /admin/settings/:key` | `super_admin`, public catalog | `/admin/settings`, `/products` |

## Verification & exact results

All server and E2E tests ran from a **copied source directory without `.env`** against disposable loopback **MySQL 8.4.13** (`--default-time-zone=+00:00`, `TZ=UTC`, `PAYMENT_MODE=mock`, `RUN_JOBS=false`, temp `UPLOADS_DIR`, unreachable local SMTP `127.0.0.1:1`). Detached `mysqld.exe` processes were stopped and temp directories removed after verification. No staging/live services or real credentials were used.

### Commands & pass counts

| Check | Command | Result |
| --- | --- | --- |
| Client production build | `npm.cmd --prefix hospi-bazaar/client run build` | **PASS** — 2245 modules, `dist/assets/index-DcMo3xqm.js` 505.92 kB (146.11 kB gzip) |
| Client unit tests (Task 04 + 03 + 02) | `node --test client/tests/realtime/realtime.test.mjs client/tests/cache-pagination/query.test.mjs client/tests/validation/validators.test.mjs` | **PASS** — **119/119** (8 new Task 04 + 11 Task 03 + 100 Task 02) |
| Full server suite (MySQL 8.4.13, `hb_t04_mysql84_full`) | `node db/migrate.js` (15 migrations) + `node server/scripts/run-tests.js` | **PASS** — **46/46** (40 prior + 6 new Task 04 `realtime.test.js`) |
| 6-context Chrome E2E (MySQL 8.4.13, `hb_t04_mysql84_e2e_4`) | `node scratch/run-e2e.js <app> <app>/client/tests/realtime/browser.mjs <playwright>` | **PASS** — 12/12 timed flows ≤ 230 ms, idle 0 polls, draft preservation, reconnect recovery, auth revocation, 0 tenant leakage, `390x844` no overflow, 0 page errors |
| Task 03 browser regression (Chrome) | `node client/tests/cache-pagination/browser.mjs` | **PASS** |
| Task 01 error-recovery browser regression (Chrome) | `node client/tests/error-recovery/browser.mjs` | **PASS** |
| Task 02/02.1 validation browser regression (Chrome) | `HB_CASE="^(W1\|S1\|E13\|E16\|P1\|P2) " node client/tests/validation/browser.mjs` | **PASS** — B1/B2/B3, W1, S1, E13, E16, P1, P2 |

### Real-stack 6-context Chrome E2E timing distribution (`hb_t04_mysql84_e2e_4`)

- **Summary (12 flows):** `min = 6 ms`, `median = 134 ms`, `p95 = 230 ms`, `max = 230 ms` (target: `≤ 2,000 ms`).

| Flow | Measured end-to-end latency |
| --- | ---: |
| `auth_suspend_to_session_expired` | 6 ms |
| `reconnect_syncs_dispatched_status` | 104 ms |
| `rfq_quote_to_hospital_detail` | 105 ms |
| `offer_to_supplier_negotiations_and_bell` | 109 ms |
| `order_placed_to_supplier_and_admin_dashboard` | 112 ms |
| `dispute_open_to_admin_queue` | 122 ms |
| `supplier_submit_to_admin_queue` | 134 ms |
| `admin_approve_to_supplier_live_and_catalog` | 137 ms |
| `rfq_create_to_supplier_list` | 137 ms |
| `order_confirm_to_hospital_detail` | 184 ms |
| `refund_resolve_to_hospital_order_detail` | 228 ms |
| `payment_capture_to_supplier_detail` | 230 ms |

Additional assertions passed in the same run:
- Idle 5-second efficiency check: `0` data polling calls across admin, supplier and public marketplace tabs.
- Draft preservation: unsaved supplier product name in `/supplier/products/new` stayed intact across incoming approval events.
- Filter preservation: Hospital A's `/marketplace?q=...` filter URL stayed intact when the approved product appeared.
- Reconnect & missed update recovery: blocking `/api/events` prevented `BlueDart Test` from appearing; unblocking and firing `online` synchronized the order in `104 ms` with `0` replayed writes.
- Cross-tenant isolation: Hospital B and Supplier B saw `0` Hospital A/Supplier A orders and `0` spurious private `/orders`/`/rfqs` refetches.

## Bugs caught and fixed during verification

1. **Initial-connect failure resync gap (`client/src/realtime.js`):** when `/api/events` failed on initial page load before receiving a cursor (`cursor === null`), reconnecting later received `ready` without triggering a resync. Added `hadFailedAttempt` so recovering from an initial failure safely refetches active non-errored queries once.
2. **Existing `validation/browser.mjs` strict mock check:** updated the stub route in `client/tests/validation/browser.mjs` to return a synthetic SSE `ready` frame for `/events` and `/events/public`.

## Honest limitations

- **Single-instance event bus:** `server/src/services/realtime.js` is in-process, matching the current single-container `railway.json` topology and `services/settings.js`. Scaling Railway to **>1 horizontal replica** will require a shared broker (e.g., Redis pub/sub or a DB-backed event table) so mutations on replica A reach SSE clients attached to replica B.
- **No persistence across restarts:** a server restart clears the in-memory ring buffer and generates a new `epoch`. Reconnecting clients automatically receive `event: resync` and refetch active non-errored queries once, so no update stays permanently missed, but there is a brief reconnect round-trip.
- **Non-mock payment webhooks & multi-tab browser coverage:** payment capture/refund flows were verified with `PAYMENT_MODE=mock` and local fixtures; real Razorpay webhook delivery over the public internet and Railway's production proxy timeout behavior were not exercised here.
- **Browser matrix:** E2E and regression browser checks ran in headless Chrome only (not Firefox, WebKit, or screen readers).
- **Pre-existing Vite chunk warning:** `index-DcMo3xqm.js` is 505.92 kB (pre-existing code-splitting warning, outside Task 04 scope).
- **Server `run-tests.js` timezone sensitivity:** as noted in Task 03, `batch4_ops.test.js` and `panel_workflows.test.js` compare UTC JS dates against MySQL `NOW()`; tests ran with `TZ=UTC` and MySQL `--default-time-zone=+00:00`.
- **Minor background-job note:** `realtime.orderChanged` and `realtime.rfqChanged` fire from `jobs.autoConfirmDeliveries` and `jobs.expireQuotations` when run in-process; if jobs ever move to a separate worker process, they will need the same shared pub/sub broker noted above.
