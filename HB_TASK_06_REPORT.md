# HospiBazaar Task 06 — Complete Business Flow & Financial Integrity

Completed Task 06 audit and fixes across hospital purchase/direct cart, RFQ/quotes, negotiation, supplier approval, manual order, admin ops, payment, invoice, dispatch/install/receipt, warranty/service, disputes, refunds, and payouts. **Zero new dependencies** and **zero database schema migrations** were added. All existing Tasks 01–05 work was preserved. No `.env` or real credentials were read, copied, or staged; no live payments, staging, CodeRabbit/external review tools, commits, pushes, or deploys were used. **Task 07 was not started.**

## Sources audited

- PRD: `HOSPI_BAZAAR_v1.md` (v2.1: §3–§9, §12, §15, §17–§22)
- QA & prior reports: `HOSPIBAZAAR_QA_AND_BUG_REPORT.md`, `HB_TASK_02_1_REPORT.md`, `HB_TASK_04_REPORT.md`, `HB_TASK_05_REPORT.md`
- Server commerce & financial code: `services/money.js`, `services/orders.js`, `services/payments.js`, `services/invoice.js`, `services/invoiceData.js`, `jobs.js`, `routes/cart.js`, `routes/rfqs.js`, `routes/negotiations.js`, `routes/orders.js`, `routes/payments.js`, `routes/adminOps.js`, `routes/admin.js`, `routes/postsale.js`, `routes/reports.js`, `routes/products.js`, `middleware/guards.js`, `app.js`
- Migrations inspected: `004_negotiation_cart.sql`, `005_orders_payments.sql`, `006_postsale_platform.sql`, `009_commerce_additions.sql`, `013_refund_recovery.sql`, `015_refund_recovery_async.sql`
- Client checkout/commerce code: `client/src/pages/shared/useCheckout.js`, `client/src/pages/shared/Orders.jsx`, `client/src/pages/hospital/Cart.jsx`, `client/src/pages/admin/Admin.jsx`, `client/src/pages/shared/Service.jsx`

## Concrete defects found and fixed in Task 06

| Area | Severity | Defect found | Fix applied |
| --- | --- | --- | --- |
| Payments & settlement (`server/src/services/orders.js`) | High | `settleIfPaid` used float check (`sum.paid + 0.005 < order.total_amount`). Late `payment.captured` on a `cancelled` or `pending_supplier_confirmation` order silently returned `false` with no admin alert or audit record. | Switched `settleIfPaid` to exact `toPaise()` comparison. On unsettled capture for `cancelled` or `pending_supplier_confirmation` orders, `captureGatewayPayment` emits `payment_needs_review` admin notification and `payment.captured_after_cancel` / `payment.captured_unsettled` audit log without resurrecting the order. |
| Payout alerts (`server/src/services/orders.js`) | Medium | `completeOrder` notified admins `payout_eligible` whenever `open.n === 0`, even when a refund row kept the payout `held`. | Guarded notification with `if (open.n === 0 && !refund)` to match payout eligibility logic. |
| Async refund webhooks (`server/src/services/orders.js`, `server/src/routes/payments.js`) | High | (1) `recordRefundWebhook` SQL used `r.idempotency_key = ?` with `null`, which evaluates `UNKNOWN` and caused duplicate refund inserts when `notes.local_refund_id` arrived without `notes.idempotency_key`. (2) Delayed `refund.created` (`pending`) could regress an already-`failed` refund with the same `razorpay_refund_id` back to `requested`. (3) Fallback match used `r.amount * 100 = ?` instead of `ROUND(r.amount * 100) = ?`. (4) Webhook accepted arbitrary event names carrying a refund entity. | Fixed SQL to `(r.idempotency_key IS NULL OR ? IS NULL OR r.idempotency_key = ?)` and added `ROUND(r.amount * 100) = ?` validation. Prevented `failed -> requested` regression for the same `razorpay_refund_id`. Scoped webhook refund handler to `['refund.created', 'refund.processed', 'refund.failed']`. |
| Refund retry history & matching (`server/src/routes/adminOps.js`) | High | On reconciliation-confirmed gateway failure (`gw.status === 'failed'`), retry overwrote `razorpay_refund_id = NULL` and `idempotency_key`, erasing failed refund audit history. Line 409 also used strict `rows[0].amount === remaining`. | Preserved failed gateway refund row immutably and inserted a new `refunds` row with a fresh `idempotency_key` for retry (updating `t.refundId` for receipt/notes/outcome tracking). Switched amount comparison to `toPaise(rows[0].amount) === toPaise(remaining)`. |
| Manual orders & offline payments (`server/src/routes/adminOps.js`) | High | `POST /api/admin/orders` (from RFQ manual request) did not lock `rfqs`/`quotations` `FOR UPDATE` or re-check `q.status === 'submitted'`. Offline payments used `OFFLINE-${o.id}-${Date.now()}` (same-millisecond unique-key collision risk) and float `+ 0.005` overpayment check. | Added `FOR UPDATE` on `rfqs` and `quotations` and asserted `q.status === 'submitted'`. Switched offline order reference to `OFFLINE-${o.id}-${crypto.randomUUID().slice(0, 12)}` and balance math to exact `toPaise()`. |
| Payout/dispute release & settings bounds (`server/src/routes/adminOps.js`) | Medium | `POST /payouts/:id/release` did not verify parent order is `completed`. `POST /disputes/:id/resolve { resolution: 'release' }` did not verify order is in `['dispatched', 'delivered', 'installed']`. `PUT /settings/:key` allowed `platform_fee_percent > 100` and `default_gst_rate > 40`. | Added `orders.status = 'completed'` guard on payout release, active-fulfilment guard on dispute release, and upper bounds `platform_fee_percent <= 100` and `default_gst_rate <= 40`. |
| Direct cart & negotiated cart stock (`server/src/routes/cart.js`, `client/src/pages/hospital/Cart.jsx`) | Medium | `POST /cart/items/negotiated` and `POST /cart/checkout` did not reject `out_of_stock` products (only `POST /cart/items` checked stock). | Returned `out_of_stock` in `GET /cart`, blocked checkout and negotiated add-to-cart with `409` when `stock_status === 'out_of_stock'`, and added inline message in `Cart.jsx`. |
| RFQ lifecycle & concurrency (`server/src/routes/rfqs.js`) | Medium | `POST /supplier/rfqs/:id/quote` and `/decline` did not lock `rfqs`/`rfq_recipients` `FOR UPDATE`, `/decline` did not verify RFQ was still open, and `/withdraw` allowed withdrawing a quotation with an active manual order request. Quotation expiry checks mixed UTC DB dates with host local `new Date().toDateString()`. | Added `lock` option (`FOR UPDATE`) to `recipientOr404` for `quote` and `decline`, checked open status on `decline`, blocked `withdraw` while a manual request is `new`/`contacted`, and standardized `valid_until` comparisons to UTC `YYYY-MM-DD`. |
| Invoice after refunds (`server/src/services/invoiceData.js`) | Medium | Invoice query filtered `payments.status = 'captured'`, omitting payment amount/reference/method once a payment became `partially_refunded` or `refunded`. | Updated query to `status IN ('captured','partially_refunded','refunded')` and appended `[Rs. X refunded]` when processed refunds exist. |
| Gateway unit & EMI consistency (`server/src/routes/orders.js`, `server/src/routes/payments.js`) | Low–Medium | Ad-hoc `Math.round(amount * 100)` remained in `orders.js` and `payments.js`, and `GET /api/orders/:id` `emi_eligible` did not check `o.total_amount <= online_order_cap` like `POST /api/orders/:id/pay`. | Reused `toPaise()` from `services/money.js` and aligned `GET /api/orders/:id` `emi_eligible` with `online_order_cap` and `toPaise()`. |
| Warranty ownership & service close race (`server/src/routes/postsale.js`) | High | `PATCH /api/warranties/:id` only blocked `admin`, allowing `supplier_user` to modify `serial_number` and `installation_date` (shifting `expires_on`) despite ownership rule and hospital-only UI. `service-requests/:id/updates` and `/close` did not lock `service_requests FOR UPDATE`. | Restricted `PATCH /api/warranties/:id` to `hospital` only (`403` for supplier/admin). Added transactional `FOR UPDATE` locking on `service_requests` in `/updates` and `/close`. |

## Verified business & financial invariants

1. **Negotiation rule (§18):** Unit price must be strictly above `negotiation_min_unit_price` (`₹5,000` rejected `400`, `₹5,001` allowed `201`), per-item fixed quantity, single open negotiation per buyer+product, agreed price usable once, time-limited price lock (`price_lock_hours`), out-of-stock rejected before carting.
2. **Online cap & manual orders (§17):** `online_order_cap` (`₹5,00,000`) enforced on full cart before supplier split and on RFQ accept (`₹5,00,000` → `201`, `₹5,00,001` → `202` manual request with 0 online orders). Manual orders start in `pending_supplier_confirmation`; offline payments blocked (`409`) until supplier confirms; unique UUID-backed offline payment references prevent same-ms collision; exact paise balance prevents overpayment.
3. **Price & GST math:** Single source of truth in `services/money.js` (`round2`, `priceLines`, `gstSplit`, `toPaise`). Intra-state = CGST + SGST (split rounding to exact GST total); inter-state = IGST. Gateway boundary uses `toPaise()`. Platform fee = % of `subtotal` (goods before GST), bounded `0–100%`.
4. **Checkout & payment recovery:** Preserved EMI preference (`useCheckout.js` `config.display` EMI block + `is_emi` backfill), Web Lock + tab review flag, signature + `fetchPayment` capture verification, raw webhook byte preservation (`app.js`), duplicate/conflicting payment ID rejection (`409`), late capture after cancel alerting admins without resurrecting order, and `out_of_stock` / `CART_PRICE_CHANGED` rejection at checkout.
5. **Multi-partial refunds & payouts:** `refunds.status = 'requested'` leaves payment `captured`, dispute `open`, payout `held`, and order uncancelled. Cumulative partial refunds accumulate idempotently in paise without over-refunding. Timeout (`ambiguous`) preserves `idempotency_key` and reconciles before retry. Failed refunds stay immutable when retried with a fresh row/key. Delayed non-final webhooks cannot regress `processed` or `failed`. Offline refunds stay separated (`refund_channel = 'offline'`, `razorpay_refund_id = NULL`). Payouts can only release when payout is `eligible`, order is `completed`, no open dispute exists, and no `requested`/`processed` refund exists.
6. **Invoices & reports:** Invoice PDFs remain valid and retain original payment reference/method plus refunded amount note after partial/full refunds. `platform_fee` (earned) includes only `completed` orders with `eligible`/`released` payouts; held/disputed orders appear separately as `platform_fee_pending`.
7. **Post-sale ownership & concurrency:** Only the owning hospital edits warranty serial/installation dates (`403` supplier, `404` other hospital). Service ticket close/update serialize with `FOR UPDATE`. Concurrent RFQ quote vs cancel and concurrent manual order conversion serialize with `FOR UPDATE`.

## Exact files modified/added in Task 06

- Modified:
  - `hospi-bazaar/server/src/services/orders.js`
  - `hospi-bazaar/server/src/services/invoiceData.js`
  - `hospi-bazaar/server/src/routes/cart.js`
  - `hospi-bazaar/server/src/routes/rfqs.js`
  - `hospi-bazaar/server/src/routes/orders.js`
  - `hospi-bazaar/server/src/routes/payments.js`
  - `hospi-bazaar/server/src/routes/adminOps.js`
  - `hospi-bazaar/server/src/routes/postsale.js`
  - `hospi-bazaar/client/src/pages/hospital/Cart.jsx`
- Added:
  - `hospi-bazaar/server/test/task06_integrity.test.js`
  - `HB_TASK_06_REPORT.md`

## Verification evidence

All server tests ran from a **copied app directory excluding `.env`** (`ENV_ABSENT=True`) against disposable loopback **MySQL 8.4.13** (`TEMP/hbqa-1797335917850/mysql-8.4.13.1-winx64/bin/mysqld.exe`, `127.0.0.1:3398`, `--default-time-zone=+00:00`, `TZ=UTC`, `PAYMENT_MODE=mock`, `RUN_JOBS=false`, temp `UPLOADS_DIR`, unreachable local SMTP `127.0.0.1:1`, ephemeral random secrets).

| Check | Command / Scope | Result |
| --- | --- | --- |
| DB migrations (MySQL 8.4.13 UTC) | `node db/migrate.js` on fresh schemas `hb_t06_mysql84_target2` and `hb_t06_mysql84_suite2` | **PASS** — 15/15 migrations applied cleanly |
| Targeted Task 06 suite | `node --test --test-concurrency=1 server/test/task06_integrity.test.js` | **PASS** — **6/6 passed, 0 failed, 0 skipped** (`5,871 ms`) |
| Full server suite (10 files) | `node server/scripts/run-tests.js` on `hb_t06_mysql84_suite2` | **PASS** — **57/57 passed, 0 failed, 0 skipped** (`52,137 ms`) |
| Client production build | `npm.cmd --prefix client run build` (copied app) | **PASS** — 2,250 modules, `dist/assets/index-CpCKjxWs.js` 544.97 kB (155.42 kB gzip) |
| Client unit tests | `node --test client/tests/realtime/realtime.test.mjs client/tests/cache-pagination/query.test.mjs client/tests/validation/validators.test.mjs` | **PASS** — **119/119 passed, 0 failed, 0 skipped** (`2,274 ms`) |
| Chrome browser validation/payments | `HB_CASE="^(W1\|S1\|E13\|E16\|P1\|P2) " node client/tests/validation/browser.mjs` (copied app, local `playwright-core`) | **PASS** — `B1`, `B2`, `B3`, `W1`, `S1`, `E13`, `E16`, `P1`, `P2` |
| Chrome error-recovery & cache-pagination | `node client/tests/error-recovery/browser.mjs` and `node client/tests/cache-pagination/browser.mjs` (frontend-only mocks from `hospi-bazaar/`) | **PASS** — both exited `0` (temp-copy run hit Vite fs-allow 403 on junctioned `@fontsource` fonts only) |

Cleanup confirmed: `RUN_DIR_REMOVED=True`, `MYSQLD_REMAINING=0`, `HBQA_BIN_INTACT=True`.

## Unresolved gates & honest limitations

1. **Railway Test Mode (explicitly unverified):** Real Razorpay Test Mode checkout, EMI modal/plans/tenures, signed live webhooks over public HTTPS, live async refund transitions, and Railway proxy/runtime behavior were **not** exercised here (all provider interactions used local mock/stub services).
2. **HB-01 credential exposure (owner action):** Pre-existing tracked/deleted `.env` git history cleanup and secret rotation (`JWT_SECRET`, `SMTP_PASS`, `DB_PASSWORD`, etc.) remain owner-dependent.
3. **HB-10 email-verification policy (owner decision):** Preserved existing transactional guard behavior pending owner decision for invited/legacy/manually verified accounts.
4. **Deferred PRD scope:** GST e-invoicing/IRN/TDS (§22), automated logistics partners/tracking (§21), SMS/WhatsApp adapters (§16), S3/R2 object storage (§16), supplier payout ledger UI, and placeholder Terms URLs (`008_seed_terms.sql`).
5. **Other limits:** Pre-existing Vite >500 kB chunk warning; single-instance in-memory SSE bus (horizontal scaling requires shared pub/sub); browser checks ran in headless Chrome only (Firefox/WebKit/screen readers/physical phones not re-run in Task 06); MySQL runtime should stay at UTC (`+00:00`).
