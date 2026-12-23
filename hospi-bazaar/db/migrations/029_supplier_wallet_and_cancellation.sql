CREATE TABLE supplier_wallets (
  supplier_id BIGINT UNSIGNED PRIMARY KEY,
  balance_paise BIGINT NOT NULL DEFAULT 0,
  reserved_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_wallet_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE supplier_wallet_entries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  supplier_id BIGINT UNSIGNED NOT NULL,
  entry_type ENUM('dispatch_credit','cancellation_penalty','withdrawal','repayment','adjustment') NOT NULL,
  amount_paise BIGINT NOT NULL,
  event_key VARCHAR(100) NOT NULL,
  order_id BIGINT UNSIGNED NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wallet_event (event_key),
  KEY idx_wallet_entries_supplier (supplier_id, id),
  CONSTRAINT fk_wallet_entry_supplier FOREIGN KEY (supplier_id) REFERENCES supplier_wallets(supplier_id),
  CONSTRAINT fk_wallet_entry_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_wallet_entry_actor FOREIGN KEY (actor_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE supplier_withdrawals (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  supplier_id BIGINT UNSIGNED NOT NULL,
  requested_by BIGINT UNSIGNED NOT NULL,
  request_key CHAR(36) NOT NULL,
  amount_paise BIGINT UNSIGNED NOT NULL,
  status ENUM('requested','approved','paid','rejected','uncertain') NOT NULL DEFAULT 'requested',
  bank_reference VARCHAR(100) NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wallet_withdrawal_request (supplier_id, request_key),
  UNIQUE KEY uq_wallet_bank_reference (bank_reference),
  CONSTRAINT fk_withdrawal_supplier FOREIGN KEY (supplier_id) REFERENCES supplier_wallets(supplier_id),
  CONSTRAINT fk_withdrawal_actor FOREIGN KEY (requested_by) REFERENCES users(id),
  CONSTRAINT fk_withdrawal_admin FOREIGN KEY (reviewed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE supplier_penalties (
  order_id BIGINT UNSIGNED PRIMARY KEY,
  supplier_id BIGINT UNSIGNED NOT NULL,
  amount_paise BIGINT UNSIGNED NOT NULL,
  collected_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_penalty_supplier (supplier_id, order_id),
  CONSTRAINT fk_penalty_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_penalty_supplier FOREIGN KEY (supplier_id) REFERENCES supplier_wallets(supplier_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE order_cancellations (
  order_id BIGINT UNSIGNED PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  actor_side ENUM('hospital','supplier','admin') NOT NULL,
  reason VARCHAR(500) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cancel_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_cancel_actor FOREIGN KEY (actor_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE refunds ADD COLUMN cancellation_order_id BIGINT UNSIGNED NULL,
  ADD COLUMN cancellation_submission ENUM('queued','attempted','offline') NULL,
  ADD KEY idx_cancel_refunds (cancellation_order_id, cancellation_submission, status),
  ADD CONSTRAINT fk_refund_cancellation FOREIGN KEY (cancellation_order_id) REFERENCES order_cancellations(order_id);

CREATE TABLE overdue_order_reviews (
  order_id BIGINT UNSIGNED PRIMARY KEY,
  status ENUM('open','resolved') NOT NULL DEFAULT 'open',
  note VARCHAR(500) NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_overdue_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_overdue_admin FOREIGN KEY (reviewed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
