# Commerce regression cases

Paths below start at `hospi-bazaar/server/src/`. Check current settings and requirements before changing these defaults.

- Compare products and negotiations routes. The per-unit price must exceed negotiation_min_unit_price. Test INR 5,000 and 5,001 at defaults.
- Trace cart, rfqs and orders together. Test online_order_cap at INR 500,000 and one rupee above. Include a multi-supplier cart, manual response (202) and stale price (409 CART_PRICE_CHANGED). Reuse services/money.js for line rounding and GST. Check gateway units at the conversion boundary.
- Trace routes/payments.js and adminOps.js through services/payments.js. Preserve raw webhook bytes in app.js. Exercise duplicate and late events, conflicting payment IDs and a timeout followed by reconciliation. Reuse the refund idempotency key and check provider state before retrying.
- A requested refund leaves payment captured, dispute open and payout held. Check processed and failed outcomes independently. Keep offline refunds separate. Verify persisted state as well as the response.

Use commerce and checkout_payments_uploads tests with [isolated fixtures](testing.md). Mock evidence alone cannot establish provider behavior.
