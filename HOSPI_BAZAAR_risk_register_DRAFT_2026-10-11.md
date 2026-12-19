# HospiBazaar — Risk Register (DRAFT, 2026-10-11)

**Status:** Draft for Vikram's review. Feeds open gap #5 in `HOSPI_BAZAAR_v1.md` ("no risk register").
Severity = impact × likelihood, judged at pilot scale (20–30 hospitals, 50–100 suppliers). Mitigations marked [MVP] belong in the first build; others are process/ops.

---

## R1 — Margin squeeze: payment cost vs platform fee [HIGH]
- **Risk:** Razorpay costs 2% + 18% GST on the fee (2.36% effective; verified 2026-10-11 — https://razorpay.com/blog/cheapest-payment-gateway-in-india/). At the low end of the §15 fee band (2% of GMV), the gateway takes more than the platform earns. EMI transactions cost more and are excluded from Razorpay's 90-day 0%-fee welcome offer. Zero-MDR on UPI applies to banks, not to the gateway — no UPI escape hatch.
- **Mitigation [MVP]:** confirm a fee floor (≥3%) or volume-based custom Razorpay pricing (offered above ₹5L/month) before payment design; model the pilot P&L with 2.36% as a fixed cost line.

## R2 — The highest-value orders are the manual ones [HIGH]
- **Risk:** Positioning is RFQ-led *capex* procurement (ICU beds, OT tables — ₹ lakhs each), but §17 blocks all online checkout above ₹5L and routes it to manual admin order creation. The segment the platform is built to win is the segment that doesn't self-serve — every big win costs human ops time, and the manual flow has no SLA.
- **Mitigation:** define the manual-order SLA and staffing for the pilot now (who responds, in how many hours); instrument it — if >40% of GMV goes manual, prioritise raising the cap or a assisted-checkout flow in Phase 1.5.

## R3 — TCS compliance overhead from day one [MEDIUM-HIGH]
- **Risk:** Because the platform collects via Razorpay (v2.1 decision), HospiBazaar is an e-commerce operator u/s 52: GST registration regardless of turnover, 1% TCS on net taxable value, GSTR-8 filing monthly by the 10th. This is a recurring ops burden, not a one-time setup — missed filings compound.
- **Mitigation [MVP]:** add TCS capture + GSTR-8 data export to the payment/admin design (not a post-pilot afterthought); put a monthly filing reminder in ops runbooks.

## R4 — Verification becomes the launch bottleneck [MEDIUM-HIGH]
- **Risk:** §19's per-type document checks (factory licences, GSTIN cross-checks, dealer authorisation letters, CDSCO device licensing per the research brief) are human work. 50–100 suppliers × document chasing = weeks of calendar time that code velocity can't compress.
- **Mitigation:** start supplier onboarding in week 1–2 of the build (parallel track); make the verification checklist (§19) a self-serve upload flow so admin time is review-only, not data-entry.

## R5 — Negotiation gaming and dead-end chats [MEDIUM]
- **Risk:** §18's open-ended, no-round-limit negotiation invites price-discovery abuse — buyers extracting quotes with no intent to buy, suppliers spending time on dead threads. Agreement isn't payment: agreed → carted ≠ paid.
- **Mitigation [MVP]:** auto-expire stale threads (e.g., close after 14 days of silence), show suppliers a buyer seriousness signal (verified buyer, past RFQs), require the agreed cart to convert to payment within N days or release the price. Keep the no-round-limit rule — the expiry handles abuse without changing the workflow.

## R6 — Two-sided cold start [MEDIUM]
- **Risk:** RFQ → completed-order conversion (the primary KPI, §12) needs both sides live at once. 20–30 hospitals sending RFQs into a thin supplier base (or vice versa) produces the classic empty-marketplace death spiral.
- **Mitigation:** sequence the pilot — onboard and verify suppliers *first* (categories from §2), then bring hospitals with a launch catalogue already quotable; seed with 2–3 anchor suppliers per category.

## R7 — Hospital payment behaviour vs online capture [MEDIUM]
- **Risk:** Hospitals buy through purchase committees on 30/60/90-day credit terms; online capture at order time clashes with that norm (flagged in the research brief). Forcing prepayment can kill RFQ conversion even when the price is right.
- **Mitigation:** pilot will reveal this — track RFQ → order conversion *by payment method*; keep the manual ₹5L+ path as the pressure valve for committee-driven purchases; don't build credit/terms into MVP, but don't assume prepayment either.

## R8 — Settlement float and reconciliation (if split = Option B) [MEDIUM]
- **Risk:** If split timing resolves to B (hold and release on delivery/installation), the platform holds supplier money across T+2 settlements — float accounting, payout idempotency, and dispute holds all become MVP scope, not nice-to-haves.
- **Mitigation:** this risk shrinks to LOW if Option A (split at capture) is chosen — another reason to settle the A/B decision before payment design.

## R9 — Big-item logistics unresolved [MEDIUM]
- **Risk:** §21 defers logistics, but Phase 1 categories *are* big items (ICU beds, OT tables, stretchers). Damage in transit and installation disputes land on the platform's reputation before the logistics design exists.
- **Mitigation:** for the pilot, make freight/installation the *supplier's* contracted responsibility with platform-tracked milestones (§8 already has dispatch → delivery → installation states) — formalise the 3PL design only after pilot volume justifies it.

## R10 — Catalogue data quality [LOW-MEDIUM]
- **Risk:** Medical equipment specs are precise (load capacity, dimensions, certifications); wrong specs → returns, disputes, lost trust. Supplier-entered data will be messy.
- **Mitigation [MVP]:** spec templates per category (required fields, units) at product creation; admin approval gate for new products (§9) includes a spec-completeness check.

---

## Watch list (not risks yet)
- **WhatsApp notification costs:** Meta charges per delivered template message; at pilot volume this is noise, but model it before making WhatsApp the primary channel.
- **DPDP Act consent:** hospital staff/supplier contact data needs consent + purpose limitation — fold into registration T&C (§20), cheap now, expensive later.
- **Medikabazaar response:** the research brief positions HospiBazaar as RFQ-led capex vs their instant-buy consumables — monitor whether they extend into structured RFQ; no action needed pre-pilot.

---
*Draft prepared 2026-10-11 evening. Severity calls are mine — correct any you disagree with.*
