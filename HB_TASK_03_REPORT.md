# HospiBazaar Task 03 — Caching, state management and pagination

Implemented across public marketplace, hospital, supplier and admin panels using the already-installed `@tanstack/react-query` (`^5.108.7`) and a shared bounded server pagination utility. No new dependencies were added. Task 04 was not started.

## Summary of changes

### Client caching & state management

- Added `hospi-bazaar/client/src/query.js`:
  - Shared `queryClient` with `queries.retry: false`, `queries.retryOnMount: false`, `queries.refetchOnWindowFocus: false`, `queries.refetchOnReconnect: false`, `queries.refetchOnMount: (query) => query.state.status !== 'error' || query.state.error?.kind === 'cancelled'`, `mutations.retry: false`, default `staleTime: 30_000`, `gcTime: 5 * 60_000`. Both initial-load failures (`retryOnMount: false`) and background-refresh failures (`refetchOnMount`) stay paused across remounts until explicit manual recovery.
  - Identity/tenant partitioning via `scopeKeyFor(user)` (`admin:<id>:<role>`, `hospital:<hospitalId>:<id>:<role>`, `supplier:<supplierId>:<id>:<role>`, `anon`). Public catalog/reference endpoints (`/products`, `/products/:slug`, `/categories`, `/brands`, `/terms/*`) use the `'public'` partition.
  - Canonical query keys via `buildQueryKey(path, scope)` with sorted query params so equivalent requests deduplicate cleanly.
  - Per-endpoint `staleTimeFor(path)`: lookups (`5m`), public catalog (`60s`), notifications (`15s`), cart (`10s`), default lists (`30s`).
  - Mutation invalidation map (`invalidationPrefixesFor(path, data)` + `invalidatePrefixes(client, prefixes)`) matching exact path prefixes and child paths without sibling leakage (e.g. `/orders` matches `/orders` and `/orders/5`, not `/orders-other`). `POST /orders/:id/pay` checks `checkPayment(req)` first on the server and can reconcile a missed capture; it now invalidates `['/orders', '/summary', '/admin/stats', '/admin/payouts', '/reports/summary']` when the response has `status: 'captured'`, while retaining a no-op for ordinary gateway initialization (and `pending`).
  - `clearPrivateCache()` cancels in-flight private queries and removes all non-`'public'` cache entries.
  - `withPageParams()` omits empty filters and `page=1` while preserving active filters and `limit`.
- Updated `hospi-bazaar/client/src/api.js`:
  - Added `onMutationSuccess(handler)` matching the existing `onSessionExpired(handler)` pattern (zero React/TanStack imports so Node unit tests continue to import `api.js` directly).
  - Fires `onMutationSuccess` only on 2xx writes that pass the same-session `stale()` check, before the originating-view cancel check, so committed writes still invalidate stale caches after navigation without opening late prompts or redirects.
  - Existing `generation`, `stale()`, `pending` write lock, `ApiError` fields, `retryDeadline`, and `onSessionExpired` behavior are preserved.
- Updated `hospi-bazaar/client/src/main.jsx`: wrapped the app root in `<QueryClientProvider client={queryClient}>`.
- Updated `hospi-bazaar/client/src/auth.jsx`:
  - Subscribed `onMutationSuccess` to `invalidateForMutation(path, data)` so response-dependent invalidations (such as reconciled captures from `POST /orders/:id/pay`) work cleanly.
  - Calls `clearPrivateCache()` on both `signOut()` and `signIn()` (session replacement) outside React state updaters.
  - Existing Task 01 startup verification, failure screen, and `SessionExpired` handling are preserved.
- Updated `hospi-bazaar/client/src/lib.js`:
  - Migrated `useLoad(path, { refresh = true, keepPrevious = false })` to TanStack Query `useQuery`.
  - `keepPrevious` retains previous rows only when both identity scope (`queryKey[0]`) and resource pathname (`queryKey[1]`) match, preventing cross-tenant or cross-detail flashes.
  - Preserves Task 01 error handling: `401/403/404/410` hide stale data, transient failures retain usable data and pause `useAutoRefresh` until manual recovery (`reload()`), and `reload()` continues returning fetched data on success or `undefined` on failure (required by `useCheckout`, `useOutcome`, and `Cart`).
  - Added `usePageClamp(data, page, setPage, isPlaceholderData)` to return to the last valid page after deletes or out-of-range URLs without clamping on placeholder data.
- Updated `hospi-bazaar/client/src/components/common.jsx`:
  - Added reusable accessible `<Pagination />` component reusing existing `.pager`, `.btn`, `.btn--quiet`, `.btn--small` styles, displaying page/range counts, hiding when `total` is empty or `pages <= 1`, and disabling buttons during page transitions.
  - Migrated `NotificationBell` to TanStack Query with scope-isolated keys, lazy list loading (`enabled: open`), paused polling on error (`refetchInterval: (q) => q.state.error ? false : 60000`), and cache updates on mark-read/mark-all.
- Updated list pages to use bounded pagination (`limit: 20`; Marketplace uses server default `12`), `keepPrevious: true`, `usePageClamp`, `<Pagination />`, and resetting `page` to `1` on filter/tab/search change:
  - `client/src/pages/Marketplace.jsx` (URL-backed `page` with `replace: true` out-of-range clamp)
  - `client/src/pages/shared/Orders.jsx` (`OrdersList`)
  - `client/src/pages/shared/Negotiations.jsx` (`NegotiationsList`)
  - `client/src/pages/shared/Service.jsx` (`WarrantyList` requests `?page=&limit=20`; `ServiceNew` keeps unpaginated `/warranties` lookup; `ServiceList`)
  - `client/src/pages/hospital/Rfqs.jsx` (`RfqList`)
  - `client/src/pages/supplier/Rfqs.jsx` (`SupplierRfqList`)
  - `client/src/pages/supplier/Products.jsx` (`ProductList`)
  - `client/src/pages/AdminDashboard.jsx` (`Queue` for suppliers and hospitals verification)
  - `client/src/pages/admin/Admin.jsx` (`ProductApproval`, `ManualOrders`, `Payouts`, `Disputes`)
  - `client/src/pages/admin/Users.jsx` (`Users` — replaced hardcoded `>= 200` hint with `<Pagination />`)

### Server bounded pagination

- Added `hospi-bazaar/server/src/utils/pagination.js` (`parsePagination`, `pageMeta`) using Zod coercion with bounded limits (`defaultLimit = 20`, `maxLimit = 100`; `/api/products` retains `defaultLimit = 12`, `maxLimit = 48`). Invalid params (`page=0`, negative, float, non-numeric, over-limit) return HTTP 400.
- Every paginated endpoint runs `SELECT COUNT(*)` with the exact same `FROM`/`WHERE`/params as the row query and returns `{ ..., total, page, pages, limit }`. Out-of-range pages honestly return empty rows alongside exact `total`, `page`, `pages`, and `limit` so clients can clamp deterministically.

## Data read & list inventory

### Paginated endpoints

| Endpoint | Route file | Scope / Auth | Bounds | Ordering (deterministic) | Notes |
| --- | --- | --- | --- | --- | --- |
| `GET /api/products` | `routes/products.js` | Public | def 12, max 48 | `p.id DESC` / `unit_price, p.id DESC` / `p.name ASC, p.id DESC` | Added `p.id DESC` tie-breaker on `name` sort; added `limit` field |
| `GET /api/supplier/products` | `routes/products.js` | Supplier | def 20, max 100 | `p.updated_at DESC, p.id DESC` | Previously unbounded; added tie-breaker |
| `GET /api/orders` | `routes/orders.js` | Hospital / Supplier / Admin | def 20, max 100 | `o.id DESC` | Replaced hard `LIMIT 300`; preserves `status` filter and tenant scope |
| `GET /api/rfqs` | `routes/rfqs.js` | Hospital | def 20, max 100 | `r.id DESC` | Replaced hard `LIMIT 200` |
| `GET /api/supplier/rfqs` | `routes/rfqs.js` | Supplier | def 20, max 100 | `r.id DESC` | Replaced hard `LIMIT 200` |
| `GET /api/negotiations` | `routes/negotiations.js` | Hospital / Supplier | def 20, max 100 | `n.last_activity_at DESC, n.negotiation_id DESC` | Replaced hard `LIMIT 200`; added tie-breaker; preserves `sweepExpired()` |
| `GET /api/warranties` | `routes/postsale.js` | Hospital / Supplier / Admin | def 20, max 100 (when paged) | `w.expires_on IS NULL, w.expires_on, w.id DESC` | Dual-mode: unpaginated lookup (`LIMIT 500`, `truncated` flag) when neither `page` nor `limit` is passed; bounded pagination when requested |
| `GET /api/service-requests` | `routes/postsale.js` | Hospital / Supplier / Admin | def 20, max 100 | `sr.id DESC` | Replaced hard `LIMIT 300`; preserves `status` filter |
| `GET /api/admin/suppliers` | `routes/admin.js` | Admin verifier/support | def 20, max 100 | `s.created_at DESC, s.id DESC` | Replaced hard `LIMIT 200`; added tie-breaker |
| `GET /api/admin/hospitals` | `routes/admin.js` | Admin verifier/support | def 20, max 100 | `created_at DESC, id DESC` | Replaced hard `LIMIT 200`; added tie-breaker |
| `GET /api/admin/products` | `routes/adminOps.js` | Admin catalog | def 20, max 100 | `p.updated_at DESC, p.id DESC` | Replaced hard `LIMIT 200`; added tie-breaker |
| `GET /api/admin/manual-requests` | `routes/adminOps.js` | Admin ops | def 20, max 100 | `m.id DESC` | Replaced hard `LIMIT 200` |
| `GET /api/admin/payouts` | `routes/adminOps.js` | Admin ops | def 20, max 100 | `sp.id DESC` | Replaced hard `LIMIT 300` |
| `GET /api/admin/disputes` | `routes/adminOps.js` | Admin ops | def 20, max 100 | `d.id DESC` | Replaced hard `LIMIT 200`; refund hydration stays scoped to returned page's `order_id`s |
| `GET /api/admin/users` | `routes/adminUsers.js` | Super admin | def 20, max 100 | `u.created_at DESC, u.id DESC` | Replaced hard `LIMIT 200`; filtered `total` plus preserved global tab `counts` |

### Exceptions (intentionally not paginated)

| Endpoint | Category | Rationale |
| --- | --- | --- |
| `GET /api/reports/orders.xlsx` | Export | Full report export (already capped at 5,000 rows with explicit notice row in workbook); never silently paginated |
| `GET /api/orders/:id/invoice` | Export | Single binary PDF invoice |
| `GET /api/categories`, `GET /api/brands`, `GET /api/supplier/products/categories` | Lookup | Complete dropdown/filter choices |
| `GET /api/admin/lookup/hospitals`, `GET /api/admin/lookup/suppliers` | Lookup | Complete verified party choices for manual order creation (`LIMIT 500`) |
| `GET /api/warranties` (no `page`/`limit`) | Lookup compatibility | Used by `ServiceNew` `<select>`; returns up to 500 with `total` and `truncated` flag |
| `GET /api/cart` | Transactional aggregate | Checkout price verification and multi-supplier split require the complete cart |
| `GET /api/team` | Hard-capped small list | Product enforces `MAX_MEMBERS = 25` per hospital |
| `GET /api/notifications`, `GET /api/notifications/unread-count` | Feed / scalar | Top-bar bell dropdown capped to latest 50 notifications + unread counter |
| `GET /api/summary`, `GET /api/admin/stats`, `GET /api/reports/summary` | Aggregate | Dashboard scalar counts and report rollups (top 8 charts) |
| `GET /api/admin/settings` | Config | Small platform settings table (~8 keys) |
| `GET /api/terms/:audience`, `GET /api/auth/me`, `GET /api/hospitals/me`, `GET /api/suppliers/me`, `GET /api/suppliers/me/checklist` | Singletons | Single document/profile/checklist per scope |
| All `/:id` and `/:slug` routes | Detail | Single record views |

## Tests and verification

All server tests ran on a disposable loopback **MySQL 8.4.13** instance from a copied source directory excluding `.env`, with `PAYMENT_MODE=mock`, local storage in temp, and unreachable local SMTP (`127.0.0.1:1`). Temp directories and MySQL processes were terminated and removed after each run. No staging/live services or real credentials were used.

| Check | Command | Result |
| --- | --- | --- |
| Client unit tests (Task 03 + Task 02 validation/API) | `node --test hospi-bazaar/client/tests/cache-pagination/query.test.mjs hospi-bazaar/client/tests/validation/validators.test.mjs` | **PASS** — 111/111 (11 new Task 03 + 100 existing) |
| Client production build | `npm.cmd --prefix hospi-bazaar/client run build` | **PASS** — 2244 modules transformed, 0 errors (`dist/assets/index-edK6nc88.js` 500.49 kB) |
| Task 03 browser suite (Chrome) | `node client/tests/cache-pagination/browser.mjs` (from `hospi-bazaar/`) | **PASS** — Marketplace cache reuse & out-of-range URL clamp, `390x844` pager overflow, Orders pagination & shrunk-page clamp, logout/session-replacement cache isolation, failed cached read paused across remount until manual retry |
| Task 01 error-recovery browser suite (Chrome) | `node client/tests/error-recovery/browser.mjs` (from `hospi-bazaar/`) | **PASS** — 404/403/500, offline/reconnect, 429 `Retry-After`, 504 payment, 409 conflict, 8 viewports + 2x reflow |
| Task 02/02.1 validation & payment browser checks (Chrome) | `HB_CASE="^(W1\|S1\|E13\|E16\|P1\|P2) " node client/tests/validation/browser.mjs` (from `hospi-bazaar/`) | **PASS** — B1/B2/B3, W1, S1, E13, E16, P1, P2 |
| Server suite (isolated MySQL 8.4.13) | `node db/migrate.js; node server/scripts/run-tests.js` (copied app without `.env`) | **31/33 existing PASS** in initial run; `batch4_ops.test.js` (line 158) and `panel_workflows.test.js` (line 309) failed due to IST-vs-UTC midnight date mismatch (`new Date().toISOString().slice(0, 10)` vs local MySQL `NOW()`) |
| Server date-window re-run (UTC) | `TZ=UTC` + `--default-time-zone=+00:00`: `batch4_ops.test.js`, `panel_workflows.test.js` | **PASS** — 3/3 `batch4_ops`, 4/4 `panel_workflows` |
| Server pagination regression suite (UTC, isolated MySQL 8.4.13) | `node --test --test-concurrency=1 server/test/pagination.test.js` | **PASS** — 7/7 |

Combined server test results: **40/40 PASS** (33 existing + 7 new Task 03).

## Added test files

- `hospi-bazaar/client/tests/cache-pagination/query.test.mjs`
- `hospi-bazaar/client/tests/cache-pagination/browser.mjs`
- `hospi-bazaar/server/test/pagination.test.js`

## Remaining limitations

- `RegisterHospital.jsx` and `RegisterSupplier.jsx` still fetch public `/categories` and `/terms/*` via direct `api()` calls on mount; they were left untouched to avoid unnecessary churn in registration flows.
- Panel list filters/pages (Orders, RFQs, Negotiations, Warranties, Service, Supplier Products, Admin queues, Admin Users) are stored in React state rather than URL search params; refreshing those routes resets them to defaults. Marketplace retains URL-synced `page` and filters.
- `batch4_ops.test.js` and `panel_workflows.test.js` compare JS `.toISOString().slice(0, 10)` (UTC) against MySQL `NOW()`; running tests near IST midnight requires matching `TZ=UTC` and MySQL `--default-time-zone=+00:00`.
- `GET /api/warranties` without `page`/`limit` and `GET /api/admin/lookup/*` retain their existing `LIMIT 500` ceiling for dropdown choices; organizations exceeding 500 active warranties/verified partners would need server-side searchable comboboxes in a future task.
- Only Chrome was run for the new browser suite; Firefox, WebKit, spoken screen readers, and real payment gateways were not exercised.
- Vite emits a chunk-size warning (`index-edK6nc88.js` at 500.49 kB); code splitting is outside Task 03 scope.
