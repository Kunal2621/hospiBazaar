---
name: verify-qa
description: Reproduce HospiBazaar HB issues, update QA evidence or assess pilot readiness.
---

At Git root, search HOSPIBAZAAR_QA_AND_BUG_REPORT.md for the issue ID or panel. Use HOSPI_BAZAAR_v1.md for acceptance behavior when available. These documents may be local only. Older audits supply history. Confirm the current implementation and flag conflicting requirements.

1. Capture role, preconditions, minimal steps, expected and observed behavior. Use synthetic data. Omit tokens, real identities and private document URLs.
2. Trace the action across UI, route, persisted state and affected counterpart. Example for RFQs: after one supplier quotes, check another eligible supplier's pending count before expiry.
3. Select [local checks](../../rules/testing.md) for the change. Separate automated, browser, gateway sandbox and owner-dependent results. Record the tested build or working tree, viewport or DB engine where relevant.
4. When updating the report, retain HB identifiers and prior evidence dates. Include steps, result, outstanding work and impact on pilot readiness. Keep open decisions visible until verified.
