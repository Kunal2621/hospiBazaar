# HospiBazaar • mobile Stitch design handoff

**Design brief for two apps • Web dev 7009af1 • Mobile scaffold 2fa77c5 • Proposed scope for review**

## Start on the second computer

Attach both existing checkouts to the same Codex project. Make the web repository primary. Read its AGENTS.md and docs/mobile/README.md, the mobile README, this brief and the relevant rows in [the web control index](web-controls.md). Check both branches and local changes. If dev advanced, compare changed screens, dialogs, validations and permissions before drawing. Use the [web Stitch project](https://stitch.google.com/projects/11322645340246779744) as visual reference. Create one separate **HospiBazaar Mobile** project with Foundation, Hospital, Supplier and Review sections. If the tool cannot create sections use those prefixes in frame names. Keep the app designs independently navigable.

### Paste into Codex on the design computer

> Work only on HospiBazaar mobile design. Read the attached blueprint and control index, both repository READMEs where present, the web AGENTS.md, docs/mobile/README.md, delivery.psv, hospital.psv and supplier.psv. Verify current dev changes against 7009af1. Use the current web forms, server permissions and returned actions for behavior. Report conflicts before inventing a control. Check the private Mobile Tickets queue and dependencies if connected. Keep ticket updates supervised. If unavailable, use this as a design brief and report status locally. Start with the role map, routes and Foundation frames. Create new mobile frames in Stitch if connected, otherwise give me the exact prompt for the current batch. Return the frame links, omissions and review checklist after each batch. Preserve existing web designs. Stop at design handoff. No development, deployment or real data.

## What belongs on a phone

Design all 25 Hospital and 21 Supplier feature groups, plus current web changes. Keep routine work reachable in-app. The tiers below describe **prominence and proposed release priority**. The existing parity requirement still applies until the owner approves a reduced release. A feature may require several frames.

| Priority | Hospital | Supplier | Why and fallback |
|---|---|---|---|
| Daily • visible | Browse and search, favourites, product detail, compare, quotes, chat, freight, cart, checkout, orders, payment, receipt, service, notifications | Requests, quote or revise, offers, freight, orders, dispatch, delivery, stock, service, alerts | Home shows at most three urgent tasks. Everything else has a stable destination. No desktop handoff mid-transaction. |
| Essential • contextual | Registration, access recovery, verification, warranty, quality evidence, cancellation, refunds, invoice, staff invitations, summary reports | Registration, verification, product setup, media, wallet, withdrawal, invoice, reports | Open when needed from a record or More. Keep these fully designed. |
| Optional later • decision requested | Dense full comparison matrix, advanced report drill-down and Excel export, infrequent staff permission changes | Long catalogue specification editor, full report breakdown and Excel export | Keep compact comparisons, staff lookup and invitations, quick price/stock, report totals and product visibility native. If deferred, show **Open full report on web**, **Manage roles on web** or **Edit all specifications on web** only where the web route exists. Open authenticated browser, preserve app state, refresh on return. Keep the complete native designs in a Later section for reuse. |
| Web only by existing scope | Marketing landing page, portal chooser, admin console and EMI checkout | Admin queues, catalogue approval, payout approval, platform controls | App identity replaces the portal chooser. Admin decisions surface as read-only status and eligible next steps. No individual buyer app or new push service. |

**Recommendation** — reduce clutter through placement first. Keep core flows available for a hospital on a ward and a supplier at a warehouse. Prototype long forms before deciding on deferral. A reduced pilot would require an explicit change to the parity decision. Account removal remains a policy/API decision. Reserve a Security row in review frames only.

## Web review and changes to the old plan

**Evidence at 7009af1.** Source review indexed 69 route patterns including the catch-all and 1,015 JSX controls and field helper occurrences. Chrome opened each pattern at 390 × 844 and 1280 × 800 using a local in-memory client, synthetic sessions and simulated unavailable business reads. All 138 samples displayed text without document-level horizontal overflow. This checks shell and recovery layout. Populated records, overlays, every role combination, touch gestures and live provider outcomes still need interactive review. See the route observations at the end of the control index.

The existing favourites and report browser checks passed. Two verification scripts timed out on older selectors. The hospital test expects ABDM Facility ID, absent in the current evidence form. Supplier verification uses a labelled region for Verification status and an H1 of Supplier Verification. Focused synthetic checks confirmed hospital evidence submission through Under review, the supplier restriction and access to Products after a verified reload. Live approval streaming and the full admin verification sequence remain unverified here. H01 in the older backlog includes PAN and GSTIN. Current hospital signup omits both. Keep them in supplier signup.

Use [control index](web-controls.md) for exact source locations, conditional controls, field rules and event bindings. Each route appears first, followed by files. Read the enclosing component for computed options and repeated controls. The app should retain outcomes while moving desktop tables into lists, drawers into sheets and row actions into details.

| Source in client/src/pages unless noted | Finding | Design consequence |
|---|---|---|
| Registration, RegisterHospital, RegisterSupplier, PasswordReset, VerifyEmail, Account | Three hospital steps, four supplier steps, separate personal and organization data | Retain all fields, role-specific evidence and deep-link recovery. Account and facility verification are separate. |
| components/layouts, HospitalDashboard, SupplierDashboard | Desktop sidebar and top actions repeat destinations. Supplier access depends on verification. | One tab per destination, one action per task. Keep supplier verification ahead of tabs. |
| Marketplace, ProductPage, hospital/CompareProducts, Favorites | Up to three same-subcategory products. Comparison includes freight against a destination. | Add HX1 and HX2 to H05–07. Preserve personal saves and return scroll. |
| hospital/Cart, shared/Transport | Old H13 assumes multi-supplier checkout. Current cart selects one supplier, checks freight and expected total. | Replace H13 design with H13a–c. Add X1–3. Other suppliers stay in cart. |
| hospital/Rfqs, supplier/Rfqs, shared/Negotiations | Quotation, negotiated price and transport are separate interactions | Show record type and unique reference in every message, badge and link. A freight acceptance never accepts a product offer. |
| shared/Orders, shared/useCheckout, server/src/routes/orders.js | Confirmation, cancellation, dispatch evidence, quality window and refund states depend on order policy | Use returned action list. Draw both legacy dispute and item-specific quality flows. Keep pending money separate from processed money. |
| shared/Service | External equipment has a fee review and admin handling | Include H21b and H21c. Supplier sees assigned platform cases only. |
| supplier/Products, shared/Wallet, Reports | Production capacity, transport percentage, wallet balances and withdrawal are beyond the older summary | Include S07b, S10, SX1–2. Keep wallet operations distinct from order settlement. |
| AdminDashboard, admin/*, shared admin variants | Verification, orders, disputes, wallet, catalogue, settings, reporting, staff and audit tools are web operations | Reference resulting statuses in the two apps. Omit administrator controls. |

## Navigation and roles • HB-ARC-01 to 03 and HB-DES-01

| Position | Hospital | Supplier |
|---|---|---|
| 1 Home | H03 • verification, tasks, saved items, service shortcut | S05 • quotes due, dispatch queue, service, quick stock |
| 2 | Browse H05 • search, compare, favourites | Products S06 • search, stock and catalogue |
| 3 RFQs | H09 • requests, quotations, offers and freight shortcuts for buyers | S11 • incoming requests, offers and freight |
| 4 Orders | H14 • purchases and receipts | S14 • confirmation and fulfilment |
| 5 More | M1 • verification, favourites, offers, freight, warranties, service, team, reports, account | M2 • verification, offers, freight, warranties, service, wallet, reports, account |

Bell opens A8 from Home. Hospital cart lives in Home, Browse and product headers for buyers. Keep tabs on roots. Details, editors and checkout use Back and a bottom action region. Returning restores active tab, query, page, draft and scroll anchor. Reselect active tab to return to root then scroll to top. Link to a record → restore session → check app, organization, role and supplier lock → destination or A9. On cold start Back goes to its parent list. Keep both apps' sign-in states independent.

| Actor | Visible differences |
|---|---|
| Hospital admin | Buyer actions plus evidence, reports and Team. Own row protected. |
| Purchase manager | Buyer actions, evidence and reports. Hide Team. |
| Purchase executive | Buyer actions. Show verification status and contact-admin guidance when evidence is required. |
| Biomedical engineer | Browse, save, RFQ and order reading, eligible delivery/installation confirmations and disputes, warranty/service. Hide buying controls. |
| Doctor | Browsing, personal saves, permitted read views and service. Suppress spending, receipt confirmation and staff management. |
| Supplier owner / operations | Verified business workspace and reports. Surface workload by role. |
| Supplier sales / service | Hide reports. Prioritize quotes for sales and assigned cases for service. Retain other server-permitted work. |
| Pending, rejected, suspended or wrong app | Verification and account recovery only where allowed. Suspended or unauthorized accounts get a safe exit. Recheck access on resume. |

Hospital buyers are admin, manager and executive. Verification gates award and order placement. RFQ creation and eligible negotiation can precede verification. Permission checks apply to shortcuts, record actions and incoming links. Use the server's actual permissions for sensitive actions such as withdrawals. Missing permission hides the action. Temporary invalid state disables it with a reason. Separate role hints from authorization.

## Visual specification • HB-DES-02

Create 390 × 844 reference frames in logical units. Repeat critical flows at 320 and 430 wide, 768 tablet, landscape keyboard and 200% type. Insets come from the device. Use a light clinical canvas, the repository logo at natural ratio and actual equipment imagery where relevant. Use Poppins throughout. No arbitrary gradients, generic hospital illustrations, promotional carousel or dashboard chart wall.

| Element | Specification |
|---|---|
| Color | Official orange #FF7A00 for fills and current indicators. Use #171717 on orange (about 6.8:1). Official charcoal #4A4A4A for body and inactive icons. Titles #171717, secondary #59616D, canvas #F6F7F9, surface #FFFFFF, divider #E1E5EA, input outline #747B84. Use #994100 for small orange text on white. White on brand orange is about 2.6:1. |
| Status | Success #166534 on #DCFCE7, pending #854D0E on #FEF3C7, issue #B42318 on #FEE4E2, information #1E40AF on #DBEAFE. Include icon and plain-language text. Amounts always include ₹ and Indian grouping. Date example 17 Jan 2027, 4:30 pm IST. |
| Type | Page 22/30 semibold, section 18/26 semibold, money 20/28 semibold, body/input 16/24 regular, button 16/22 semibold, label 14/20 medium, metadata 13/18 regular, tab 12/16 medium. Text grows and wraps. Never truncate monetary totals, deadlines or errors. |
| Geometry | 4-unit grid. Page inset 16, 12 at 320, 24 on tablet. Sections 24 apart, card padding 16, gaps 12, label gap 6. Cards radius 14 with hairline border, fields/buttons radius 10, sheets radius 20 at top. One surface layer per task. |
| Shell | Safe top → 56 header with 48 back target left, title then up to two 48 actions right → flexible body → 64 tab bar plus safe bottom OR action tray with 12 vertical padding. Five equal tab columns, 24 outline icons, text, active underline and weight. At large type adapt to accessible navigation list if labels collide. |
| Actions | Minimum interactive area 48 × 48, icons 20–24. Primary full-width 52 high minimum, secondary outlined, tertiary text. Red destructive actions in a separate confirmation. Busy label plus spinner, prevent duplicate taps. Keep a visible focus ring. |
| Lists | One vertical scroll. Sticky search/filter row under header. Cards use 72 square thumbnail if useful, title and ID left, status right, next action and time below. Whole card opens details. Independent favourite/menu buttons have their own labels. Footer Previous, page x of y, Next. Pull to refresh reads. Keep loaded rows during background refresh, mark stale. |
| Forms | One column, permanent labels, required marker and optional labels, 52 minimum fields, 112 multiline. Correct keyboard and Next/Done. Scroll first invalid field above keyboard with inline error. Bottom tray rises above keyboard. Preserve safe draft on Back, confirm Discard or Keep editing when leaving. Never retain passwords locally. |
| Sheets and media | Close at top right, header fixed, scroll body, Apply/Save anchored. Back or Cancel restores prior selection. Full-screen for long forms. File button opens Camera, Gallery or Files as supported. Show permission denial, type/size error, uploading, preview, remove/replace, retry upload. Distinguish public product media from private evidence. |
| Details | Header stays visible. Scroll summary → status/timeline → line items → amounts → supporting files → history. One primary next action at bottom. Secondary actions in body or labelled overflow. Comparison alone may scroll sideways with pinned attribute labels and next-column cue. Chat scrolls vertically above composer. |
| Tablet and load | At 768+ use 320 list and flexible detail where space permits. Center forms to max 560. Stack above 200% text as needed. Use thumbnails, paged lists, collapsed specs and tap-to-load files/charts. Load active tab first. Keep sheets inside safe areas. No autoplay. |

Reference checks — [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [Android touch targets](https://developer.android.com/guide/topics/ui/accessibility/apps), [Apple tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars). Verify contrast, focus and reading order on exports and again on devices.

## Screen-by-screen drawing instructions

IDs are frame keys. H01 maps to HB-HOS-01-D, S01 to HB-SUP-01-D and so on. Suffixes split one ticket into separate screens. A, M, X, HX and SX keys are shared or additional design frames, not new tracker IDs. Duplicate shared frames for each app with its own label and return destination. Read each row left to right as **top → scroll body → bottom/actions**. Use shell rules above unless overridden. Each named sheet, confirmation, result or materially different state gets its own linked variant.

### Shared access • H02, S03, H25, S21

| Frame | Top and body in order | Controls, destination and exceptions |
|---|---|---|
| A0 Splash | White, logo centered at 40% height, app name below. Small progress indicator on slow restore. No scrolling. | Signed out → A1. Valid → H03 or S05. Restricted supplier → S04. Network failure → Retry session check / Sign out. No forced timer. |
| A1 Sign in | Logo, Hospital or Supplier title, email, password with Show/Hide, Forgot password aligned end. | Sign in → eligible home or requested link. Forgot password → A2. Register → H01a/S01a. Hospital guest Browse → H05 with sign-in on protected action. Show invalid credentials, wrong-app hint, rate limit and offline. |
| A2 Forgot password | Back, heading, short instruction, email, inline error. | Send reset link → neutral check-email result. Back to sign in. Allow resend after server delay. |
| A3 Reset or invitation | Link checking → new password, rules, repeat password when required by the web form. Separate invitation title. | Save password → sign in. Expired/used link → request a fresh link or contact inviter. Never display a raw token. |
| A4 Email verification | Link checking, result icon, status, masked address when known. | Continue to workspace or Sign in. Invalid/expired → Send it again when eligible. Keep email banner independent of facility status. |
| A5 Account | Back, avatar initials, name, organization, role, read-only email and status, editable full name and mobile. | Save details, Change password → A6, resend verification, Sign out → A7. Show duplicate validation and saved state. |
| A6 Password | Current, new, repeat new, independent reveal buttons, rules and mismatch text. | Change password → success and A5. Incorrect current password keeps focus on current. |
| A7 Sign out | Confirmation sheet naming app and organization. | Stay / Sign out → A1. Clear private views and drafts. Back cannot reveal previous records. |
| A8 Notifications | Back, unread count, dated list with event type, reference, short message and time. | Tap → mark read and open safe destination if supplied. Mark all read where supported. Unavailable target → relevant list or Home. No sensitive previews. |
| A9 Recovery | Separate frames for expired session, denied role, missing record, offline, maintenance, stale record and wrong app. | Sign in with safe return, Home, Back to list, Retry read or Review latest as appropriate. Save only safe unsent inputs. Never retry a financial action automatically. |
| M1 / M2 More | Organization and role at top, grouped destinations from navigation table with left icon, text and chevron. Account and Sign out last. | Each row opens its named frame. Hide unavailable rows. No duplicated dashboard tiles. |

### Hospital • registration, verification and shopping

| Frame | Top and body in order | Controls, destination and exceptions |
|---|---|---|
| H01a Facility | Step 1/3, facility name, type, registration number or hospital ID, phone, email, website, address, city, state, PIN. | Continue → H01b. Sign in returns A1. Use current optional flags and type options. Inline identifier and PIN errors. |
| H01b Procurement | Step 2/3, contact name, designation, mobile, email. | Back preserves step 1. Continue → H01c. Keep contact and account distinct. |
| H01c Account | Step 3/3, name, email, mobile, password with reveal, terms link and consent. | Open terms in scroll sheet, Close returns to same field. Create hospital account → H03. Duplicate response focuses offending step. |
| H03 Home | Facility and role, bell and buyer cart. Verification strip, urgent rows with due date, counts, Browse equipment, RFQs, Orders, warranties and service. | Tap count → matching filtered list. Buyer Create RFQ → H10a. Engineer sees confirmations and service first. Doctor sees browsing and requests. Failed count displays Retry, zero displays empty state. |
| H04 Evidence | Status, rejection reason if present, registration/licence or government order for government facilities, issuing authority, applicable expiry, certificate, authorization letter if requested. | View current, replace file, Submit for verification → Under review. Verified becomes read-only. Rejected → correct and resubmit. Only admin/manager can submit. |
| H05a Browse | Header with favourites/cart, sticky search and clear, Filters with count, Sort, removable chips, result count, vertical product cards. | Search by name/model, clear query, heart toggles personal save, card → H06. No result → Clear filters or eligible Create RFQ. Retain page on return. |
| H05b Filter / sort | Separate sheets. All categories → parent → child radio, supplier type, min and max price, open to negotiation. Sort by newest, price ascending/descending or name. | Reset, Apply, Close. Invalid range blocks Apply. Sorting or changing filters resets page. |
| H06a Product | Back, favourite, cart. Large contain-fit photo and thumbnails, name, verified badge where provided, model, stock, unit price before GST, GST, minimum, dispatch and warranty. Accordion for full specs, description and documents. | Photo → H06b. Quantity numeric with −/+ and minimum. Sticky Add to cart → H08 or continue browsing. Compare → HX1 when eligible. Discuss transport → X2. Make offer → H12a. Show unavailable and guest variants. |
| H06b Media | Full-screen gallery or document preview. Position count, zoom, swipe between images, visible Previous/Next. | Close returns to product anchor. Document unavailable → retry read. |
| H07 Favourites | Saved list with product, status, current price and filled heart. | Open product, remove favourite, buyer cart shortcut. Sold-out or delisted item remains removable. Empty → Browse. |
| HX1 Compare | Up to three same-subcategory products. Pinned names, remove × per column. Supplier, location, model, price before GST, GST, minimum, availability, warranty, matching specs and freight. | Tap name → H06. Add product → HX2. Quantity, address, city, state, PIN → Check accepted freight. Eligible Discuss transport → X2. Distinguish missing freight from zero. |
| HX2 Add comparison | Search this subcategory, Search button, paged results with Add on right. | Add returns to HX1. At three show Remove one first. Last removal → Browse. |
| H08 Cart | Supplier selector, selected lines with photo, quantity, stock, price/hold and Remove. Summary for selected supplier. | Change quantity updates summary. Confirm remove. Discuss transport → X2. View conversations → X1. Review delivery → H13a. Empty → Browse. Expired agreement → review latest price. |

### Hospital • requests, negotiation, freight and checkout

| Frame | Top and body in order | Controls, destination and exceptions |
|---|---|---|
| H09a RFQs | Status filter, paged cards with title, reference, deadline, items, responses and state. | Card → H09b. Buyer New RFQ → H10a. Shortcuts to negotiations and transport. |
| H09b Request | Reference, status, deadline, recipient counts sent/viewed/quoted/declined, item specifications, delivery, notes, quotations and history. | Compare → H11a. Eligible Cancel this RFQ → reason/confirmation, Keep request or Cancel RFQ. Closed and no-quote variants. |
| H10a Items | Title, expandable numbered cards with category, subcategory, item name, quantity, optional specs and linked product if prefilled. | Add item up to 30, Edit, Remove with at least one remaining. Continue → H10b. Reject invalid quantities. |
| H10b Delivery | Address, city, state, PIN, installation, needed within days, warranty years, quotes due days and optional notes with contact restriction. | Back, Review → H10c. Scroll to invalid field. |
| H10c Review | Grouped summary and Edit links back to each section. | Publish RFQ once → recipient count and View RFQ. Unknown outcome → check requests. |
| H11a Quotes | Align requested lines, brand/model, unit, quantity, GST, warranty, dispatch, delivery, freight, installation, service, terms, validity and total. Highlight differences with text. | Expand quote, compare via pinned labels. Eligible Accept → H11b. Expired/withdrawn read-only. Unverified buyer → verification guidance. |
| H11b Award | Confirm selected quote ID, lines, total and fulfilment terms. | Back or Accept quotation once → order detail or manual referral H13c. If another award wins, refresh and show outcome. |
| H12a Offer | Product summary, quantity, listed price, offer per unit before GST and optional note. | Cancel or Send offer → X5. Use server negotiation flag and current threshold. Show invalid offer inline. |
| X1 Freight inbox | Both apps. Transport title, thread ID, item summary, destination locality, latest quote and update time. | Row → X3. Hospital starts from product, comparison or cart. No context → Browse or Cart. |
| X2 Freight request | Hospital buyer only. Locked item names and quantities, editable address, city, state and PIN. | Start conversation → X3. Back restores source. |
| X3 Freight thread | Pinned transport ID and item summary, expandable destination, latest freight and status. Load earlier messages above transcript. | Supplier enters ₹ and Send freight quote, zero means free. Hospital Accept transport quote then Use quote in cart. Composer Message and Send pinned above keyboard. Changed destination → review match. |
| X4 Negotiations | Both apps. Product, negotiation ID, quantity, last proposal, status and timestamp. | Tap → X5. Keep type and reference visible even when products repeat. |
| X5 Price thread | Pinned product, latest unit offer and expiry. Scroll messages with author side, time and offer cards. | Enter counter offer and/or message, Send, Accept only when allowed, Close with confirmation. Agreed hospital deal → Add to cart when eligible. Closed, expired, own-offer and already-added variants. Block contact sharing. |
| H13a Delivery | Selected supplier, delivery address, city, state, PIN, Installation needed, freight source, amount, address mismatch warning. | Use address from transport quote, Discuss transport, Review total. Missing freight blocks checkout. A valid zero charge reads Free. |
| H13b Review | Compact item lines with dispatch promise, subtotal, GST, installation if supplied, freight and final amount. Show cap message when applicable. | Edit, Place order or Request manual assistance as applicable. Changed price, availability, dispatch or freight → highlight changes and require fresh review. Unverified → H04 or contact admin. |
| H13c Result | Separate success, manual referral and unknown result frames with reference where available. | View order, Back to cart for remaining suppliers, Check orders if uncertain. Manual referral has no Pay. |

### Orders, payment and after-sales • draw both perspectives

| Frame | Top and body in order | Controls, destination and exceptions |
|---|---|---|
| H14a / S14a Orders | Sticky Search orders, status selector, clear filters. Cards show order number, date, party when permitted, amount, status and dispatch deadline where supplied. | Card → detail. Preserve filters and page. No matches → Reset. Distinguish order status from payment status. |
| H14b / S14b Detail | ID, next step, timeline, purchased items, destination, dispatch promise, payment and balance, shipping, invoice, installation, disputes, history. | Anchor eligible action in tray. Secondary actions in labelled menu. H cancel → H14c, pay → H15, receipt → H17, issue → H18. S decision → S14c, dispatch → S15. Refresh after each transition. |
| H14c Cancellation | Order ID, consequence, optional reason, any returned refund/charge details. | Keep order or Cancel order once. Changed state → refresh. Show pending refund separately. |
| H15 Payment | Order reference, outstanding balance, amount due now, prior captures, payment method. | Pay ₹amount → native Razorpay handoff placeholder. Show opening, cancelled, failed, checking and confirmed variants. Manual/offline order shows recorded instructions and history. |
| H16 Payment recovery | Order ID, last known status, amount, time, persistent checking notice. | Check payment status reads existing attempt. Back to order. Restore Pay only after definitive server eligibility. Never infer capture from app return. |
| H17 Receipt | Delivery details, tracking, received items and installation requirement. | Confirm delivery → confirm sheet. Later Confirm installation → separate sheet. Show waiting for installation, completed, dispute hold and already-confirmed states. |
| H18a Claim | Legacy dispute → reason. Quality claim → purchased item, promised specification (max 500), mismatch description (10–2,000 characters), required private evidence, eligibility window. | Review evidence, Back, submit once. Ineligible → status and reason. Open claim → H18b. |
| H18b Resolution | Issue reference, history, held payout when visible, resolution and refund amounts per payment. | Read-only refresh. Pending, partially refunded, processed, failed and offline variants. Do not expose provider secrets or show a payout as a buyer refund. |
| H19 / S17 Invoice | Eligible paid order → PDF sheet with number, date and amount. Supplier detail also shows available settlement breakdown, platform fee, net, hold and release status. | Open invoice, Share via OS if allowed, Close. Unavailable, expired or offline → reload link when permitted. |
| H20 / S18 Warranty | Paged list with product, serial, coverage, installation, expiry and status. | Hospital Edit serial → serial number and installation date → Save / Cancel. Open service request → H21a. Supplier read-only lookup. |
| H21a Platform service | Equipment source, warranty product, priority, issue summary, details and attachment picker. | At least one photo or video. Submit ticket → H22b. External source → H21b. |
| H21b External service | Equipment name, purchase month and year, computed age, priority, issue, details, required equipment photo and optional video. | Reject future purchase. Review visit fee → H21c. Both service flows allow up to five JPG/PNG/WebP photos at 10 MB each and one MP4 at 25 MB. |
| H21c Visit fee | Equipment summary, fee terms from current UI and admin handling. | Go back or Confirm and submit ticket. No invented payment step. |
| H22a / S19a Service list | Status, priority, equipment, ticket ID, updated date and source. | Open ticket, sort/filter where available, page controls. Hospital New request → H21a. Supplier sees assigned cases. |
| H22b / S19b Ticket | ID, status, equipment, attachments, chronological updates. Pinned composer. | Hospital Add an update → Post Note, Close request with confirmation. Supplier Change status, Engineer resolution notes, Update Ticket. Closed state read-only. |
| H23a Team | Seats used, role/status filters, Clear, member cards with contact, activity, role and state. | Add staff → H23b. Change role on eligible row, resend invitation, Cancel invite or Remove via confirmation. Own row protected. Explain seat limit. |
| H23b Invite | Name, email, mobile, role picker and permission explanation. | Send invitation → invited row. Duplicate or full team → inline resolution. Back preserves safe draft. |
| H24 / S20 Reports | Period presets and From/To in IST, event-based totals, period explanation, chart with text/table alternative, expandable breakdown. | Change period, clear invalid range, Export Excel → system share or approved web fallback. Zero period, failed load and unavailable export variants. |
| H25 / S21 Alerts | Render A8 with each app's valid destinations, unread badge and matching references. | Mark all as read, tap individual item, retry failed list. Update badge after confirmed change. |

### Supplier • onboarding, catalogue and work queue

| Frame | Top and body in order | Controls, destination and exceptions |
|---|---|---|
| S01a Business | Step 1/4, company name, supplier type, PAN, GSTIN, phone, email, optional website, proof type and number, registered address, city, state, PIN. | Manufacturer, brand OEM, authorised dealer or distributor. Continue. Changing type clears incompatible evidence with an explanation. |
| S01b Capability | Step 2/4, factory yes/no for relevant types, factory address and optional trademark number where applicable, grouped categories/subcategories, brands, service states and capability. | Expand category, select children, show selected count, Back / Continue. Require eligible category selection. |
| S02a Banking and evidence | Step 3/4, holder, account number, IFSC, cancelled cheque, business proof. Factory → licence and trademark. Non-factory manufacturer/OEM → source invoice. Dealer/distributor → authorization. Optional ISO 13485/CDSCO. | Upload, view, replace, remove, correct invalid file. Back / Continue. Mask sensitive previews. No real documents in prototype. |
| S02b Account | Step 4/4, full name, email, mobile, password and terms consent. | Back, read terms, Register → S04. Duplicate email returns to correct step. |
| S03 Security | Reuse A0–A7 with Supplier identity. | Pending or rejected users retain account and security access. Wrong-app session → safe sign-in. |
| S04 Verification | Company, status, submission date, review guidance, checklist, documents and reasons for rejection. | Pending and under review → refresh status. Rejected → review required corrections, Resubmit for Review where eligible. Verified → S05. Locked variant hides business tabs. |
| S05 Home | Company, verified status, role, bell, quote deadlines, orders to confirm/dispatch, stock and open cases, recent activity. | All RFQs, All Orders, product and service shortcuts. Role prioritization changes order only. |
| S06 Products | Search/filter where supported, paged cards with thumbnail, title, SKU, price, stock, approval and visibility. | Add product / Edit → S07a. Quick price and stock → S10. Status actions → S09. No delete. |
| S07a Identity | New/edit, name, category, brand, model, SKU, short and full descriptions. | Next → S07b. Existing legacy listings retain their current required/optional rules. Back with dirty-state confirmation. |
| S07b Commercial | Unit price before GST, GST rate, default transport percentage, HSN, minimum quantity, stock state, available quantity, made-to-order capacity, dispatch days, warranty and shipping type. | Use current web choices. Recalculate display summary, flag invalid values. Back / Next → S07c. |
| S07c Specs | Repeating specification name and value pairs, Add specification and Remove per row. | Handle duplicate/empty names. Back / Next → S08. Compact summary on review. |
| S08 Media | Ordered public photos with thumbnail and Remove, Add photo, document type and Add document, file list, public visibility explanation. | Preview, remove, retry upload, Save product → saved listing. Keep Save distinct from Submit for approval. |
| S09 Listing | Status, submitted date, rejection reason, current visibility and preview. | Draft/rejected → Edit or Submit when allowed. Approved → Deactivate or Activate with confirmation. Pending → read status. |
| S10 Quick update | Product photo, price before GST, stock state, units available or production capacity. | Update price and stock / Cancel. Show latest value if changed elsewhere. Return to same product position. |
| S11a Incoming RFQs | Inbox status, reference, item count, delivery location, deadline, response state. | View RFQ, Submit Quote, View / Edit Quote or View Quote according to current response. |
| S11b Request | Requested items, specs, quantity, destination, warranty, installation and deadline. Show existing quotation and status. | Not for us → confirm if eligible. Submit or revise → S12a. Withdraw submitted quote via confirmation. Closed, declined and awarded variants. |
| S12a Quote items | Collapsible requested lines, catalogue product, unit price, GST, dispatch days, item warranty, brand/model and read-only quantity. | Match item, expand next, Continue. Indicate invalid row by number. |
| S12b Quote terms | Freight, installation and service charges inclusive of GST, delivery days including transit, valid until, payment terms, service terms and hospital notes. | Review → S12c. Pre-order contact warning. Keep entered figures on validation failure. |
| S12c Review | Line totals, taxes, extras, final amount, validity, terms, changed fields on revision. | Back, Submit quote or Update quote once. Show successful submission, deadline passed and changed-request variants. |
| S13 Offers | Use X4–5 and X1/X3 with supplier-specific actions. | Counter, accept if allowed, message, close. Freight quote is separate. No buyer cart. |
| S14c Decision | Order summary, promised dispatch, amount and terms. | Confirm order or Decline order with reason and second confirmation. Wait for payment before eligible dispatch. |
| S15 Dispatch | Carrier/transporter, tracking/AWB if available, invoice number, optional invoice copy, conditional dispatch evidence and payout terms. | Save Dispatch Details → dispatched timeline. Missing evidence, work lock and stale order variants. |
| S16 Fulfilment | Tracking, delivery and installation milestones with dates. | Mark as delivered → awaiting hospital confirmation. Then Mark as installed only if required and eligible. Confirm each change separately. |
| SX1 Wallet | Available, pending dispatch, reserved and outstanding balance. Transactions and Withdrawal requests as separate paged views. | View order, inspect date, amount, status and permitted bank reference. Request withdrawal → SX2. Zero available disables action. |
| SX2 Withdrawal | Amount in ₹, available balance, review amount and processing explanation. | Cancel or Request withdrawal once. Missing verified bank details, insufficient funds, existing request, uncertain result → inspect history. No auto-resubmission. |

## Prototype data • HB-DES-03

Use fictional Cedar Grove Hospital, Arka Equipment and Delta Supplies. Omit personal and banking data. Respect current identity visibility. Use an equipment image of a patient monitor for HB-DEMO-17. For pre-order conversations show type plus reference and product so two similar threads remain distinguishable. Any additional name masking is an owner decision.

| Story | Linked facts and expected outcome |
|---|---|
| RFQ-017 | Two monitors. Arka quotes ₹12,000 each before 12% GST, ₹2,880 tax, ₹600 freight inclusive, zero other charges → ₹27,480. Delta quotes ₹12,300 each plus ₹2,952 GST and free freight → ₹27,552. Award Arka once → ORD-017 on both sides. |
| ORD-017 | Supplier confirms → hospital pays ₹27,480 → payment checking → paid → dispatch with invoice → delivered → buyer confirms → installation if required → final confirmation. Use separate branches for cancellation, claim, pending refund and completion. |
| NEG-018 and TR-018 | Separate cart story. One unit agreed at ₹11,500 plus ₹1,380 GST and accepted ₹400 freight → ₹13,280. Matching address, quantity and supplier required. Change PIN → recheck freight. Another supplier stays in cart. |
| SR-019 / SR-020 | Platform warranty issue with one attachment → supplier update → hospital closure. External pump with purchase month, photo and visit fee review → admin handling. |

## Stitch production sequence and review

1. **Inventory** — reconcile the web index, old mobile records and latest dev. Record every discrepancy, including H01 tax fields, H13, wallet, comparison and external service. Review role visibility and navigation before artwork.
2. **Foundation** — draw shell, controls, shared inputs and states. Review Home, long form, product list and order detail as representative layouts before propagating style. These are separate screens. Alternate designs of the same screen use variant suffixes.
3. **Hospital** — access and evidence → browsing → RFQs → conversations → cart → orders → after-sales → management. Work one eligible design ticket at a time. Use shared frames for repeated controls.
4. **Supplier** — access and verification → catalogue → RFQs → offers/freight → fulfilment → wallet → after-sales and management. Mirror the linked examples.
5. **Audit HB-DES-04** — export the latest revision and trace both actors through every story. Record visual checks independently from interactive checks. Stop before native development.

### Reusable prompt for each Stitch batch

> Design separate portrait mobile screens for [app, frame IDs] using the attached specification and matching web controls. Use the existing mobile foundation, official logo and Poppins. Start at 390 × 844. Respect the role, fixed header, safe area, scroll region and bottom action for each frame. Draw the actual field labels, allowed actions, conditional sections and linked fictional amounts. Keep primary actions visible with the keyboard open. Generate distinct frames for each state requested below. Connect Back, Cancel, confirmation, success, errors and record links. Preserve prior approved frames. Return a list of generated frames and anything left unconnected.

Append the relevant rows, visual rules, role, fixture and state checklist to each prompt. Attach the logo from hospi-bazaar/client/public/hospi-logo.png. Use frame name **Hospital / HB-HOS-13-D / H13b / changed freight / 390 / v1** or the Supplier equivalent. Every ticket needs a real frame link before approval.

### Acceptance checklist

- For every list and detail record default, loading, empty, read failure, retry, stale and access-denied variants where applicable. Distinguish empty data from a failed fetch. Test long names, large prices, multi-page records and Back preserving position.
- For every form cover blank, valid, field error, conditional fields, keyboard, saving, conflict, success and safe exit. For uploads show denied permission, wrong file, too large, interrupted, replace and preview. Preserve corrected data.
- Check every visible icon, row, chip, link, input, disclosure, sheet and button against the source index. Each gets a destination, disabled reason, state transition or explicit web-only disposition. No dead controls. Keep inaccessible role actions out of alternate entry points.
- Trace app start and email links cold and warm. Verify all nine role variants, two organizations per side, wrong app, rejected, suspended, expired and switched accounts. Review no accidental exposure in notifications and chat.
- Verify supplier-specific checkout, missing vs free freight, paid vs pending, manual referral, changed stock/price/dispatch, interrupted payment, duplicate tap, withdrawn quote, claim deadline and uncertain withdrawal. Use status checks before any new financial action.
- Check 320/390/430, tablet, large text, contrast, keyboard, scroll reach and focus. At 320 only intentional comparison/gallery regions can scroll horizontally. Verify sticky controls never cover the final row.
- Handoff record per frame — ticket, app, role, source component and line, frame ID, state, width, revision link, entry, tap target, expected result, observed result, discrepancy, owner decision and review status. Mark incomplete interactions explicitly. Design review does not certify native payments, device permissions or staging behavior.
