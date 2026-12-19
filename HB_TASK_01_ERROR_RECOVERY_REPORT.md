# HospiBazaar Task 01 • Error recovery

## Delivered

The wildcard now renders a branded 404 and preserves the address. Previously it replaced the URL with home. The broad admin resource matcher also sent unsupported names to supplier verification. Only the two supported queues now match, with the same type and role checks. Known protected routes still redirect guests to login and mismatched account types to their own dashboard. The former role-denial alert is now a 403 inside the existing shell.

Public and panel outlets have local render boundaries. A second boundary inside BrowserRouter covers the providers and standalone screens. Navigation resets failed boundaries without remounting healthy forms. The 500 view offers manual reload and a way home or back to the dashboard. No exception payload reaches the view. The connection banner announces offline and brief browser reconnection events without submitting or refreshing anything. Browser connectivity cannot confirm server availability.

## File inventory

Paths below are relative to hospi-bazaar/client.

| Change | Files |
| --- | --- |
| Integrated | src/App.jsx, src/main.jsx, src/components/layouts.jsx, src/pages/AdminDashboard.jsx |
| Added | src/components/errors/ErrorState.jsx, ErrorBoundary.jsx and ConnectionStatus.jsx in the same directory |
| Added | src/pages/errors/NotFound.jsx, SessionExpired.jsx and ServiceUnavailable.jsx in the same directory |
| Added | src/styles/errors.css |
| Added | tests/error-recovery/browser.mjs and fixture.jsx |
| Added at Git root | HB_TASK_01_ERROR_RECOVERY_REPORT.md |

Access denied and unexpected error presentations share ErrorState directly. Live integration covers route 404, role 403, rendering 500 and browser connectivity. The remaining states below are available to callers. There are no production demo routes.

## Integration notes for Codex

- ErrorState accepts a numeric statusCode, user-facing title and description, Lucide icon, genuine public referenceId, primaryAction and secondaryAction. Supply an internal to or a manual onClick alongside label. Use fullPage outside a shell, the default inside main, or compact alongside existing field errors. Compact leaves title and focus alone. Use custom copy without a code for empty sections. Never pass raw exceptions or untrusted diagnostics.
- Use compact 400, 410, 413, 415 and 422 where appropriate. Keep specific validation messages by the inputs. ResourceNotFound handles a missing record at a matched URL. ProductPage currently renders its own API alert. The shared useLoad hook reduces errors to strings. Preserve status and details in a future authorized change before mapping resource failures.
- SessionExpired handles 401 presentation only. Pass an internal pathname as returnTo. It forwards allowed paths through router state to login. In a separate auth change, distinguish confirmed session expiry from sign-in errors and connectivity failures, clear the expired session once, and let Login validate the destination again after authentication and enforce route guards. Existing Login redirects active users to homeFor and ignores return state. The current AuthProvider clears stored authentication on any initial profile request rejection, including network errors. This existing behavior can sign users out on offline refresh. No draft persistence across reloads was added.
- ServiceUnavailable supports 502, 503 with optional maintenanceMessage, 504, 429 and 409. Pass readOnly and onRetry only for safe GET reloads. For 409, let the user preserve edits and manually refresh to review. Never bind a mutation as a retry. For uncertain operations omit readOnly, set paymentPending for unresolved payments and pass a recoveryAction leading to the relevant status page. Confirm outcomes from the backend before offering another attempt.
- The API wrapper currently discards Retry-After. Preserve it in a future API change, parse valid seconds or HTTP dates once on receipt and pass retryAt as absolute epoch milliseconds. Omit it for invalid or absent values. The countdown enables manual retry at expiry and never calls it.
- React boundaries cover descendant render and lifecycle failures. Handle rejected promises and event-handler exceptions at their call sites. Failures before JavaScript loads, including an unavailable application host, require infrastructure support. Client 404 screens can arrive with HTTP 200 from SPA fallback hosting. No server response codes or deployment settings changed.

## Verification

Local Chrome, Vite development server on loopback with API proxy disabled, React StrictMode and synthetic profiles. Playwright Core was installed in the OS temporary directory only. The harness intercepts API calls, blocks external requests and rejects writes. Crash injection and fixture rendering happen only in tests. No staging or real transaction checks were performed. The final run exited successfully. Earlier runs hit a cold-start timeout, expected offline browser errors, and a viewport reset that left desktop navigation offscreen in the harness. The suite now waits for startup and network idle, scopes expected failures and restores the desktop viewport after emulation.

| Test ID | Scenario | Expected result | Actual result | Status | Notes |
| --- | --- | --- | --- | --- | --- |
| 01 | Unknown public URLs | Retain URL and show 404 | Both links kept address and focused heading | PASS | /unknown-page and /invalid-link |
| 02 | Unknown hospital URL | 404 | Correct screen | PASS | Also checked excess order segments |
| 03 | Unknown supplier URL | 404 | Correct screen | PASS | Guest and signed in |
| 04 | Unknown admin URL | No queue redirect | Address unchanged | PASS | Guest and verifier |
| 05 | Marketplace | Catalog opens | Marketplace heading visible | PASS | Also checked extra product segments |
| 06 | Login | Sign-in form | Input usable | PASS | No submission |
| 07 | Registration | Both forms accessible | Both routes showed headings | PASS | No registration |
| 08 | Hospital | Dashboard | Hospital name visible | PASS | Doctor |
| 09 | Supplier | Dashboard | Company name visible | PASS | Sales |
| 10 | Admin | Dashboard | Overview visible | PASS | Verifier |
| 11 | Verification queues | Both valid | Both headings visible | PASS | Suppliers and hospitals |
| 12 | Authorization | Deny restricted role, preserve redirects | Three 403 views, guest login and cross-type redirect | PASS | Team, reports, users |
| 13 | Session expired | Sign-in with safe return state | Internal path retained, unsafe paths discarded | PASS | Fixture only |
| 14 | Offline | Single banner | One offline region | PASS | Chrome offline mode |
| 15 | Reconnect | Brief feedback and retained input | Banner cleared and draft remained | PASS | No server claim |
| 16 | Rendering failure | Keep shell and recover | Admin fallback then supplier queue | PASS | Injected throw, diagnostic absent in page |
| 17 | Read timeout | Wait for manual retry | Callback ran only on click | PASS | 504 fixture |
| 18 | Rate limit | Conditional timer | Disabled then enabled, absent without deadline | PASS | 429 fixture |
| 19 | History | Back and forward work | Marketplace and 404 restored | PASS | Browser history |
| 20 | Direct refresh | Same URL | 404 persisted | PASS | Vite fallback |
| 21 | Keyboard | Logical focus and navigation | Heading then home then marketplace, Enter navigated | PASS | Public 404 |
| 22 | Responsive | Fit all sizes | Layout checks passed | PASS | Details below |
| 23 | Long text | Wrap | Unbroken 350-character text fit | PASS | Compact 422 |
| 24 | Missing resource | Distinct from route miss | Product alert and separate resource fixture | PASS | Mock HTTP 404 |
| 25 | Financial safety | No automatic writes or retry | No write requests or mutation retry buttons | PASS | Simulated uncertainty only |
| 26 | Blank screens | Visible content | Expected headings or error content rendered | PASS | Tested routes only |
| 27 | Console | No unexpected errors | Clean outside expected failures | PASS | Excludes injected crash window, 404 console messages and disconnected requests during offline simulation |
| 28 | Navigation | Recovery links work | Dashboard, marketplace and sidebar worked | PASS | Sampled routes |
| 29 | Dashboard recovery | Correct home by type | Each type reached own dashboard | PASS | From 403 and 404 |
| 30 | StrictMode | No duplicate banner or automatic callback | Single region and manual actions | PASS | Development React |
| 31 | Conflict | Explicit review | Manual refresh callback | PASS | 409 fixture |
| 32 | Service failures | Custom maintenance and upstream copy | 502 and 503 rendered | PASS | Fixture |
| 33 | Native browser zoom and assistive technology | Manual review | No physical zoom or screen reader session | NOT VERIFIED | Emulated reflow covered separately |

## Layout and accessibility

Tested 320 × 568, 360 × 800, 390 × 844, 430 × 932, 768 × 1024, 1280 × 800, 1440 × 900 and 1920 × 1080 for public 404, the three panel denials and long inline copy. The suite checks document width, content bounds and button hit targets after sidebar transitions. A 640 × 400 CSS viewport with device scale factor 2 approximates 200% reflow on 1280 × 800. The initial heading height check detected a two-pixel discrepancy and the heading line height was increased. Headings have associated descriptions. Decorative icons are hidden and interactive controls retain focus indicators. Screen reader output, comprehensive contrast auditing and other browsers remain unverified.

## Build and scope

The frontend production build passed with npm.cmd --prefix client run build from hospi-bazaar. Windows sandbox restrictions initially blocked Vite configuration resolution. The successful build ran with expanded access. No project dependencies, backend, data, payments, auth implementation, deployment configuration or existing reports changed in this task. Git diff whitespace checks passed on the integration files. Existing working-tree edits and staging were retained. No commit, push or deployment.

## Reproduction

1. From hospi-bazaar run npm.cmd --prefix client run build. With Chrome installed and playwright-core available through Node resolution, run node client/tests/error-recovery/browser.mjs. On this machine set $env:NODE_PATH = Join-Path $env:TEMP 'hb01-browser\node_modules' in PowerShell first. The harness starts and closes its own local server. Screenshots use HB01- prefixes in TEMP.
2. For interactive review in an isolated frontend, open /unknown-page, reload, Tab twice and press Enter. Navigate back and forward. Repeat with /hospital/orders/invalid/extra-path and /products/not-a-route/extra-path. At 200% browser zoom check wrapping and keyboard focus.
3. Using isolated test profiles, check a doctor at /hospital/team, sales at /supplier/reports and verifier at /admin/users. Confirm dashboard navigation and that the two verification queues still work for the verifier. Check /admin/unknown-page stays at that URL.
4. Type a draft on login, switch browser networking offline and online without refreshing, and verify the draft remains. Use the automated harness for simulated failures. Do not submit commercial actions.
