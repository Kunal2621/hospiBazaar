-- Closed negotiations keep their history. Multiple NULL markers are permitted by MySQL.
-- Existing duplicate open threads cause this atomic ALTER to fail without changing data.
-- The index check also permits restart if the ALTER committed before its ledger entry.
SET @open_negotiation_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'negotiations'
      AND index_name = 'uq_negotiations_open_pair'
  ),
  'SELECT 1',
  'ALTER TABLE negotiations
     ADD COLUMN open_marker TINYINT GENERATED ALWAYS AS (IF(status = ''open'', 1, NULL)) VIRTUAL,
     ADD UNIQUE KEY uq_negotiations_open_pair (buyer_id, product_id, open_marker)'
);
PREPARE open_negotiation_stmt FROM @open_negotiation_ddl;
EXECUTE open_negotiation_stmt;
DEALLOCATE PREPARE open_negotiation_stmt;
