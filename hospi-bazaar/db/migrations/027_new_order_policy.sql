ALTER TABLE orders
  ADD COLUMN order_policy_version TINYINT UNSIGNED NOT NULL DEFAULT 1,
  ADD COLUMN promised_dispatch_days SMALLINT UNSIGNED NULL,
  ADD COLUMN fully_paid_at DATETIME(3) NULL,
  ADD COLUMN cancellation_closes_at DATETIME(3) NULL,
  ADD COLUMN dispatch_due_at DATETIME(3) NULL,
  ADD COLUMN work_notice_sent_at DATETIME NULL,
  ADD KEY idx_order_work_notice (order_policy_version, status, work_notice_sent_at, cancellation_closes_at),
  ADD KEY idx_order_dispatch_due (order_policy_version, status, dispatch_due_at);

ALTER TABLE order_items ADD COLUMN promised_dispatch_days SMALLINT UNSIGNED NULL;

INSERT INTO platform_settings (setting_key, setting_value, description)
VALUES ('new_order_policy', 'false', 'Use the 24-hour cancellation, stock hold and supplier wallet policy for newly placed orders');
