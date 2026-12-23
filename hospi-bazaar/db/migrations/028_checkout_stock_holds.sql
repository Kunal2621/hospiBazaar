ALTER TABLE orders ADD COLUMN stock_hold_until DATETIME(3) NULL,
  ADD KEY idx_stock_hold_expiry (status, stock_hold_until);
ALTER TABLE products ADD COLUMN stock_last_reminded_on DATE NULL;

CREATE TABLE order_stock_reservations (
  order_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  units INT UNSIGNED NOT NULL,
  capacity_type ENUM('stock','production') NOT NULL,
  state ENUM('held','allocated','released','dispatched') NOT NULL,
  PRIMARY KEY (order_id, product_id),
  CONSTRAINT fk_stock_hold_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_stock_hold_product FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
