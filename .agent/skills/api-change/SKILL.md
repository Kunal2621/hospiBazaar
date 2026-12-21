---
name: api-change
description: Implement or review HospiBazaar Express routes, role permissions, request validation and private file access.
---

Work from `hospi-bazaar/server/src/`. Find the mount and middleware order in app.js, then the handler in routes/. Admin operations span admin.js, adminOps.js and adminUsers.js. Check jobs.js if state also changes on a timer.

1. Match middleware/auth.js and guards.js to the operation. Scope database reads and writes to the authenticated organization and resource owner. Test a second organization with the same role.
2. Follow utils/validation.js and errors.js. Check the caller in client/src/api.js and its page for error fields and status handling. Use parameterized queries and the same transaction connection for coupled writes.
3. For documents trace uploads, files, services/storage.js and services/fileAccess.js. Verify file contents and download authorization separately.
4. Add success and denial coverage under server/test. Check failed writes leave state unchanged. Follow [test setup](../../rules/testing.md) and consult [commerce cases](../../rules/commerce.md) for monetary changes.
