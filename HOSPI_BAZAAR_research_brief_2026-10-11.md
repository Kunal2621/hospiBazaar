# HospiBazaar — Research Brief (2026-10-11)
**Prepared as background research. This is an addendum only — `HOSPI_BAZAAR_v1.md` is unchanged.**
Fills gaps #3 (money flow), #6 (tax & compliance), #10 (competitive landscape) from the doc's Open Gaps list.

> **Update 13:05 IST (v2.1 decisions applied):** Vikram has now settled the money flow — platform collects via Razorpay (full amount to HospiBazaar; EMI strictly between buyer's card and Razorpay), ₹5L+ orders blocked online and created manually in the admin panel by the team. Sections 2 and 3 below reflect these decisions; the Option C recommendation is superseded.

---

## 1. Competitive landscape (India)

### Medikabazaar — the direct competitor
- Mumbai-based; founded mid-2010s (Vivek Tiwari, Ketan Malkan). India's largest online B2B marketplace for medical supplies and equipment.
- Reported scale: 50,000+ medical establishments, 1,50,000+ independent practitioners, 13,000+ suppliers, 26 fulfilment centres, serving ~20,000 pincodes including Tier-2/3.
- Total funding ~₹1,204 Cr (through Series D); claims hospitals cut procurement costs 15–20% via the platform.
- Model: instant-buy catalogue (equipment, devices, consumables, hospital furniture, dental), voice search, online payment portal, own warehousing + 3PL last mile, refurbished equipment programme, inventory planner.
- Revenue: direct sales margins + value-added services (inventory management, refurbished sales).

### IndiaMART — the horizontal giant
- 17 Cr+ buyer traffic, 75 lakh+ sellers, 9.5 Cr+ products listed. Freemium: free listings; subscriptions (Mini Dynamic Catalog ~₹3,500/month); pay-per-lead.
- Does **not** close transactions — it is lead generation/directory; negotiation and payment happen offline. (An escrow experiment, PayWithIndiaMART with ICICI, exists but is not the core.)

### Adjacent, not direct (pharma-focused B2B)
- Saveo, Retailio, Pharmarack, Udaan — B2B pharma distribution to retail pharmacies. Different buyer (pharmacy, not hospital) and category (medicines). Not equipment-procurement competitors.

### What this means for HospiBazaar
1. The crowded slot is **instant-buy consumables** — Medikabazaar owns it, with fulfilment infrastructure a new entrant cannot match.
2. Nobody owns the **structured RFQ → negotiation → comparison workflow for high-ticket hospital capex** (ICU beds, OT tables, monitors — ₹ lakhs per unit). Hospitals buy these through purchase committees, quotations and site visits, not one-click checkout.
3. HospiBazaar's RFQ engine (§6) + structured comparison that deliberately does *not* label a "best" supplier (§7) is the differentiation: it is **procurement software, not another catalogue**. IndiaMART doesn't transact; Medikabazaar doesn't do RFQ-led negotiation for capex.
4. Suggested positioning: *the RFQ-led procurement layer for hospital capex*. Phase 1 (furniture + equipment) fits this exactly; consumables — Medikabazaar's strength — are rightly deferred to Phase 2.

## 2. Money flow — how the 2–5% fee actually gets collected

Three workable models:

**Option A — Platform collects, split at charge (Razorpay Route)**
Hospital pays on-platform; the payment is auto-split at capture — supplier's share to the supplier's linked account, fee to the platform.
- Pros: fee collection is automatic; single checkout; TCS handling is clean (below).
- Cons: platform is the merchant of record; T+2 settlements; hospital credit terms (30/60/90 days, the B2B norm) don't fit online capture.

**Option B — Platform collects, holds, releases (Razorpay collect + RazorpayX payouts)**
Money sits in the platform account; released to the supplier on delivery/installation confirmation — escrow-like (the same idea as IndiaMART's PayWithIndiaMART).
- Pros: "pay after installation" builds trust for ₹-lakh equipment; dispute leverage.
- Cons: float and reconciliation complexity; payouts need idempotency handling; same credit-term mismatch as A.

**Option C — Platform never touches money (referral/RFQ model)**
Hospital pays the supplier directly (NEFT/cheque/credit terms, as today); the platform bills its fee as a monthly subscription or per-lead invoice.
- Pros: no payment-compliance burden; fits how hospitals actually pay through purchase committees.
- Cons: fee leakage risk; reported GMV is not really "on-platform"; weaker defensibility.

**Recommendation (superseded by v2.1):** ~~Start with **Option C for the pilot** (RFQ + fee as subscription/lead fee), graduate to A/B once trust and volume exist.~~
**Vikram's decision (v2.1, 2026-10-11):** the platform **does** collect via Razorpay — Option C is out. Hospital pays on-platform; EMI via Razorpay's plans with the platform receiving the full amount (no credit risk on HospiBazaar). The only unsettled sub-question is split timing: **A (split at capture)** vs **B (hold and release on delivery/installation)**. For ₹-lakh equipment, B's "release on installation confirmation" builds buyer trust and matches the doc's delivery+installation flow (§8), at the cost of float/reconciliation. A is simpler; B is trust-stronger. Pick one before the payment design is drafted.
**Consequence for §15:** ~~"2–5% on completed GMV" only works if the platform sees the money (A/B). With Option C the fee model must be subscription/lead-based —~~ "2–5% on completed GMV" is collectible now that the platform sees the money — §15's fee model holds.

## 3. Compliance — what the law requires

- **TCS u/s 52, CGST Act:** Since HospiBazaar collects consideration on behalf of suppliers (v2.1 decision: Razorpay collection), it is an "e-commerce operator" under Section 52 and must register for GST **regardless of turnover**, collect **1% TCS** (0.5% CGST + 0.5% SGST) on net taxable value, and file **GSTR-8 monthly by the 10th**. Sellers receive the TCS as electronic cash-ledger credit. ~~If the platform never collects (Option C), Section 52 TCS does **not** trigger — which is a material reason to settle the money-flow choice early.~~ (The money-flow choice is now settled — TCS applies; add GSTR-8 filing to the ops/compliance checklist when the GST section is drafted.)
- **E-invoicing:** mandatory for suppliers with aggregate turnover > ₹5 crore (since Aug 2023) — invoices need an IRN + QR from the Invoice Registration Portal; from Apr 2025, businesses with AATO ≥ ₹10 crore must report within 30 days of issuance. Hospitals need proper e-invoices to claim ITC, so the platform should validate IRN/QR on supplier invoices (design input for §8 Order → Delivery).
- **DPDP Act, 2023:** hospital staff and supplier contact data is personal data — consent and purpose limitation apply. The doc's §9 (audit logs, access controls) should explicitly cover DPDP.
- **Medical Devices Rules, 2017:** equipment needs CDSCO licensing checks — this belongs in the supplier verification criteria (gap #8), not just the Pending → Verified state machine.

## 4. Decisions this research feeds

1. Positioning: RFQ-led capex procurement vs Medikabazaar's instant-buy consumables — confirm? (v2.1's per-item chat negotiation for items > ₹5,000 unit price fits capex equipment/furniture naturally — this reinforces the positioning.)
2. Money flow: ~~Option C for the pilot, or jump straight to A/B?~~ **Settled (v2.1)** — Razorpay collection, full amount, EMI per card issuer. Remaining: split timing A (at capture) vs B (release on delivery/installation).
3. Fee model ~~follows money flow: GMV % (A/B) vs subscription/lead fees (C)~~ — **GMV % holds**; confirm the 2–5% band survives the TCS + Razorpay fee load.
4. Verification criteria: add GST/e-invoice status + CDSCO device licensing (v2.0's per-type criteria already covers factory license/Udyam/trademark/GSTIN/PAN/dealer authorisation — add these two as explicit checks).

---

### Sources (checked 2026-10-11)
- Medikabazaar scale/funding: https://thekredible.com/company/medikabazaar/overview
- Medikabazaar model/funding rounds: https://www.techcircle.in/2018/10/29/b2b-medical-supplies-marketplace-medikabazaar-gets-5-mn-in-series-a-round , https://www.expresshealthcare.in/trade-trends/we-are-changing-the-landscape-for-procurement-and-supplies-space-in-medical-institutions/379613/ , https://yourstory.com/2020/04/startup-bharat-medikabazaar-medical-equipment-supply-coronavirus
- IndiaMART model/scale: https://www.medianama.com/2018/07/223-lowdown-indiamart-ipo/ , http://5.imimg.com/data5/ANDROID/Doc/2024/12/471455065/RQ/GS/JR/224211170/document-3a1000234036.pdf
- Pharma B2B players: https://ehealth.eletsonline.com/2021/02/b2b-e-commerce-pharmacies-marketplace-gets-4mn-funding/
- GST e-invoicing (threshold ₹5 Cr, IRP/IRN, 30-day rule): https://www.techtax.in/gst-insights/%F0%9F%A7%BE-e-invoicing-update-2025-%E2%80%93-new-limits,-rules-&-compliance-checklist , https://taxguru.in/goods-and-service-tax/invoicing-gst-digital-tax-record.html
- TCS u/s 52, GSTR-8, ECO registration: https://taxgroww.com/faqs-on-gst-compliance-for-e-commerce-operators-tcs-registration-invoicing/ , https://www.caclubindia.com/articles/demystifying-gst-on-ecommerce-what-every-seller-and-operator-must-know-53548.asp
- Razorpay Route (marketplace split-at-charge) vs collect+X-payouts: https://github.com/jeevijay-developers/my-doctor-home/blob/HEAD/razorpay_route_strategy.md , https://github.com/gengirish/remoteforge/blob/HEAD/.claude/skills/razorpay-integration/SKILL.md
