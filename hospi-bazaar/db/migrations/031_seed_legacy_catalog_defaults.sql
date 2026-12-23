ALTER TABLE products ADD COLUMN catalog_defaults_need_review TINYINT(1) NOT NULL DEFAULT 0;

UPDATE products
   SET catalog_defaults_need_review = 1,
       stock_quantity = COALESCE(stock_quantity, 0),
       production_capacity = CASE WHEN stock_status = 'made_to_order' THEN COALESCE(production_capacity, 0) ELSE production_capacity END,
       default_transport_percent = COALESCE(default_transport_percent, 0),
       lead_time_days = COALESCE(lead_time_days, 7),
       warranty_months = COALESCE(warranty_months, 12)
 WHERE stock_quantity IS NULL OR default_transport_percent IS NULL OR lead_time_days IS NULL OR warranty_months IS NULL
    OR (stock_status = 'made_to_order' AND production_capacity IS NULL);
