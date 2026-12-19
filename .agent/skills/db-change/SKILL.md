---
name: db-change
description: Add or verify HospiBazaar SQL migrations, data backfills and schema upgrades.
---

From `hospi-bazaar/`, inspect db/migrate.js and list db/migrations including untracked work. Search for the affected table across later ALTER statements, server consumers and test fixtures.

- Append the next zero-padded SQL filename in lexical order. The ledger schema_migrations tracks filenames. Preserve migrations already applied to shared databases.
- Plan for existing rows and partial execution. MySQL DDL may commit before the ledger entry. Check nulls, defaults, duplicate keys and required backfills before adding constraints.
- Follow [isolated test setup](../../rules/testing.md). Verify a new schema and a separate upgrade from the previous version with representative rows. Check row preservation, constraints, a second migration run with nothing pending and the affected server tests.
- Report engine and version. Keep MariaDB and MySQL results distinct. If an upgrade fixture is unavailable, record that gap.
