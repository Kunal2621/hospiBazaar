ALTER TABLE supplier_verification ADD COLUMN submitted_at DATETIME NULL;

UPDATE supplier_verification v JOIN suppliers s ON s.id = v.supplier_id
SET v.submitted_at = s.created_at, v.updated_at = v.updated_at
WHERE v.submitted_at IS NULL;
