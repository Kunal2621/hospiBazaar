ALTER TABLE orders
  ADD COLUMN dispatch_payout_policy TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN order_platform_fee_rate DECIMAL(5,2) NULL;

ALTER TABLE deliveries
  ADD COLUMN dispatch_evidence_url VARCHAR(255) NULL,
  ADD COLUMN dispatch_verified_at DATETIME NULL,
  ADD COLUMN dispatch_verified_by BIGINT UNSIGNED NULL,
  ADD COLUMN bank_credit_target_on DATE NULL,
  ADD CONSTRAINT fk_dispatch_verifier FOREIGN KEY (dispatch_verified_by) REFERENCES users (id);

CREATE TABLE payout_instalments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payout_id BIGINT UNSIGNED NOT NULL,
  instalment_no TINYINT UNSIGNED NOT NULL,
  amount_paise BIGINT UNSIGNED NOT NULL,
  bank_reference VARCHAR(100) NULL,
  submitted_at DATETIME NULL,
  credited_at DATETIME NULL,
  UNIQUE KEY uq_payout_instalment (payout_id, instalment_no),
  UNIQUE KEY uq_payout_bank_reference (bank_reference),
  FOREIGN KEY (payout_id) REFERENCES supplier_payouts (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE order_items ADD COLUMN purchased_specifications JSON NULL;

ALTER TABLE order_disputes
  ADD COLUMN quality_order_item_id BIGINT UNSIGNED NULL,
  ADD COLUMN promised_specification VARCHAR(500) NULL,
  ADD COLUMN quality_evidence_url VARCHAR(255) NULL,
  ADD CONSTRAINT fk_dispute_quality_item FOREIGN KEY (quality_order_item_id) REFERENCES order_items (id);

INSERT INTO platform_settings (setting_key, setting_value, description) VALUES
  ('dispatch_payout_policy', 'false', 'Enable two dispatch-based payout instalments for new orders.'),
  ('checkout_freight_required', 'false', 'Require accepted freight for all cart checkout API callers.'),
  ('payout_bank_holidays', '[]', 'Bank holidays as YYYY-MM-DD dates in a JSON array.'),
  ('quality_claim_days_after_completion', '0', 'Days after order completion in which affected new orders accept a quality claim.');
