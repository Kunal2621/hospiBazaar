# Local verification

Run from `hospi-bazaar/` in a dedicated shell. Dependencies belong to three separate npm packages here, in client and in server. Check the relevant package.json and installed dependencies first.

The test runner sets NODE_ENV=test but inherits database settings. Both migration and server code load the app's .env. Confirm a local test instance, test credentials, local SMTP sink and mock payment configuration before writing. Use a new disposable schema. Example for a local instance on port 3306 in PowerShell:

```powershell
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '3306'
$env:DB_NAME = 'hb_' + [guid]::NewGuid().ToString('N') + '_test'
npm run db:migrate
if ($LASTEXITCODE -eq 0) { npm --prefix server test }
```

Record the schema name for cleanup. Close the dedicated shell afterward. Avoid dropping an existing database. Even db:status can create the schema and migration ledger.

For a focused run on an isolated migrated schema, set `$env:NODE_ENV = 'test'` and run `node --test --test-concurrency=1 server/test/commerce.test.js` or the relevant file. Check fixture dependencies if running alone. The full runner executes api and commerce first, then the remaining suites serially.

Client checks use `npm --prefix client run build`. For interactive QA start `npm --prefix server run dev` and `npm --prefix client run dev` in separate shells with the intended local settings. Keep demo data separate from test fixtures.
