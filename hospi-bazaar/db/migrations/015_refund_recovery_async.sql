-- Asynchronous refund lifecycle, idempotency keys, and Razorpay vs offline channel separation (HB-12).
ALTER TABLE refunds
  ADD COLUMN refund_channel ENUM('razorpay','offline') NOT NULL DEFAULT 'razorpay' AFTER dispute_id,
  ADD COLUMN idempotency_key VARCHAR(64) NULL AFTER razorpay_refund_id,
  ADD COLUMN gateway_status VARCHAR(40) NULL AFTER status,
  ADD COLUMN gateway_payload JSON NULL AFTER failure_reason,
  ADD UNIQUE KEY uq_refunds_idempotency (idempotency_key);
