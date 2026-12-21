# HospiBazaar Task 02 validation and recovery report

Local frontend verification on Windows. The [field and action matrix](HB_TASK_02_FIELD_MATRIX.md) is the companion checklist. All transaction evidence below comes from synthetic browser requests intercepted locally. No live customer, gateway, email, server, load or database testing was performed.

## Coverage and scope

I compared the task attachment with the repository prompt, read repository guidance, the Task 01 report, its fixture and browser tests, and consulted the product and QA documents. I recorded git status and a SHA-256 baseline of 96 relevant working files, including untracked recovery files. The baseline was the dirty checkout. Saves checked for concurrent changes. I used the JSX inventory, App routes, wrappers, request builders, server validation and route handlers and actual rendered forms. The matrix lists 186 control occurrences and 278 action/read expressions. Those numbers are discovery counts. Repeated item rows, role variants and the shared reason dialog are described separately. There are no editable controls on several dashboard and detail routes beyond filters and actions.

|Panel|Control occurrences|Mapped to tested pure rule|Existing choices, file or special handling|Blocked edits|Special controls sampled in workflows|
|---|---:|---:|---:|---:|---:|
|Public and identity including account|76|61|15|0|15|
|Hospital|25|21|4|0|4|
|Supplier|35|27|8|0|8|
|Admin|31|25|6|0|6|
|Shared views across panels|19|15|4|0|4|
|Total|186|149|37|0|37|

The final column overlaps the special-control count. All 37 are cross-referenced by ID in the matrix. Zero discovered templates lack a rule or a workflow reference. The exact number of untested combinations is unknown because the matrix counts templates, not the combinations of records, roles, responses and viewports. They retain existing option or document semantics, with shared upload checks and workflow assertions where applicable. Rule mapping alone does not prove interactive coverage. The browser probes check selected displayed controls with multi-character replacement and blur, restore the original value and check invalid descriptions. The table does not count the probes as separate positive and negative tests of every rendering. Exhaustive coverage of every context remains unverified.

## Implementation and sources

* client/src/validation.js and components/ValidatedForm.jsx centralize comparison and feedback. Inputs retain their text. Errors follow React IDs across keyed rows. The form looks up nested server field names, focuses the first invalid element, summarizes multiple errors and blocks simultaneous submissions. Registration uses the existing wizard and separate active-step checks. The shared controls associate hints and errors, and the CSS adjusts narrow grids, dialogs and header wrapping.
* The matrix maps server/src/routes and utils/validation.js to each field. See also utils/contactGuard.js, specs.js and verification.js, upload middleware, storage and schema evidence. No browser import of server code. Registration phone and mobile use different rules. Bank number is 6–20 digits from the endpoint. PIN, IFSC, identifiers, references, Unicode names, plus emails and untrimmed passwords retain their own semantics. Login and current password do not use new-password complexity. Registration website is optional plain text. The client adds no new GST/PAN relationship, precision or account confirmation.
* Earlier browser acceptance of malformed text is different from a successful API submission. Malformed numbers, fractional integers and out-of-range values now show errors before submission instead of being stripped, partially parsed or clamped. The exact ranges and sources are in the matrix. A blank GST field still follows the existing zero coercion in products.js line 35, rfqs.js line 228 and adminOps.js line 100. An existing zero-month quote stays zero. No changes to tax, provider amounts, discounts, order caps or transitions.
* Quote valid_until compares YYYY-MM-DD with a conservative lower bound from the HTTP Date header. The server uses localTodayYmd in rfqs.js lines 244 and 283 and does not return its time zone. Dates earlier than the day at UTC−12 are already past in all zones. Without that header or near the boundary, the endpoint decides. The unit check straddles leap-day midnight at that offset. This cannot establish the production server's local midnight. Report ranges use local date strings and inclusive ordering.
* File checks use browser MIME, JPEG, PNG, WebP and PDF where permitted and the documented default of 10 MiB. Upload references remain opaque. Server signature, ownership, deployed size configuration and type policy stay authoritative. No extra extension rule or mandatory optional proof was introduced. If the deployed limit differs, retest both sides of that limit and expose it from the server. A failed replacement retains the prior file. Product image count and document choices use the existing UI.
* Plain numeric notation is intentionally narrower than arbitrary JavaScript Number conversions. Hexadecimal, binary and whitespace-only text are not treated as decimal amounts. Direct coercion by some endpoints could accept them. Existing numeric controls generally did not expose those forms. Verify any intended support for alternate numeric notation with the endpoint owner. No confirmed valid baseline submission failed the comparison below.

## Before and after

These three checks ran against the original frontend and again after the changes. The same local interceptor checks methods, paths, body keys and primitive types. No secrets are printed.

|ID|Request contract|Observed outcome in both runs|
|---|---|---|
|B1|POST /api/auth/forgot-password with email string including plus and subdomain|Generic reset confirmation|
|B2|POST /api/auth/login with email and exact generated password strings only|Hospital dashboard and synthetic organization visible|
|B3|POST /api/cart/checkout with four delivery strings including leading-zero PIN, false installation_required and numeric expected_total 112 rupees|Manual request acceptance visible|

Other workflows have post-change assertions and source comparisons. They do not have separate captured before/after payload pairs.

## Task 01 integration

|Gap|Current behavior and evidence|
|---|---|
|Request and file failures|api.js preserves status, normalized fields, details, safe reference IDs and retryAt. Malformed JSON, cancellation, network, timeout and HTTP errors are separate. lib.js exposes failure along with the old error string, cancels obsolete reads and pauses background refresh after failure. A.session, A.retry and S3–S4. S6 delayed the add-to-cart success while navigating to another product and verified that neither a redirect nor the original quantity followed. The API checks the pathname before delivering write success. The detail components also reset by pathname. Same-path changes and leaving then immediately returning to the original path are not covered by that test.|
|Session initialization and expiry|Transient failures retain the saved session and withhold the shell until verified. Confirmed authenticated 401 clears once. Prior-session results are ignored. Wrong credentials and permissions are separate. S1–S3, V2 and A.session.|
|Login return|SessionExpired passes a pathname only. Login rechecks the route and role. Unsafe or inaccessible paths fall back home. S1, S2 and E9 include traversal, encoded paths, external paths, fragments, token queries, unknown routes and role mismatch. No pending action resumes.|
|Errors in context|Detail 404 uses ResourceNotFound. Empty results, 403, conflicts and outages stay distinct. S4 checks 400, 403, 404, 409, 410, 413, 415, 422, 429, 500, 502, 503 and 504 on an order URL. V5 exercises nested errors. F1 preserves CART_PRICE_CHANGED. The Task 01 matched missing-product assertion previously expected a plain alert. It now requires the missing-record UI and retains URL and navigation checks.|
|Retry deadlines|A.retry checks seconds, canonical HTTP date, expired, zero, malformed and missing values. S4 observes the disabled state, timer removal and manual safe GET. No scheduled write replay. Failure metadata is available on writes, where the UI can show a wait message without an automatic retry.|
|Uncertain writes|F1–F3 and E3 count handler requests for checkout, payment initiation, simulated capture, payout and refund decision. A dropped payment response followed by a paid GET removes Pay. A failed confirmation holds sensitive controls, with review by explicit read or order link. Payout and dispute holds are keyed to the selected record. No real provider, refund settlement or webhook was exercised.|
|Accessibility and layout|See evidence below. Native zoom and accessibility-tree inspection are distinct checks. Spoken output remains unverified.|

## Reproduction

Run from hospi-bazaar in PowerShell with the previously available local playwright-core and installed Chrome and Edge. The harness starts a loopback client with env-file loading and backend proxy disabled, uses isolated synthetic sessions, and intercepts the browser requests. Do not point it at staging. Run suites sequentially.

```powershell
$env:NODE_PATH = Join-Path $env:TEMP 'hb01-browser\node_modules'
node --test client/tests/validation/validators.test.mjs
node client/tests/validation/browser.mjs
node client/tests/error-recovery/browser.mjs
node client/tests/validation/accessibility.mjs
$buildPath = Join-Path $env:TEMP ("hb02-build-"+[guid]::NewGuid())
npm.cmd --prefix client run build -- --outDir "$buildPath"
```

|Check|Result|
|---|---|
|Node validator, upload and API tests|100 passed, 0 failed. Includes 96 per-rule tests and four cross-rule, file and API tests.|
|Validation browser|Passed B1–B3 plus 42 workflow cases including the separate V3 and F3 variants. Five additional cases E14–E18 passed in a separate run with $env:HB_CASE='E1[4-8] ' before the same node command. That gives 47 distinct workflow cases plus three baseline comparisons. E12 verified export parameters and a simulated binary download. E13 checked both manual request status writes and the bounds of two stacked notices at 320×568.|
|Task 01 browser|PASS on the final application code. Includes nested wildcard routes, three panel denials, admin queues, missing product, boundary injection, status fixtures, timer, network and reflow checks.|
|Accessibility script|Passed in Chrome and Edge. Measurements below.|
|Build|Passed in 9.11 seconds. Output in %TEMP%/hb02-build-eb4337b1-59c1-4c2e-9a8a-5c645ae444aa. Vite warned that the external directory would not be emptied.|
|Workspace|git diff --check -- followed by the 43 changed client paths returned 0. Untracked additions checked separately for whitespace. git status --short retained the existing dirty working tree. No staging, commit, push or deployment.|

Earlier runs exposed narrow layout overflow in the wizard, modal and manual form, and a date error that could disappear after editing. The final checks for those cases passed after corrections. An edit-quote test omitted the three stored charge values and a transition test targeted toast copy instead of button names. I fixed the synthetic response and selectors and reran the cases. The browser test uses an in-memory Vite build to avoid repeated development server module loading.

## Browser evidence

* W1–W2 cover the two wizards, Back, dependent factory, sourcing and distributor branches, required terms, wrong type, upload and failed replacement. V1–V3 cover account changes, password reset, bad credentials and both invitation forms. V4–V7 cover marketplace, product, two RFQ sides, product create/edit and quick update.
* D1–D4 cover service, warranty, counteroffers, dispatch, offline receipt and order reasons. D5–D9 cover manual orders, settings, the two queues, moderation, suspension and RFQ acceptance. E1–E5 cover verification, membership, cart changes, simulated capture, upload state, specification rows, withdrawal and quote editing. E6–E11 add transitions, list actions, notifications, team actions, search history, safe returns, approvals and product states. E12 checks report presets and export. E13 checks manual transitions and stacked notices.
* E14 submits hospital verification and resubmission, supplier reapplication and verifier start. E15 confirms an explicit mocked POST to reconcile-refunds returns pending and tests opening a single unread notification. That POST is a user action, never an automatic recovery read. E16 injects a local stand-in before opening EMI, checks 11200 paise and the EMI option, drops the verification response and checks that a paid GET removes the payment prompt. No SDK or gateway was contacted. E17 covers both marketplace page buttons and seven admin filter groups. E18 exercises thirteen additional denied paths under doctor, catalog_manager and support profiles.
* S5 mounts reports under 13 synthetic roles. hospital_admin, purchase_manager, owner, operations, super_admin and support exercise date correction and empty results. The seven other role profiles see 403. This tests the report guard across these roles, not every possible permission on every route.
* Viewports were 320×568, 360×800, 390×844, 430×932, 768×1024, 1280×800, 1440×900 and 1920×1080. Automated measurements check the document and displayed dialog/form widths in the hospital wizard, hospital team and admin user dialogs, RFQ, quote, supplier product and manual order. The checks do not rule out every vertical clipping issue or every text overlap.
* The W2 extension tries invalid and valid uploads for all six supporting document types and verifies the final list after a type change. D3 adds an invoice copy. Choice cycling and toggles are listed by F number in the matrix. At 320×568 the two E13 toasts fit but temporarily cover part of the underlying manual-request row. They expire after 4.5 seconds. The narrow wizard and manual-order screenshots show vertically scrollable content.
* Chrome native 200% used a disposable browser profile. Recorded device pixel ratio 2, inner width 631, outer width 1280, visualViewport scale 1, scroll width 631. Edge at 100% gave 1, 1254, 1280, 1 and 1254 respectively. Tab reached Go to homepage. The browser accessibility tree exposed the invalid login email description and a live status region. Computed foreground/background ratios for the sampled error and button were 6.05 and 7.80 to one. Both browsers are Chromium. This is not a site-wide contrast or assistive technology certification.

Representative local screenshots in the Windows temporary directory can expire.

[admin-1280](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-admin-1280.png) · [admin-390](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-admin-390.png) · [chrome-zoom](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-chrome-zoom.png) · [manual-1280](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-manual-1280.png) · [manual-390](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-manual-390.png) · [msedge-zoom](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-msedge-zoom.png) · [product-1280](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-product-1280.png) · [product-390](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-product-390.png) · [quote-1280](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-quote-1280.png) · [quote-390](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-quote-390.png) · [rfq-1280](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-rfq-1280.png) · [rfq-390](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-rfq-390.png) · [team-1280](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-team-1280.png) · [team-390](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-team-390.png) · [toasts-320](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-toasts-320.png) · [wizard-1280](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-wizard-1280.png) · [wizard-390](file:///C:/Users/LENOVO/AppData/Local/Temp/HB02-wizard-390.png)

## Remaining verification and dependencies

* No live reader speech or second rendering engine was verified. With the isolated harness paused on the missing URL, start Windows Narrator with Ctrl+Windows+Enter. Tab to recovery and activate it. Enter an invalid login email and Tab away, then submit an invalid multi-field form. Confirm the label, hint and error are spoken once, focus moves to the first error and the summary is understandable. Repeat with session expiry, network loss and restoration, and a timed 429. Check that timers do not chatter. Repeat the same workflow in Firefox or WebKit with local interception when available.
* Browser-generated autofill, a real password manager, IME composition, all keyboard and touch combinations, every long translation, every possible document replacement and every role × action × viewport permutation were not independently proven. Native setters and multi-character browser input exercise value changes without certifying those tools. Retest with synthetic fixtures and monitor requests for zero invalid writes and one valid write.
* For /cart/checkout, /orders/:id/pay, /payments/verify, /admin/orders, /admin/payouts/:id/release and /admin/disputes/:id/resolve a missing response cannot prove settlement. The local pending guard and review state last only in the current client context. Cross-tab duplicates, reloads, stale status reads and provider settlement require authoritative server reconciliation and idempotency. Retest a committed transaction with a lost response followed by pending then final reads and check a single ledger effect. Do not replay a transaction to test recovery.
* A generic 409 may still depend on the server's public explanation and the existing list/detail review path. Test stock and verification changes with a second synthetic actor before any release. JSON shape checks do not establish full per-endpoint schemas. Server responses must avoid sensitive values in public error fields. Backend validation remains necessary for document content, access, availability, pricing, category membership and time-sensitive decisions.

## Changed files

Paths below are relative to hospi-bazaar. The list records 43 client files and two reports written during Task 02, including files that already contained uncommitted work.

- ../HB_TASK_02_FIELD_MATRIX.md
- ../HB_TASK_02_VALIDATION_REPORT.md
- client/src/App.jsx
- client/src/api.js
- client/src/auth.jsx
- client/src/components/ValidatedForm.jsx
- client/src/components/Wizard.jsx
- client/src/components/common.jsx
- client/src/components/errors/ReadError.jsx
- client/src/components/errors/useOutcome.jsx
- client/src/components/layouts.jsx
- client/src/components/ui.jsx
- client/src/lib.js
- client/src/main.jsx
- client/src/pages/Account.jsx
- client/src/pages/AdminDashboard.jsx
- client/src/pages/HospitalDashboard.jsx
- client/src/pages/Login.jsx
- client/src/pages/Marketplace.jsx
- client/src/pages/PasswordReset.jsx
- client/src/pages/ProductPage.jsx
- client/src/pages/RegisterHospital.jsx
- client/src/pages/RegisterSupplier.jsx
- client/src/pages/SupplierDashboard.jsx
- client/src/pages/VerifyEmail.jsx
- client/src/pages/admin/Admin.jsx
- client/src/pages/admin/Users.jsx
- client/src/pages/errors/ServiceUnavailable.jsx
- client/src/pages/errors/SessionExpired.jsx
- client/src/pages/hospital/Cart.jsx
- client/src/pages/hospital/Rfqs.jsx
- client/src/pages/hospital/Team.jsx
- client/src/pages/shared/Negotiations.jsx
- client/src/pages/shared/Orders.jsx
- client/src/pages/shared/Reports.jsx
- client/src/pages/shared/Service.jsx
- client/src/pages/supplier/Products.jsx
- client/src/pages/supplier/Rfqs.jsx
- client/src/styles/validation.css
- client/src/validation.js
- client/tests/error-recovery/browser.mjs
- client/tests/validation/accessibility.mjs
- client/tests/validation/browser.mjs
- client/tests/validation/local-client.mjs
- client/tests/validation/validators.test.mjs
