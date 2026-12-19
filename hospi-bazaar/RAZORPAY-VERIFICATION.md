# Razorpay checkout and refund verification

## Configure test webhooks

1. In the Razorpay Dashboard select Test Mode. Open Accounts & Settings → Website and app settings → Webhooks → Add New Webhook.
2. Use a public HTTPS endpoint ending in `/api/payments/webhook` on the backend. Razorpay cannot deliver to localhost. For local testing, use a temporary HTTPS tunnel restricted to this route and an isolated database.
3. Generate a random 32-byte secret in a password manager. Save the same value in the webhook Secret field and in the app's private `.env` as `RAZORPAY_WEBHOOK_SECRET`. Use a separate value from the API key secret. Keep test and live secrets separate.
4. Set `PAYMENT_MODE=razorpay` and use the matching test key pair. Restart the backend. The production configuration rejects test keys.
5. Enable `payment.captured`, `payment.failed`, `refund.created`, `refund.processed` and `refund.failed`. Save the active webhook.
6. Keep the raw JSON body intact through the proxy. The server verifies the signature before handling an event. Avoid recording credentials, signatures or full payloads in logs.

## Check delivery

Use a fresh sandbox order. Confirm that the Dashboard shows successful delivery to the endpoint and that Hospibazaar shows the same amount, one captured payment and one held payout. A checkout callback by itself does not prove webhook delivery. Repeat with a failed payment and verify that no payout is created.

After dispatch, open a buyer dispute. In Admin → Disputes, use **Check refund status** to import any existing Razorpay refunds. A processed partial refund must leave the dispute open and the payout held. Confirm the remaining amount before requesting the rest. The dispute should close and the payout should reverse only after the total processed amount equals the captured payment.

If Razorpay rejects a refund, check the Dashboard payment, available refund balance and previous refund attempts before retrying. A generic bad request does not establish the cause. After a timeout, reconcile first. The app preserves an outstanding request's idempotency key. Do not manually issue a second refund while the first is pending.

Review historical orders already marked refunded against provider totals before relying on those statuses. This change does not reopen previously closed disputes or reverse historical payouts automatically.

## Test evidence from 15 December 2026

The local working tree used an isolated MySQL 8.4 database and Razorpay test credentials. No live payments were made.

| Test payment | Provider outcome | Application outcome |
| --- | --- | --- |
| ₹53,760 | Processed refunds of ₹100, ₹100, ₹10,000 and ₹43,560 | Repeated partial events counted once. Final payment refunded, dispute resolved, order cancelled and payout reversed. |
| ₹62,160 | Captured in a separate standard checkout | Order paid, payout held. Left as a captured sandbox transaction. |
| ₹10,640 | One full refund processed | Cart checkout, supplier confirmation, payment verification, dispatch, dispute, refund and reconciliation passed. |

The ₹43,560 request first failed and then succeeded after the additional checkout. This is consistent with limited available test balance. Razorpay returned a generic rejection without confirming the cause. Signed replay used a temporary local secret. Actual Dashboard delivery still requires configuration and verification.

[Razorpay webhook setup](https://razorpay.com/docs/payments/dashboard/account-settings/webhooks/) · [Normal refunds](https://razorpay.com/docs/api/refunds/create-normal/)
