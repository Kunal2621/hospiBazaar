ALTER TABLE uploaded_files ADD COLUMN service_media_for BIGINT UNSIGNED NULL;

ALTER TABLE service_requests
  ADD COLUMN purchased_month TINYINT UNSIGNED NULL,
  ADD COLUMN purchased_year SMALLINT UNSIGNED NULL,
  ADD COLUMN visit_fee_paise INT UNSIGNED NULL,
  ADD COLUMN visit_fee_acknowledged_at DATETIME NULL,
  ADD COLUMN visit_fee_terms VARCHAR(500) NULL,
  ADD COLUMN submission_key CHAR(36) NULL,
  ADD UNIQUE KEY uq_service_submission (raised_by, submission_key);

CREATE TABLE service_request_media (
  service_request_id BIGINT UNSIGNED NOT NULL,
  stored_name VARCHAR(100) NOT NULL,
  PRIMARY KEY (service_request_id, stored_name),
  UNIQUE KEY uq_service_media_file (stored_name),
  CONSTRAINT fk_service_media_ticket FOREIGN KEY (service_request_id) REFERENCES service_requests (id) ON DELETE CASCADE,
  CONSTRAINT fk_service_media_upload FOREIGN KEY (stored_name) REFERENCES uploaded_files (stored_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
