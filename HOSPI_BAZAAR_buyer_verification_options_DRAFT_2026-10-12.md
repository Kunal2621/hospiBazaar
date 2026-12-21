# HospiBazaar — Buyer Verification Depth: Options (DRAFT, 2026-10-12)

**Status:** Fact pack for decision #2 in the effort-sizing draft ("Buyer verification depth: none / light / deep"). Nothing in `HOSPI_BAZAAR_v1.md` changes — pick an option and it slots into §20.
**Checked:** 2026-10-12.

## What "deep" verification can actually check in India

1. **There is no national hospital registry or API.** The Clinical Establishments (Registration and Regulation) Act, 2010 was adopted by only **11 states** (Sikkim, Mizoram, Arunachal Pradesh, Himachal Pradesh, UP, Bihar, Jharkhand, Rajasthan, Uttarakhand, Assam, Haryana) and all UTs except Delhi — and "not all of these states have made any clear provisions to implement the Act." Health is a state subject; the big states run their own acts (Maharashtra, Karnataka, Kerala, Tamil Nadu, West Bengal, Gujarat, MP, Punjab, AP, Delhi, Odisha, Manipur, Nagaland all have separate nursing-home/clinical-establishment laws).
   → A "clinical establishment licence" is a **different document in every state**, verified by **certificate upload + human review**. It cannot be automated, and gating onboarding on it adds days of friction — including for hospitals in states with no clear registry. (Sources: PIB release PRID 1564015; Wikipedia CEA 2010 page.)

2. **GSTIN is the verifiable identity.** The GST portal's public *Search Taxpayer → Search by GSTIN/UIN* is free, no login: returns legal name, trade name, status (Active/Cancelled/Suspended), registration date, taxpayer type, constitution, jurisdiction, and return-filing history. CAPTCHA-protected, so not API-friendly for bulk — but fine for an admin checking 20–30 pilot hospitals by hand (~2 min each). (Sources: gst.gov.in flow documented at commenda.io, legalsuvidha.com, myhq.in.)
   - Format validation is free and offline: 15 chars; digits 1–2 = state code, 3–12 = PAN, 13 = entity number, 14 = Z, 15 = checksum. Catches typos and fabricated numbers at registration time. (Sources: commenda.io, trackgovtstatus.online.)
   - Automated GSTIN-verification APIs exist (Surepass, Signzy, Karza/Perfios, IDfy, HyperVerge). Pricing is quote-based; third-party reports put basic checks at **~₹1–5/hit** — negligible at pilot scale. Caveat: some vendors' GST endpoints are documented as portal lookups rather than licensed GSTN feeds, so check provenance before relying on one. (Sources: precisa.in API comparison; strale-io KYC landscape research.)

3. **GSTIN proves "real registered business," not "real hospital."** A trading firm can hold a valid GSTIN. Light verification stops fake identities and enables invoicing/TCS — it does not stop a non-hospital from registering.

4. **Edge case:** small nursing homes/clinics below the GST registration threshold may have **no GSTIN at all**. A hard GSTIN requirement excludes them.

## Options

| | Gate | What the hospital does | What the team does | Dev delta (on module 3: 25–35h) |
|---|---|---|---|---|
| **L0 — None** | Account only | Name + contact, OTP | Nothing | +0h |
| **L1a — Light, manual** | GSTIN required at registration | Enters GSTIN (+ PAN auto-extracted) | Admin checks GSTIN on gst.gov.in Search Taxpayer before flipping Pending → Verified (~2 min/hospital) | +2–4h (format + checksum validation) |
| **L1b — Light, automated** | Same as L1a | Same | API verifies GSTIN at registration; admin only reviews failures | +6–10h (vendor API integration + fallback) |
| **L2 — Deep** | Clinical-establishment certificate required **before first RFQ** | Uploads registration certificate under their state's act | Admin manually reviews each certificate, state by state | +10–15h (upload flow + review queue + state config) |

**PAN-only fallback (pairs with L1):** hospitals without GSTIN (below threshold) register with PAN + declaration, flagged as a lower-trust tier. Keeps small clinics in the funnel without weakening the main gate.

## Recommendation

**L1a for the pilot, L2 deferred or triggered — not a blanket gate.** Reasons:
- L1a gives you the verifiable identity that matters for invoicing, TCS, and supplier trust, at near-zero cost and ~2 min/hospital of ops. L1b can replace the manual step once hospital volume makes 2 min each expensive (a few dozen hospitals is not that point).
- L2 as a *pre-RFQ* gate directly fights the cold-start risk (R6 in the risk register): it slows hospital onboarding for a check that is state-fragmented, unautomatable, and patchily implemented. The marginal fraud it stops beyond L1a is "real business pretending to be a hospital" — a narrow threat at pilot scale.
- If you want L2's assurance where it counts, **trigger it instead of gating on it**: require the establishment certificate before the first *order* (money moves), or before RFQs above a threshold (e.g., ₹1L). The ₹5L+ manual flow already puts a human in the loop on big orders — fold the licence check into that review, zero extra process.

## Decision needed from you

1. **L1a / L1b / L2-gated / L2-triggered?** (recommendation: L1a now, L2 triggered before first order)
2. **GSTIN mandatory, or PAN-only fallback tier for sub-threshold clinics?**

---
*Prepared 2026-10-12 morning. All legal/regulatory statements are from secondary sources — confirm with your CA before the GST section is drafted.*
