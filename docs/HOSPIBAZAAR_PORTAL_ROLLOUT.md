# HospiBazaar portal rollout

Run migrations from the app directory. The new order policy starts disabled. Existing orders retain their saved policy version even when the setting changes.

## Staging checks

1. Upgrade a copy of a representative test schema. Compare order totals, statuses, payments and payouts before and after the upgrade. Run migrations again and confirm there are no pending files.
2. Review listings marked for catalog confirmation. Suppliers should replace seeded counts and terms with real values, then submit their listing edits for approval. Seeded stock and production capacity are zero.
3. Enable the **new_order_policy** setting in a staging environment with authorized payment test credentials. Use synthetic hospital, supplier and admin accounts.
4. Check the last available unit with two hospitals, an abandoned payment, a part payment and a duplicate capture. The checkout holds units for up to 30 minutes while no payment is captured. A confirmed part payment keeps the units committed while the balance is resolved.
5. Verify the 24-hour window, a free cancellation, and a supplier cancellation after the window. Compare the hospital refund with captured payments and confirm that the supplier fee excludes freight. Verify an overdue dispatch opens an admin review without cancelling the order.
6. Verify dispatch credits a single net amount to the supplier wallet. Verify withdrawal approval, the bank-detail check and reference recording using synthetic values. Use a separate controlled refund test to verify provider status transitions.
7. Check the hospital signup, product GST breakdown, supplier catalog controls, and outside-equipment ticket queue in the portals. Confirm all ticket media is private and the visit is marked for on-site collection.

## Financial operations

- The wallet operations page gives admins withdrawal requests, outstanding penalties, overdue orders and cancellation refunds. Record bank references only after confirming a transfer or offline refund.
- If a refund submission times out, reconcile against the provider. A confirmed failure supports an explicit admin submission for the outstanding amount. An ambiguous outcome stays under review. The worker submits a queued refund once.
- Post-dispatch recovery after a supplier withdrawal is deferred. Use the existing dispute process for post-dispatch issues.

## Rollback

Disable **new_order_policy** to stop assigning it to new orders. Keep the migrations and application support in place while orders with the new policy still exist. Preserve wallet balances, held units, withdrawals, refunds and any provider references. Reconcile unclear provider or transfer outcomes before taking a further financial action.
