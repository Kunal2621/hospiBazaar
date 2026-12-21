ALTER TABLE service_requests
  MODIFY COLUMN supplier_id BIGINT UNSIGNED NULL,
  ADD COLUMN external_equipment_name VARCHAR(250) NULL,
  ADD COLUMN equipment_photo_name VARCHAR(255) NULL,
  ADD UNIQUE KEY uq_sr_equipment_photo (equipment_photo_name);
