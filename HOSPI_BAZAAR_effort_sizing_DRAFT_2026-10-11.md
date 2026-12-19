# HospiBazaar — Effort Sizing vs the 16-Week Roadmap (DRAFT, 2026-10-11)

**Status:** Draft for Vikram's review. Feeds open gap #3 in `HOSPI_BAZAAR_v1.md` ("no effort sizing, team composition, or budget against the 16-week roadmap").
**Scope sized:** MVP per §10 + §§16–20 (Razorpay + EMI + ₹5L manual flow, per-item negotiation chat, supplier verification criteria, registration field specs, T&C versioning). Excludes deferred items (native apps, AI assistant, financing, ERP/logistics — §21/§22 placeholders stay placeholders).

**Assumptions (challenge these):**
1. Builder profile: one advanced full-stack dev (you), or a small team — both scenarios below.
2. No design system exists yet; UI estimates assume a component library (MUI/Ant Design), not bespoke design.
3. Notifications = email + SMS first; WhatsApp via BSP later (cost/complexity — see risk register).
4. File storage = S3-compatible object storage (provider TBD in Technical Design).
5. Testing = pragmatic (API tests for money paths, manual UI passes), not full automation.

---

## 1. Module breakdown (solo advanced dev, hours)

| # | Module (maps to doc sections) | Low | High | Notes |
|---|---|---|---|---|
| 1 | Auth, roles, org model — hospitals, hospital_users, suppliers, admin (§4, §5, §9, §20) | 30 | 45 | 5 hospital roles + 4 supplier types + admin; T&C versioning included |
| 2 | Supplier registration + verification flow (§5, §19, §20) | 35 | 50 | File uploads, checklist UI, admin review queue, rejection/re-apply |
| 3 | Buyer registration + My Hospital workspace (§4, §20) | 25 | 35 | Dashboard, org user management, purchase history |
| 4 | Product catalogue: category master, supplier product CRUD, images, search (§10) | 40 | 55 | MySQL full-text search; spec-heavy medical products need careful schema |
| 5 | Public marketplace: browse, search, product pages, brands/suppliers (§3) | 25 | 35 | Mostly read paths off module 4 |
| 6 | RFQ engine: requirement → RFQ number, supplier matching/notify, quotation submission (§6) | 40 | 55 | Core workflow — the differentiator; don't skimp |
| 7 | Quotation comparison (§7) | 15 | 25 | Structured grid; "no best label" rule is a display decision, cheap to build |
| 8 | Negotiation: per-item counter-offer chat, open-ended rounds, agree → cart (§18) | 30 | 45 | Real-time-ish (polling is fine for MVP); agreement→cart at agreed price |
| 9 | Cart + checkout + Razorpay: capture, EMI display, refunds, webhooks (§17) | 35 | 50 | Money path — needs idempotency + webhook reconciliation tests |
| 10 | ₹5L+ manual flow: blocked checkout message, admin manual order creation (§17) | 15 | 25 | Admin order entry reusing the order pipeline |
| 11 | Order lifecycle: PO → confirm → dispatch → delivery → installation → warranty → service tickets (§8) | 40 | 55 | Largest state machine in the system |
| 12 | Admin panel: verification queue, RFQ/order monitoring, GMV reports (§9) | 35 | 50 | Reporting queries on MySQL; keep reports basic for MVP |
| 13 | Notifications: email + SMS wiring across all state changes (§10, §16) | 20 | 30 | Template per event; WhatsApp deferred |
| 14 | Hardening: testing, pilot deploy, bugfix buffer, runbooks | 40 | 60 | ~15% buffer is already light for payment code |

**Total: 425 – 615 h** (midpoint ≈ 520 h)

## 2. Calendar translation

| Scenario | Pace | Calendar time for MVP |
|---|---|---|
| A. Solo, side-project pace | ~20 h/week | **21–31 weeks** |
| B. Solo, full-time pace | ~40 h/week | **11–15 weeks** |
| C. 2 devs (you + 1), full-time | ~70 h/week combined | **6–9 weeks** build + 2–4 weeks hardening → fits 16-week roadmap with slack |
| D. 2 devs, side-project pace | ~35 h/week combined | **12–18 weeks** |

**Read:** the doc's 16-week roadmap (§11) is realistic for **scenario C** (a focused pair) or **scenario B** (you full-time). At side-project pace (A), plan for ~6 months to pilot, or cut MVP scope. The roadmap's phase boundaries (reg → catalogue → RFQ → admin) already match the dependency order above — no reordering needed.

## 3. Suggested build order (dependency-safe)

1. Auth + data model + supplier registration/verification (modules 1–2) — unblocks supplier onboarding, the long pole
2. Catalogue + marketplace (4–5)
3. Buyer reg + My Hospital (3)
4. RFQ + quotations + comparison (6–7)
5. Negotiation (8)
6. Checkout + Razorpay + ₹5L manual flow (9–10)
7. Order lifecycle + warranty/service (11)
8. Admin + notifications + hardening (12–14)

Supplier onboarding (module 2) should start in week 1–2 in parallel with code — verification is a human process and will be the bottleneck regardless of dev speed (see risk register).

## 4. Rough budget sketch (only if team model ≠ solo)

| Item | Indicative monthly (INR) |
|---|---|
| 1 mid-level full-stack dev (contract) | ₹60k–1L |
| VPS (app + staging) | ₹800–1,500 |
| Managed MySQL | ₹1,500–3,000 |
| S3-compatible storage (images/docs) | ₹500–1,000 |
| SMS (pilot volume) | pay-per-use, ~₹0.15–0.25/SMS |
| Razorpay | 2% + GST per transaction (no setup/AMC) — see §5 below |
| Domain, SSL, misc | ~₹500 |

These are planning ranges, not quotes. Hosting/DevOps final call stays in Technical Design per the doc.

## 5. One number to resolve before payment design: the fee band vs Razorpay cost

Checked 2026-10-11 — Razorpay standard domestic pricing is **2% + 18% GST on the fee** (= 2.36% effective per transaction), zero setup/AMC; EMI and corporate cards cost more and are excluded from the 90-day 0%-fee welcome offer (new merchants, ₹5L cap).
Sources: https://razorpay.com/blog/cheapest-payment-gateway-in-india/ , https://razorpay.com/blog/razorpay-0-percent-platform-fee-offer-90-days-new-merchants-2026/

Implication for §15's 2–5% GMV fee: **at the 2% end of the band, Razorpay's cut (2.36%) exceeds the platform fee.** The take rate only works at ~3%+ unless (a) volume unlocks custom Razorpay pricing (offered above ₹5L/month GMV), or (b) part of the fee is structured outside the online transaction. Confirm the fee floor before the payment module is designed — this is also risk R1 in the risk register.

## 6. Decisions still needed from you (blocking detailed design)

1. **Split timing:** A (split at capture) vs B (release on delivery/installation) — the research brief recommends B for trust; pick one before payment design.
2. **Buyer verification depth:** none / light (OTP + GSTIN check) / deep (clinical establishment licence verified before first RFQ).
3. **Team model:** solo (scenarios A/B) vs pair (C/D) — determines whether the 16-week date holds.
4. **Fee floor:** confirm the 2–5% band survives the 2.36% Razorpay load, or set a minimum (e.g., 3%).

---
*Draft prepared 2026-10-11 evening. Assumptions are explicit so you can correct them in one pass.*
