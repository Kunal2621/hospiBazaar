ALTER TABLE uploaded_files ADD COLUMN hospital_evidence_for BIGINT UNSIGNED NULL;

CREATE TABLE IF NOT EXISTS hospital_verification_evidence (
  hospital_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  submitted_by BIGINT UNSIGNED NOT NULL,
  issuing_authority VARCHAR(150) NOT NULL,
  evidence_type ENUM('facility_licence','facility_registration','government_order') NOT NULL,
  expires_on DATE NULL,
  abdm_facility_id CHAR(12) NULL,
  certificate_url VARCHAR(100) NOT NULL,
  authorization_url VARCHAR(100) NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY idx_hve_certificate (certificate_url),
  KEY idx_hve_authorization (authorization_url),
  CONSTRAINT fk_hve_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals(id) ON DELETE CASCADE,
  CONSTRAINT fk_hve_submitter FOREIGN KEY (submitted_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
