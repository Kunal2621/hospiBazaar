# HospiBazaar Task 02.1 — Payment safeguards and recovery

Local verification on 17 December 2026. Scope covers payment initiation and recovery, refund regression checks, mobile notices and targeted compatibility and accessibility checks.

## Behavior

- Order checkout stays busy through SDK dismissal or callback completion. Repeated callbacks share one verification attempt. A pending HTTP 202 response leaves the order under review. Only a confirmed success shows the payment receipt toast.
- A browser Web Lock serializes checkout and review for an order where supported. A same-origin review flag survives refresh and is shared across tabs. It contains no credentials, signature or payment details. No payment is replayed on navigation, reconnection, refresh or login.
- The buyer can explicitly check payment status from a pending order. The server scopes the check to the hospital and buyer role, reads the latest unresolved gateway order, and validates reference, currency and amount before recording a capture through the existing transaction. A retry also checks for an existing attempt. A provider outage blocks checkout for an unresolved attempt. An empty history after a checkout callback keeps the browser in review.
- The new POST /api/orders/:id/payment-status can record an existing capture locally. It issues no charge or refund. The gateway call uses [Razorpay's order payment lookup](https://razorpay.com/docs/api/orders/fetch-payments/). Existing webhooks remain responsible for unattended settlement.
- Narrow screens allocate a separate row for stacked notices. The panel and registration wizard reset their scroll position inside the new mobile scroll area.

## Reproduction and evidence

Run from hospi-bazaar with Playwright Core resolvable and isolated browser profiles. Keep all external requests blocked. Use .agent/rules/testing.md from the repository root before any server test. Never run DB tests against shared data.

| Check | Evidence |
|---|---|
| Server | 33/33 passed on a temporary loopback MySQL 8.4.13 instance with copied sources, a fresh migrated schema, mock payments and local-only mail settings. The instance was stopped after testing. |
| Payment concurrency | server/test/checkout_payments_uploads.test.js exercises simultaneous starts and status checks, rejected cross-hospital and supplier requests, gateway timeout, authorized but uncaptured response, amount mismatch, missed capture and a single persisted payment and payout. |
| Refund accounting | Existing HB-12 cases passed for cumulative partial amounts, remaining balance, full settlement, pending and failed outcomes, late and duplicate events, payout holds, timeout recovery and offline refunds. No refund formula changes were required. |
| Validation | node --test client/tests/validation/validators.test.mjs passed 100 tests. |
| Chrome | node client/tests/validation/browser.mjs passed 49 workflows plus three request payload checks. P1 holds verification open across two tabs, delivers duplicate callbacks, returns 202, reloads and tests pending and empty results. P2 checks confirmed failure, explicit retry, dismissal and success. E13 checks the 320 px toast area. |
| Recovery and accessibility | node client/tests/error-recovery/browser.mjs passed. node client/tests/validation/accessibility.mjs passed Chrome 200% zoom, Chrome and Edge keyboard, accessible descriptions, status semantics and sampled contrast checks. |
| Firefox and WebKit | Each passed W1, S1, E13, E16, P1 and P2 plus the three baseline payload checks. Run the validation browser suite with HB_ENGINE set to firefox or webkit and HB_CASE set to `^(W1\|S1\|E13\|E16\|P1\|P2) `. |
| Build | npm --prefix client run build passed with a separate temporary output directory. Scoped Git whitespace checks passed. |

## Limits

Provider calls were simulated. Staging and real settlement were untouched. Browser locks only coordinate compatible tabs in the same browser storage context. Separate devices rely on the server and gateway. A missed webhook with no returning customer still requires operational reconciliation. No spoken screen-reader output, physical phone or Apple Safari installation was verified. WebKit tests cover the engine. No changes were committed, pushed or deployed.
