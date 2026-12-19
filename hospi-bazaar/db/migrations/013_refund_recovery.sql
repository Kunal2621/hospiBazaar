-- Recoverable per-payment refund tracking across partial failures, timeouts, and retries (HB-12).
ALTER TABLE refunds
  ADD COLUMN dispute_id BIGINT UNSIGNED NULL AFTER payment_id,
  ADD COLUMN failure_reason VARCHAR(500) NULL AFTER reason,
  ADD COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER processed_at,
  ADD KEY idx_refunds_payment_status (payment_id, status),
  ADD CONSTRAINT fk_refunds_dispute FOREIGN KEY (dispute_id) REFERENCES order_disputes (id);
