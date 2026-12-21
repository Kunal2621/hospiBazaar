CREATE TABLE transport_threads (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  hospital_id BIGINT UNSIGNED NOT NULL,
  supplier_id BIGINT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  items JSON NOT NULL,
  destination JSON NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_transport_hospital (hospital_id, id),
  KEY idx_transport_supplier (supplier_id, id),
  FOREIGN KEY (hospital_id) REFERENCES hospitals (id),
  FOREIGN KEY (supplier_id) REFERENCES suppliers (id),
  FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE transport_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  thread_id BIGINT UNSIGNED NOT NULL,
  author_id BIGINT UNSIGNED NOT NULL,
  client_id VARCHAR(64) NOT NULL,
  body VARCHAR(3000) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_transport_client_message (thread_id, author_id, client_id),
  KEY idx_transport_message_page (thread_id, id),
  FOREIGN KEY (thread_id) REFERENCES transport_threads (id),
  FOREIGN KEY (author_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE transport_quotes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  thread_id BIGINT UNSIGNED NOT NULL,
  version INT UNSIGNED NOT NULL,
  amount_paise BIGINT UNSIGNED NOT NULL,
  proposed_by BIGINT UNSIGNED NOT NULL,
  accepted_by BIGINT UNSIGNED NULL,
  accepted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_transport_quote_version (thread_id, version),
  FOREIGN KEY (thread_id) REFERENCES transport_threads (id),
  FOREIGN KEY (proposed_by) REFERENCES users (id),
  FOREIGN KEY (accepted_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE orders
  ADD COLUMN transport_quote_id BIGINT UNSIGNED NULL,
  ADD CONSTRAINT fk_order_transport_quote FOREIGN KEY (transport_quote_id) REFERENCES transport_quotes (id);
