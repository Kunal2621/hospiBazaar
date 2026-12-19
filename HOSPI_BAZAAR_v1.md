# HOSPI BAZAAR — B2B Healthcare Procurement Platform
## Working Document v2.1 (2026-10-11)

> Source: `HOSPI_BAZAAR.pdf` — converted from the Hospi Bazaar presentation into an editable document.
> **Version history**
> - v1.0 (2026-10-11): Initial conversion from presentation. No content changes.
> - v2.0 (2026-10-11): Added technology stack (Node.js + React + MySQL + Razorpay), money flow (EMI, ₹5L cap), negotiation workflow, supplier verification criteria, registration field specifications, and reserved placeholders for logistics and GST.
> - v2.1 (2026-10-11): Corrected negotiation flow (per-item counter offer on product page, open-ended chat-style rounds, item carted on agreement), ₹5L manual order process, and EMI settlement (platform receives full amount from Razorpay).

---

## 1. The Core Idea

From product listing to structured healthcare procurement. Connect hospitals and healthcare buyers with manufacturers, brands, authorised dealers and distributors. Digitise the procurement journey instead of creating only an online catalogue.

Core workflow: **Discover → Compare → RFQ → Quotation → Negotiate → Order → Delivery → Warranty → Service.**

## 2. Phase 1 Scope

Focused launch categories:

- **Hospital Furniture:** Hospital Beds (ICU / Fowler / Electric), Examination Couches, OT Tables, Stretchers & Trolleys, Bedside Lockers / Patient Furniture
- **Medical Equipment:** Patient Monitors & ECG, Defibrillators & Suction, Infusion / Syringe Pumps, Autoclaves & OT Equipment, Anaesthesia / Neonatal, Laboratory / Physiotherapy / Emergency

**Market Opportunity (external references — context only, not Hospi Bazaar TAM):**

| Category | 2025/2026 | Projected 2034 | CAGR |
|---|---|---|---|
| Hospital Furniture | US$476.8M | US$1.0145B | 8.49% (2026–34) |
| Hospital Equipment | US$1.4B | US$3.7B | 10.53% (2026–34) |
| Medical Devices | US$17.86B | US$44.76B | 12.20% (2026–34) |

Important: these published categories have different scopes and should not be mechanically added as one TAM. Hospi Bazaar's actual addressable market needs bottom-up category validation.

## 3. Platform Structure

Four connected web interfaces:

1. **Public Marketplace** — Search products, browse brands & suppliers, product details, Request Quote
2. **My Hospital** — Requirements, RFQs, quotations, orders, warranty & service
3. **My Business** — Products, RFQs & quotations, orders, customers, documents & service
4. **Admin Panel** — Verification, product approval, RFQ/order monitoring, reports & controls

## 4. Buyer Experience — My Hospital

A procurement workspace for the healthcare organisation. Dashboard: Open RFQs, Received Quotations, Pending/Active Orders, Deliveries, Warranty Alerts and Service Tickets.

Organisation users with different permissions: Hospital Admin, Purchase Manager, Purchase Executive, Doctor, Biomedical Engineer. Purchase history creates a foundation for repeat procurement and service tracking.

## 5. Supplier Experience — My Business

A structured sales and fulfilment workspace. Supplier types: Manufacturer, Brand/OEM, Authorised Dealer, Distributor.

Registration includes company, GST/PAN, categories, brands, manufacturing/dealer status and service locations.

Verification flow: **Pending → Under Verification → Verified / Rejected.** Verified suppliers can manage products, respond to RFQs, submit quotations, manage orders and service. Full verification criteria and document checklist: see §19.

## 6. RFQ Engine

The central transaction workflow. Example requirement: 20 ICU Electric Beds, Bhopal delivery, 30-day requirement, 5-year warranty, installation required.

System generates a unique RFQ number such as `HB-RFQ-000001`. Relevant verified suppliers receive the RFQ and submit structured quotations.

Flow: Requirement → RFQ → Supplier Quotes → Compare → Select.

## 7. Quotation Comparison

Structured, transparent comparison fields: Unit Price, GST, Freight, Installation, Service, Warranty, Delivery Time, Payment Terms, Quotation Validity.

Decision: Hospital compares received offers and selects supplier. The platform does **not** automatically label a supplier "best".

## 8. Order → Delivery → Service

Full transaction lifecycle: Quotation Accepted → Purchase Order → Supplier Confirmation → Payment → Dispatch → Delivery → Installation → Completed.

Warranty records capture product, model, serial number, purchase/installation dates, warranty period and supplier. Hospital can create service requests; future phases add AMC, CMC, preventive maintenance and spare parts.

## 9. Platform Control & Data

- **Admin Control:** Users & organisations, supplier verification, products & categories, RFQs/orders/services, reports/GMV
- **Core Data:** Users / Hospitals / Suppliers; Products / Documents; RFQs / Quotations; Orders / Payments / Deliveries; Warranty / Service / Notifications / Audit Logs
- **Security:** Role-based permissions, secure login / HTTPS, audit logs, backups & access controls, document access controls

## 10. MVP — What We Build First

Public Marketplace + Supplier Registration + Buyer Registration; Product Catalogue + Search + My Hospital + My Business; RFQ + Supplier Quotation + Quotation Comparison; Basic Order Management + Admin Panel + Notifications + Basic Reports.

Tech stack: Node.js + React + MySQL + Razorpay (see §16).

**Deferred:** native apps, AI procurement assistant, financing, advanced ERP/logistics, price prediction, international marketplace.

## 11. 16-Week Development Roadmap

- **Weeks 1–4:** Requirements + UX + database architecture; supplier registration & verification
- **Weeks 5–8:** Marketplace + product catalogue; buyer registration + My Hospital
- **Weeks 9–12:** RFQ + quotation; comparison + order management
- **Weeks 13–16:** Admin + notifications + testing; pilot deployment + bug fixing

## 12. Pilot & Validation

Start small, measure transactions. Pilot: 20–30 hospitals, 50–100 suppliers.

Measure: active buyers, RFQs, supplier response rate, quotations/RFQ, average order value, GMV, repeat orders.

**Primary KPI: RFQ → Completed Order Conversion.** Funnel: Requirement → RFQ → Quotes → Comparison → Order → Repeat Order.

## 13. Phase 2 Roadmap

Scale only after Phase 1 transactions are validated.

- **Categories:** Consumables, surgical instruments, hospital linen, lab consumables, emergency products
- **Services:** AMC / CMC, installation, calibration, spare parts
- **Technology:** Android / iOS, ERP integration, advanced analytics, procurement intelligence, AI-assisted discovery

## 14. Final Product Vision

Not just an e-commerce website — a healthcare procurement platform: Search → RFQ → Compare → Purchase → Track → Warranty → Service.

"Hospital को खरीदना आसान" — structured access to verified suppliers.

Sequence: Web Platform → Real Transactions → Scale → Mobile Apps & Advanced Technology.

## 15. Revenue Model

Revenue shown separately from GMV.

- **Transaction revenue:** illustrative platform fee 2–5% on completed GMV (e.g., ₹1 Cr GMV × 3% = ₹3 Lakh)
- **Supplier revenue:** subscriptions, premium listings / verified visibility, qualified RFQ / lead fees
- **Service revenue:** installation, AMC / CMC, calibration / spare parts
- **Enterprise:** procurement software, reporting / analytics, future ERP integrations

Key distinction: GMV = value of transactions on the platform. Revenue = what Hospi Bazaar earns from fees/services. Actual pricing must be validated during the pilot.

**Illustrative 5-Year Scenario (planning scenario only — not a market forecast):**

| Year | GMV | Revenue (3% blended) |
|---|---|---|
| 1 | ₹5 Cr | ₹0.15 Cr |
| 2 | ₹15 Cr | ₹0.45 Cr |
| 3 | ₹40 Cr | ₹1.2 Cr |
| 4 | ₹100 Cr | ₹3 Cr |
| 5 | ₹250 Cr | ₹7.5 Cr |

Assumption: 3% blended transaction revenue on GMV. Supplier subscriptions and service revenue excluded; actual results can differ materially.

---

## 16. Technology Stack

- **Frontend:** React (responsive web application; web-first as per §10 MVP)
- **Backend:** Node.js (REST API)
- **Database:** MySQL (primary relational store)
- **Payments:** Razorpay integration (orders, EMI, refunds)
- **Authentication:** Secure login with role-based permissions (see §9)
- **File storage:** Product images and verification documents (storage provider TBD)
- **Notifications:** Email / SMS / WhatsApp (channels to be finalised)
- **Hosting & DevOps:** TBD (cloud/VPS, CI/CD, backups — to be decided in Technical Design)

## 17. Money Flow & Payments

- All online payments are processed via **Razorpay** (cards, UPI, netbanking, wallets).
- **EMI:** Hospitals can opt for EMI via Razorpay at checkout. Minimum order value, tenures and eligibility are as per Razorpay. HospiBazaar receives the **full amount** from Razorpay — the EMI arrangement is strictly between the buyer's credit card/bank and Razorpay. The platform carries no EMI credit risk.
- **₹5,00,000 cap:** If the cart/order total exceeds **₹5 lakh**, online checkout is blocked. The buyer sees: *"We cannot process this amount online. Please wait while our team connects with you."* After the team connects with the buyer, the team **creates the order manually from the admin panel**, and then the same order process is followed as for all other orders (supplier confirmation → payment → dispatch → delivery → installation → completed, plus warranty/service).
- Razorpay handles payment capture, EMI plans and refunds.

## 18. Negotiation Workflow

- **Display price:** One listed price is shown on the product. This is the starting point.
- **Eligibility:** Negotiation is allowed only for items with **unit price above ₹5,000** (unit price, not price × quantity).
- **Where:** Negotiation happens on the **particular item**, on the product page, via a **"Counter Offer"** option. It is per item, not per cart.
- **How:** Open-ended, chat-style negotiation. Buyer and seller exchange offer amounts along with messages/notes — e.g., the seller can explain that at a lower price the quality/specification will differ, or what's included or excluded. There is no fixed round limit; either side can accept the other's offer at any point.
- **Agreement:** When one side confirms/accepts, the negotiation closes and **the item is added to the cart at the agreed price**. Checkout then follows the normal flow (§17).
- **No deal:** Either side can walk away; the negotiation simply ends with no purchase.

**Negotiation data (`negotiations`):**
`negotiation_id`, `product_id`, `buyer_id`, `supplier_id`, `quantity`, `status` (open / agreed / closed_no_deal), `agreed_price`, `created_at`, `closed_at`
**Negotiation messages (`negotiation_messages`):**
`message_id`, `negotiation_id`, `sender` (buyer / supplier), `offer_amount`, `note`, `sent_at`

## 19. Supplier Verification Criteria

Verification flow: Pending → Under Verification → Verified / Rejected (see §5). Document checklist per supplier type:

**Common (all supplier types):**
- Company legal name, registered address, city, state, pincode, phone, email
- PAN, GSTIN (GSTIN cross-checked on the GST portal)
- Business proof: Certificate of Incorporation / Udyam (MSME) registration / Shop & Establishment / Trade License
- Bank account details + cancelled cheque (for payouts/refunds)
- Acceptance of platform Terms & Conditions (recorded with version + timestamp)

**Manufacturer (own factory):**
- Factory / manufacturing license
- Udyam registration
- Trademark registration (proof of own brand)
- Product certifications where applicable (e.g., ISO 13485 for medical devices, CDSCO licences)

**Supplier sourcing from another factory (trader/reseller):**
- PAN + GSTIN (as above)
- Sample purchase invoice / proof of sourcing from the manufacturer
- If selling branded goods, dealer authorisation (see below)

**Authorised Dealer / Distributor:**
- Dealer authorisation letter from the brand/OEM (on letterhead, with validity dates)
- Distribution/territory agreement where applicable
- PAN + GSTIN (as above)

**Service capability (for equipment categories):**
- Service centre address(es), service locations covered, technician/support contact

Admin records: verification checklist per supplier, rejection reason when rejected, verifier (admin user) and verification timestamp. Re-application allowed after rejection.

## 20. Registration Field Specifications

**Hospital / Buyer registration (`hospitals`):**
`hospital_name`, `hospital_type` (government / private / trust / clinic / nursing home), `registration_number` (clinical establishment / hospital licence no.), `registered_address`, `city`, `state`, `pincode`, `phone`, `email`, `website` (optional), `contact_person_name`, `contact_person_designation`, `contact_person_mobile`, `contact_person_email`, `gstin`, `pan`, `account_status` (pending / active / suspended)

**Organisation users (`hospital_users`):**
`full_name`, `mobile`, `email`, `role` (hospital_admin / purchase_manager / purchase_executive / doctor / biomedical_engineer), `status`

**Terms acceptance (buyers and suppliers):**
`terms_accepted` (boolean), `terms_version`, `accepted_at` (timestamp), `accepted_by` (user id). The T&C document is versioned; every acceptance records which version was signed.

**Supplier registration (`suppliers`):**
`company_name`, `supplier_type` (manufacturer / brand_oem / authorised_dealer / distributor), `registered_address`, `city`, `state`, `pincode`, `phone`, `email`, `website` (optional), `pan`, `gstin`, `business_proof_type`, `business_proof_number`, `categories[]` (from platform category master), `brands[]`, `has_own_factory` (boolean), `factory_address` (if manufacturer), `trademark_number` (if own brand), `dealer_authorisation_letter` (file, if dealer/distributor), `sourcing_proof_invoice` (file, if reseller), `service_locations[]`, `service_capability_note`, `account_holder_name`, `account_number`, `ifsc`, `cancelled_cheque` (file)

**Verification (`supplier_verification`):**
`verification_status` (pending / under_verification / verified / rejected), `checklist` (per-document pass/fail), `verified_at`, `verified_by` (admin user id), `rejection_reason`

**Documents (`supplier_documents`):**
`document_type`, `file_url`, `uploaded_at`

## 21. Logistics (placeholder — to be designed at the end of the project)

Two logistics types are planned:
- **Small items:** pickup and delivery of small parcels.
- **Big items:** beds, machines and other large equipment (special handling/delivery).

Detailed logistics design (partners, fulfilment responsibility, tracking, charges) will be added at the end of the project. This section is reserved.

## 22. GST & Tax Compliance (placeholder)

To be designed after the main document is ready. Will cover GST invoicing, e-invoicing, TDS and related compliance. This section is reserved.

---

## Source & Data Note

The market figures and 5-year revenue scenario in this document are planning/reference figures, not a verified Hospi Bazaar market forecast. The document itself notes that published market categories have different scopes and should not be mechanically added into one TAM, and that actual pricing/revenue assumptions should be validated during the pilot.

## Open Gaps (updated 2026-10-11, v2.1)

**Resolved in v2.0–v2.1:**
- Tech stack → §16 (Node.js + React + MySQL + Razorpay)
- Money flow → §17 (Razorpay, EMI settled in full to platform, ₹5L cap → manual admin order)
- Negotiation workflow → §18 (per-item counter offer, open-ended chat-style, carted on agreement)
- Supplier verification criteria → §19
- Registration fields + T&C signing → §20
- Logistics + GST placeholders → §21, §22

**Still open:**
1. Team & ownership model — solo build or team, who does what.
2. Buyer verification policy — do hospitals need verification before transacting, and to what depth?
3. No effort sizing, team composition, or budget against the 16-week roadmap.
4. No competitive landscape / differentiation.
5. No risk register.
6. Hosting/DevOps, file storage provider, notification channels — deferred to Technical Design.
