---
name: panel-ui
description: Change HospiBazaar React screens, navigation, responsive layout or cross-role dashboard behavior.
---

Start in `hospi-bazaar/client/src/`. Locate the route in App.jsx and the matching pages/*Dashboard.jsx. Check components/layouts.jsx for navigation and auth.jsx for session state.

- Public shopping uses Marketplace and ProductPage. Buyer and supplier RFQs have separate pages/hospital and pages/supplier implementations. Orders, Reports, Service and Negotiations live in pages/shared. Check the other role when changing shared state or labels.
- Reuse components/common.jsx and ui.jsx. Check styles/layout.css for shell overflow and styles/pages.css for page rules.
- api.js adds /api and the session token. Preserve ApiError fields and details. Handle empty, rejected and stale data. After a mutation, verify list, detail and dashboard counts agree.

Build with `npm --prefix client run build` from hospi-bazaar. Check the affected route at 390x844 and 1280x800, including keyboard access, overflow and refresh. Record any browser checks skipped.
