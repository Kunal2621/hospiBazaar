ALTER TABLE products
  ADD COLUMN stock_quantity INT UNSIGNED NULL,
  ADD COLUMN production_capacity INT UNSIGNED NULL,
  ADD COLUMN default_transport_percent DECIMAL(5,2) NULL;
