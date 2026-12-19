# Task 02 · Field and action matrix

The pre-edit checklist used the working tree including untracked Task 01 work. Locations are relative to hospi-bazaar/client/src/pages, and refer to the original component lines. Server references are relative to hospi-bazaar/server/src/routes, except validation which means utils/validation.js. All requests use the /api prefix. A line lookup is a navigation aid. The route schema and handler for the named operation take precedence over other occurrences of the same key.

## Reading the evidence

Each F row represents a control occurrence. Shared renderers and repeated rows are counted once per template. The A inventory follows the fields and includes triggers without editable inputs. Browser IDs refer to client/tests/validation/browser.mjs and designate the sampled workflow containing the field. They do not certify every option, user role or conditional rendering. R names identify the parameterized validation tests in validators.test.mjs. Rule tested means the pure rule ran. Fixed / existing means no new generic text rule applies. Inspect the choice list, conditional checks or file helper as applicable. See the report for actual browser runs and remaining gaps.

* Text limits count JavaScript UTF-16 units. Trim and uppercase describe the validation comparison or endpoint normalization. Typed input remains intact. Passwords are exact. Optional omission, nulls and empty strings follow the existing serializers. Registration websites use optionalStr(255). No shared URL requirement applies there. There is no separate bank account confirmation field.
* Money is entered in rupees, GST in percent. Item prices and negotiated offers precede GST. Quote freight, installation and service include GST. Amounts are not rounded by the validators. Payment provider amounts and computed totals remain derived. Units for delivery and lead times are days, RFQ warranty requested is years, quoted/product/manual warranty is months. Numeric input accepts finite decimal notation including exponents within the endpoint range. Identifiers and references remain strings except selected record IDs. No new precision rule.
* Registration Back preserves the draft. Next validates the current step. Final submission rechecks the active steps. Documents use /uploads/registration, signed-in uploads use /uploads. Cheque is required. Business proof, factory licence, trademark, sourcing invoice, dealer authorisation and ISO 13485 are separate document slots. Factory fields apply to own-factory non-dealers, sourcing to other non-dealers, dealer authorisation to dealer/distributor. Optional evidence and later approval checks are separate. See utils/verification.js for the actual checklist.
* Product create and edit share fields. Quick edit sends only unit price and stock status. Stock is a choice, not an editable inventory count. Specification rows use existing key/value pairs and category guidance from utils/specs.js. Incomplete pairs are omitted and later duplicate keys replace earlier ones. Images and documents support existing references. No new reorder, unit selector or file category has been added.
* Catalog prices are independent filters. Empty filters can be removed. Catalog pages and status tabs use button or URL state. Admin user search, user type and status operate on the existing list. Report presets derive both dates and custom ranges supply the same filters for export. See the A rows for inline actions, notification controls and dashboard links. No inputs are inferred from read-only totals, order states, stock checks, discounts, role guards, payment callbacks, verification tokens or export contents.

## Shared dialogs and role contexts

The shared reason control in components/common.jsx expands into these uses outside the F count. Text is trimmed. The submit path is the corresponding action in the A inventory.

|Use|Effective rule and behavior|Route module|Browser sample|
|---|---|---|---|
|Order decline|Required 5–500|orders|D4|
|Order dispute|Required 10–2000|orders|D4|
|Order cancellation|Optional up to 500|orders|D4|
|Admin product rejection|Required 5–500|adminOps|D8|
|Admin user suspension|Existing UI minimum 5 and maximum 500. Server accepts shorter nonempty reasons.|adminUsers|D8|
|Hospital RFQ cancellation and supplier decline|Optional UI reason. Existing handlers omit it from the request.|rfqs|E5|

Role groups come from App.jsx and navigation guards. Account editing is shared. Buying controls remain gated by the hospital role and organization status. Supplier sales and service actions depend on the existing permissions and allowed actions. Shared orders, service, negotiations and reports count once even when mounted for multiple roles. The admin queues, moderation, support actions and settings use their own guards. See S5 and Task 01 for the tested subset. The route inventory does not grant access.

Settings rows are keyed by setting_key. The numeric subset is online_order_cap, negotiation_min_unit_price, negotiation_inactivity_days, price_lock_hours, delivery_auto_confirm_days, platform_fee_percent, default_gst_rate and rfq_default_quote_days. All retain string submission. The numeric subset also uses R.numericSetting. Other keys use R.setting. No additional business limit is applied.

Report roles tested in S5 were hospital_admin, purchase_manager, purchase_executive, doctor, biomedical_engineer, owner, sales, operations, service, super_admin, support, verifier and catalog_manager. Admin queue viewing also permits support. Verify/reject depends on canDecide. The hospital contact details and signing user have separate email and phone fields.

## Operation index

Each range refines the endpoint and sample below. File pickers submit multipart file first and the returned reference with the parent action. Read-only filters use GET. The method and path in the application handler are authoritative.

|Fields|Operation|
|---|---|
|1–5|Profile update, change password. Confirmation stays local.|
|6–7|Reject on either queue or verify supplier with checklist. Hospital approval has no checklist.|
|8–22|Login, products query, forgot/reset password, cart addition or negotiation.|
|23–78|Hospital or supplier registration. The six supplier evidence slots are F68–73.|
|79–82|Convert a manual request at /admin/orders. The selected request ID is derived. RFQ requests retain quoted amounts.|
|83–97|Custom /admin/orders with selected party IDs and repeated items.|
|98–101|Payout release, dispute resolution, single setting save.|
|102–107|Admin list search, role update, add admin.|
|108–113|Blur update /cart/items/:id and checkout.|
|114–132|Create RFQ, change team role, invite.|
|133–141|Negotiation message, supplier dispatch and offline receipt.|
|142–151|Report summary and export, warranty edit, service creation and update.|
|152–174|Product create/edit including attachments through F172. Quick update uses /supplier/products/:id/price-stock.|
|175–186|Create or revise quote. RFQ item IDs are derived, one per item.|

E12 checks preset and export parameters. E13 checks contact/close actions and stacked toasts. W2 covers the switch between conditional evidence branches. U.files checks accepted and rejected file metadata independently.

### Fixed choices, special controls and file evidence

These rows do not need arbitrary free-text rules. The choice helper selects enabled options and restores the original selection. The toggle helper switches an installation checkbox and restores it. The normal action path follows. File tests use synthetic bytes and intercept the upload before any storage service.

|Fields|Test and observation|
|---|---|
|7|D7 and E10 check a supplier evidence item and exercise reject and verify separately.|
|11, 12, 15, 16|E8 selects a category, manufacturer, ascending price and negotiation filter, then checks reset and history.|
|24, 45, 51, 57, 60|W1 hospital type choices. W2 proof options, category selection, factory toggling and switch to distributor.|
|68–73|W2 invalid MIME then accepted upload for business proof, factory licence, trademark, sourcing invoice, dealer authorisation and ISO evidence. Only business proof, dealer authorisation and ISO references survive the final distributor submission.|
|97, 99|D5 toggles installation. F3 chooses refund and reviews the status after a 504.|
|102, 103, 107|E2 checks the search length hint and changes an admin role. V3 cycles invitation roles.|
|113, 126, 128, 132|F1 and V5 toggle installation. E2 changes a team role. V3 cycles roles on invite.|
|138, 141, 149, 151|D3 rejects plain text then attaches an invoice and separately records cheque as method. D1 selects high priority and exercises a supplier status change.|
|163, 166–168, 170–172, 174|V7 cycles stock, shipping and document choices and toggles installation. E4 covers custom key, value length, add/remove, invalid photo, pending upload, document selection and serialized references.|

None of these samples establishes that a modified client can bypass or satisfy server-side authorization. The browser cannot choose a value that is absent from a native option list in the normal interaction path.

### Role and URL details

* App.jsx allows hospital_admin, purchase_manager and purchase_executive to use cart, create RFQs and negotiate. Team management is hospital_admin only. Hospital verification requests require hospital_admin or purchase_manager on an unverified or rejected organization.
* Supplier routes use the supplier panel guard. Reports additionally require owner or operations. Approval queues allow super_admin, verifier and support to view. Moderation allows super_admin and catalog_manager. Manual orders, payouts and disputes allow super_admin and support. Settings and user administration are super_admin only. Detail actions still depend on server-returned state and role.
* products.js lines 218–230 additionally allow optional category slug trimmed to 160, positive integer brand ID, positive integer page default 1 and integer limit 1–48 default 12. Page buttons set page, and brand and limit are URL parameters without separate editable widgets. Untrusted URL values remain subject to endpoint validation. Route parameters and query strings are not new editable form controls.
* The /hospital/rfqs/new product, category, name and qty query values can seed the first row. Selected product_id is derived and omitted when absent. /hospital/service/new can seed warranty_id from warranty. Verify and reset links pass a token from their own query only. Session return navigation excludes these routes and all query data.

E14 covers verification requests, reapplication and starting review. E15 covers explicit refund status reconciliation and a single notification link. E16 exercises an intercepted EMI verification callback with a lost response. E17 covers pagination and all seven admin filter groups. E18 samples thirteen denied routes. S6 verifies the result of a delayed product action after a change of detail URL.


## Public and identity · Account

/account all · API /auth/profile /auth/change-password · routes/auth.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F1 | ProfileForm:50 | TextField Full name | full_name | required, trim, 1–150 UTF-16 units | auth:335 + validation:37 | UI or server on save | R.full_name | V1 | Rule tested |
| F2 | ProfileForm:51 | TextField Mobile | mobile | required, trim, ^[6-9]\d{9}$ | auth:46,335 + validation:16,39,43 | UI or server on save | R.mobile | V1 | Rule tested |
| F3 | PasswordForm:85 | TextField Current password | current_password | required, exact, untrimmed, 1–100 UTF-16 units | auth:348 | UI or server on save | R.current_password | V1 | Rule tested |
| F4 | PasswordForm:87 | TextField New password | new_password | required, exact, untrimmed, 8–100 UTF-16 units, ^(?=[\s\S]*[A-Za-z])(?=[\s\S]*[0-9]), letter and digit, distinct from current on change | auth:348,358 | UI or server on save | R.new_password | V1 | Rule tested |
| F5 | PasswordForm:88 | TextField Repeat new password | client confirmation | required, exact, untrimmed, exact match with new password, client only | auth:7,59,155 + validation:29,40,43 | UI or server on save | R.confirm | V1 | Rule tested |

## Admin · AdminDashboard

/admin/suppliers /admin/hospitals verifier or super · API /admin/:kind/:id/reject or verify · routes/admin.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F6 | RejectDialog:96 | AreaField Reason | reason | required, trim, 5–500 UTF-16 units | admin:146,224 | UI or server on save | R.reject | D7 | Rule tested |
| F7 | SupplierReview:187 | input checklist | checklist | all required_checks true to verify, based on dealer / factory / equipment | admin:110,125,147 | UI or server on save | existing choices / server | D7 E10 | Fixed / existing |

## Public and identity · Login

/login guest · API /auth/login · routes/auth.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F8 | Login:50 | TextField Email | email | required, trim, 0–190 UTF-16 units, ^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$, server email pattern, lowercase on server | auth:7,42,112 + validation:12,14,38 | UI or server on save | R.email | B2 V2 S1 S2 E9 | Rule tested |
| F9 | Login:51 | TextField Password | password | required, exact, untrimmed, 1–100 UTF-16 units | auth:7,59,155 + validation:29,40,43 | UI or server on save | R.current_password | B2 V2 S1 S2 E9 | Rule tested |

## Public and identity · Marketplace

/marketplace all · API /products · routes/products.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F10 | Marketplace:37 | TextField Search | q | optional, trim, 0–100 UTF-16 units | products:219,220,249 | UI or server on save | R.q | V4 E8 | Rule tested |
| F11 | Marketplace:39 | SelectField Category | category | optional category slug from catalog | products:221 | restricted options | existing choices / server | V4 E8 | Fixed / existing |
| F12 | Marketplace:48 | SelectField Supplier type | supplier_type | optional, manufacturer/brand_oem/authorised_dealer/distributor | products:223 | restricted options | existing choices / server | V4 E8 | Fixed / existing |
| F13 | Marketplace:53 | TextField Min price | min_price | optional, decimal ≥0, blank allowed, optional price, independent bounds per API | products:224 | numeric control or sanitization | R.filter | V4 E8 | Rule tested |
| F14 | Marketplace:54 | TextField Max price | max_price | optional, decimal ≥0, blank allowed, optional price, independent bounds per API | products:225 | numeric control or sanitization | R.filter | V4 E8 | Rule tested |
| F15 | Marketplace:56 | input negotiable | negotiable | URL 1 or omitted | products:226 | UI or server on save | existing choices / server | V4 E8 | Fixed / existing |
| F16 | Marketplace:57 | SelectField Sort by | sort | newest, price asc/desc or name | products:227,249 | restricted options | existing choices / server | V4 E8 | Fixed / existing |

## Public and identity · PasswordReset

/forgot-password /reset-password public · API /auth/forgot-password /auth/reset-password · routes/auth.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F17 | ForgotPassword:54 | TextField Email | email | required, trim, 0–190 UTF-16 units, ^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$, server email pattern, lowercase on server | auth:7,42,112 + validation:12,14,38 | UI or server on save | R.email | B1 | Rule tested |
| F18 | ResetPassword:94 | TextField New password | password | required, exact, untrimmed, 8–100 UTF-16 units, ^(?=[\s\S]*[A-Za-z])(?=[\s\S]*[0-9]), letter and digit, distinct from current on change | auth:7,59,155 + validation:29,40,43 | UI or server on save | R.new_password | V2 | Rule tested |
| F19 | ResetPassword:95 | TextField Type it again | client confirmation | required, exact, untrimmed, exact match with new password, client only | auth:7,59,155 + validation:29,40,43 | UI or server on save | R.confirm | V2 | Rule tested |

## Public and identity · ProductPage

/products/:slug buyer · API /cart/items /negotiations · routes/cart.js and routes/negotiations.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F20 | ProductPage:83 | input quantity | quantity | required, whole ≥1 ≤100000, MOQ minimum, negotiated cart fixed | cart:83,91,125 + negotiations:49 | numeric control or sanitization | R.quantity | V4 | Rule tested |
| F21 | ProductPage:127 | TextField Your price per unit (before GST) | offer_amount | required, decimal >0 ≤1000000000, strictly below list | negotiations:50,128,143 | UI or server on save | R.initial | V4 | Rule tested |
| F22 | ProductPage:128 | AreaField Note to the supplier | note | optional, trim, 0–1000 UTF-16 units, no contact details | negotiations:51,144 | UI or server on save | R.note | V4 | Rule tested |

## Public and identity · RegisterHospital

/register/hospital public · API /auth/register/hospital · routes/auth.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F23 | RegisterHospital:113 | TextField Hospital name | hospital.hospital_name | required, trim, 1–200 UTF-16 units | auth:34 | step presence + API | R.hospital_name | W1 | Rule tested |
| F24 | RegisterHospital:114 | SelectField Hospital type | hospital.hospital_type | required hospital enum | auth:35 | step presence + API | existing choices / server | W1 | Fixed / existing |
| F25 | RegisterHospital:121 | TextField Registration number | hospital.registration_number | required, trim, 1–100 UTF-16 units | auth:36 | step presence + API | R.registration_number | W1 | Rule tested |
| F26 | RegisterHospital:122 | TextField GSTIN | hospital.gstin | required, trim + uppercase, ^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$ | auth:7,48,115 + validation:21,43 | step presence + API | R.gstin | W1 | Rule tested |
| F27 | RegisterHospital:123 | TextField PAN | hospital.pan | required, trim + uppercase, ^[A-Z]{5}\d{4}[A-Z]$ | auth:7,49,114 + validation:20,43 | step presence + API | R.pan | W1 | Rule tested |
| F28 | RegisterHospital:124 | TextField Phone | hospital.phone | required, trim, 0–20 UTF-16 units, ^\+?\d+(?:[ -]\d+)*$, 8–15 digits, optional + and single spaces or hyphens | auth:7,41,111 + validation:17,43 | step presence + API | R.phone | W1 | Rule tested |
| F29 | RegisterHospital:125 | TextField Hospital email | hospital.email | required, trim, 0–190 UTF-16 units, ^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$, server email pattern, lowercase on server | auth:7,42,112 + validation:12,14,38 | step presence + API | R.email | W1 | Rule tested |
| F30 | RegisterHospital:126 | TextField Website | hospital.website | optional, trim, 0–255 UTF-16 units | auth:43,113 | step presence + API | R.website | W1 | Rule tested |
| F31 | RegisterHospital:129 | TextField Registered address | hospital.registered_address | required, trim, 1–500 UTF-16 units | auth:37,107 | step presence + API | R.registered_address | W1 | Rule tested |
| F32 | RegisterHospital:132 | TextField City | hospital.city | required, trim, 1–100 UTF-16 units | auth:38,108,128 | step presence + API | R.city | W1 | Rule tested |
| F33 | RegisterHospital:133 | TextField State | hospital.state | required, trim, 1–100 UTF-16 units | auth:39,109,127 | step presence + API | R.state | W1 | Rule tested |
| F34 | RegisterHospital:134 | TextField Pincode | hospital.pincode | required, trim, ^\d{6}$ | auth:7,40,110 + validation:19,43 | step presence + API | R.pincode | W1 | Rule tested |
| F35 | RegisterHospital:142 | TextField Name | hospital.contact_person_name | required, trim, 1–150 UTF-16 units | auth:44 | step presence + API | R.contact_person_name | W1 | Rule tested |
| F36 | RegisterHospital:143 | TextField Designation | hospital.contact_person_designation | required, trim, 1–100 UTF-16 units | auth:45 | step presence + API | R.contact_person_designation | W1 | Rule tested |
| F37 | RegisterHospital:144 | TextField Mobile | hospital.contact_person_mobile | required, trim, ^[6-9]\d{9}$ | auth:46 | step presence + API | R.contact_person_mobile | W1 | Rule tested |
| F38 | RegisterHospital:145 | TextField Email | hospital.contact_person_email | required, trim, 0–190 UTF-16 units, ^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$, email | auth:47,71,75 | step presence + API | R.contact_person_email | W1 | Rule tested |
| F39 | RegisterHospital:153 | TextField Your full name | user.full_name | required, trim, 1–150 UTF-16 units | auth:335 + validation:37 | step presence + API | R.full_name | W1 | Rule tested |
| F40 | RegisterHospital:154 | TextField Your email | user.email | required, trim, 0–190 UTF-16 units, ^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$, email | auth:7,42,112 + validation:12,14,38 | step presence + API | R.user_email | W1 | Rule tested |
| F41 | RegisterHospital:155 | TextField Your mobile | user.mobile | required, trim, ^[6-9]\d{9}$ | auth:46,335 + validation:16,39,43 | step presence + API | R.user_mobile | W1 | Rule tested |
| F42 | RegisterHospital:156 | TextField Password | user.password | required, exact, untrimmed, 8–100 UTF-16 units, ^(?=[\s\S]*[A-Za-z])(?=[\s\S]*[0-9]), letter and digit | auth:7,59,155 + validation:29,40,43 | step presence + API | R.password | W1 | Rule tested |
| F43 | RegisterHospital:158 | CheckField terms_accepted | terms_accepted | required, must be checked | auth:52,144 | step presence + API | R.terms_accepted | W1 | Rule tested |

## Public and identity · RegisterSupplier

/register/supplier public · API /auth/register/supplier · routes/auth.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F44 | RegisterSupplier:152 | TextField Company name | supplier.company_name | required, trim, 1–200 UTF-16 units | auth:105 | step presence + API | R.company_name | W2 | Rule tested |
| F45 | RegisterSupplier:153 | SelectField Supplier type | supplier.supplier_type | required, manufacturer/brand_oem/authorised_dealer/distributor | auth:106 | step presence + API | existing choices / server | W2 | Fixed / existing |
| F46 | RegisterSupplier:159 | TextField PAN | supplier.pan | required, trim + uppercase, ^[A-Z]{5}\d{4}[A-Z]$ | auth:7,49,114 + validation:20,43 | step presence + API | R.pan | W2 | Rule tested |
| F47 | RegisterSupplier:160 | TextField GSTIN | supplier.gstin | required, trim + uppercase, ^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$ | auth:7,48,115 + validation:21,43 | step presence + API | R.gstin | W2 | Rule tested |
| F48 | RegisterSupplier:161 | TextField Phone | supplier.phone | required, trim, 0–20 UTF-16 units, ^\+?\d+(?:[ -]\d+)*$, 8–15 digits, optional + and single spaces or hyphens | auth:7,41,111 + validation:17,43 | step presence + API | R.phone | W2 | Rule tested |
| F49 | RegisterSupplier:162 | TextField Company email | supplier.email | required, trim, 0–190 UTF-16 units, ^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$, server email pattern, lowercase on server | auth:7,42,112 + validation:12,14,38 | step presence + API | R.email | W2 | Rule tested |
| F50 | RegisterSupplier:163 | TextField Website | supplier.website | optional, trim, 0–255 UTF-16 units | auth:43,113 | step presence + API | R.website | W2 | Rule tested |
| F51 | RegisterSupplier:164 | SelectField Business proof | supplier.business_proof_type | required proof enum | auth:116 | step presence + API | existing choices / server | W2 | Fixed / existing |
| F52 | RegisterSupplier:170 | TextField Business proof number | supplier.business_proof_number | required, trim, 1–100 UTF-16 units | auth:117 | step presence + API | R.business_proof_number | W2 | Rule tested |
| F53 | RegisterSupplier:172 | TextField Registered address | supplier.registered_address | required, trim, 1–500 UTF-16 units | auth:37,107 | step presence + API | R.registered_address | W2 | Rule tested |
| F54 | RegisterSupplier:174 | TextField City | supplier.city | required, trim, 1–100 UTF-16 units | auth:38,108,128 | step presence + API | R.city | W2 | Rule tested |
| F55 | RegisterSupplier:175 | TextField State | supplier.state | required, trim, 1–100 UTF-16 units | auth:39,109,127 | step presence + API | R.state | W2 | Rule tested |
| F56 | RegisterSupplier:176 | TextField Pincode | supplier.pincode | required, trim, ^\d{6}$ | auth:7,40,110 + validation:19,43 | step presence + API | R.pincode | W2 | Rule tested |
| F57 | RegisterSupplier:186 | CheckField has_own_factory | supplier.has_own_factory | false for dealer types | auth:118 | step presence + API | existing choices / server | W2 | Fixed / existing |
| F58 | RegisterSupplier:189 | TextField Factory address | supplier.factory_address | required, trim, 1–500 UTF-16 units, only own factory non-dealer | auth:119 | step presence + API | R.factory_address | W2 | Rule tested |
| F59 | RegisterSupplier:190 | TextField Trademark number | supplier.trademark_number | optional, trim, 0–100 UTF-16 units, only own factory non-dealer | auth:120 | step presence + API | R.trademark_number | W2 | Rule tested |
| F60 | RegisterSupplier:207 | input categories | categories | 1–50 registered positive IDs | auth:124 | step presence + API | existing choices / server | W2 | Fixed / existing |
| F61 | RegisterSupplier:219 | TextField Brands you sell | brands | optional, trim, comma split, trim, omit empty, ≤50 entries × 150 | auth:125 | step presence + API | R.brands | W2 | Rule tested |
| F62 | RegisterSupplier:220 | TextField States where you provide service | service_locations[].state | optional, trim, comma split, trim, omit empty, ≤100 entries × 100 | auth:126 | step presence + API | R.states | W2 | Rule tested |
| F63 | RegisterSupplier:223 | AreaField Service capability | supplier.service_capability_note | optional, trim, 0–2000 UTF-16 units | auth:121 | step presence + API | R.service_capability_note | W2 | Rule tested |
| F64 | RegisterSupplier:232 | TextField Account holder name | bank.account_holder_name | required, trim, 1–200 UTF-16 units | auth:134 | step presence + API | R.account_holder_name | W2 | Rule tested |
| F65 | RegisterSupplier:233 | TextField Account number | bank.account_number | required, trim, ^\d{6,20}$ | auth:135 | step presence + API | R.account_number | W2 | Rule tested |
| F66 | RegisterSupplier:234 | TextField IFSC | bank.ifsc | required, trim + uppercase, ^[A-Z]{4}0[A-Z0-9]{6}$ | auth:7,136 + validation:25,43 | step presence + API | R.ifsc | W2 | Rule tested |
| F67 | RegisterSupplier:235 | FileField Cancelled cheque | bank.cancelled_cheque_url | required, private upload reference required | auth:137,199,201 | step presence + API | R.cancelled_cheque_url | W2 | Rule tested |
| F68 | RegisterSupplier:244 | FileField Business proof | documents.business_proof → documents[].file_url | MIME precheck, optional by schema, type-dependent display | auth:139 | step presence + API | U.files | W2 | Fixed / existing |
| F69 | RegisterSupplier:244 | FileField Factory or manufacturing licence | documents.factory_license → documents[].file_url | MIME precheck, optional by schema, type-dependent display | auth:139 | step presence + API | U.files | W2 | Fixed / existing |
| F70 | RegisterSupplier:244 | FileField Trademark registration | documents.trademark → documents[].file_url | MIME precheck, optional by schema, type-dependent display | auth:139 | step presence + API | U.files | W2 | Fixed / existing |
| F71 | RegisterSupplier:244 | FileField Sample purchase invoice from your manufacturer | documents.sourcing_invoice → documents[].file_url | MIME precheck, optional by schema, type-dependent display | auth:139 | step presence + API | U.files | W2 | Fixed / existing |
| F72 | RegisterSupplier:244 | FileField Dealer authorisation letter | documents.dealer_authorisation → documents[].file_url | MIME precheck, optional by schema, type-dependent display | auth:139 | step presence + API | U.files | W2 | Fixed / existing |
| F73 | RegisterSupplier:244 | FileField ISO 13485 or CDSCO certificate | documents.iso_13485 → documents[].file_url | MIME precheck, optional by schema, type-dependent display | auth:139 | step presence + API | U.files | W2 | Fixed / existing |
| F74 | RegisterSupplier:255 | TextField Your full name | user.full_name | required, trim, 1–150 UTF-16 units | auth:335 + validation:37 | step presence + API | R.full_name | W2 | Rule tested |
| F75 | RegisterSupplier:256 | TextField Your email | user.email | required, trim, 0–190 UTF-16 units, ^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$, email | auth:7,42,112 + validation:12,14,38 | step presence + API | R.user_email | W2 | Rule tested |
| F76 | RegisterSupplier:257 | TextField Your mobile | user.mobile | required, trim, ^[6-9]\d{9}$ | auth:46,335 + validation:16,39,43 | step presence + API | R.user_mobile | W2 | Rule tested |
| F77 | RegisterSupplier:258 | TextField Password | user.password | required, exact, untrimmed, 8–100 UTF-16 units, ^(?=[\s\S]*[A-Za-z])(?=[\s\S]*[0-9]), letter and digit | auth:7,59,155 + validation:29,40,43 | step presence + API | R.password | W2 | Rule tested |
| F78 | RegisterSupplier:260 | CheckField terms_accepted | terms_accepted | required, must be checked | auth:52,144 | step presence + API | R.terms_accepted | W2 | Rule tested |

## Admin · admin/Admin

/admin/manual payouts disputes settings support or super (settings super) · API /admin/orders /admin/payouts/:id/release /admin/disputes/:id/resolve /admin/settings/:key · routes/adminOps.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F79 | ConvertDialog:135 | TextField Freight (₹) | freight | optional, decimal ≥0, blank follows existing zero coercion | adminOps:110 | UI or server on save | R.charge | D5 | Rule tested |
| F80 | ConvertDialog:135 | TextField Installation (₹) | installation | optional, decimal ≥0, blank follows existing zero coercion | adminOps:110 | UI or server on save | R.charge | D5 | Rule tested |
| F81 | ConvertDialog:135 | TextField Service (₹) | service | optional, decimal ≥0, blank follows existing zero coercion | adminOps:110 | UI or server on save | R.charge | D5 | Rule tested |
| F82 | ConvertDialog:136 | TextField Payment terms | payment_terms | optional, trim, 0–500 UTF-16 units | adminOps:112 | UI or server on save | R.payment_terms | D5 | Rule tested |
| F83 | CustomOrder:167 | SelectField Hospital | hospital_id | required, whole ≥1 | adminOps:106 | restricted options | R.id | D5 | Rule tested |
| F84 | CustomOrder:168 | SelectField Supplier | supplier_id | required, whole ≥1 | adminOps:107 | restricted options | R.id | D5 | Rule tested |
| F85 | CustomOrder:171 | TextField Item | items[].item_name | required, trim, 1–250 UTF-16 units | adminOps:97 | UI or server on save | R.item_name | D5 | Rule tested |
| F86 | CustomOrder:172 | TextField Quantity | items[].quantity | required, whole ≥1 ≤100000 | adminOps:98 | numeric control or sanitization | R.quantity | D5 | Rule tested |
| F87 | CustomOrder:172 | TextField Unit price (₹) | items[].unit_price | required, decimal >0 ≤1000000000 | adminOps:99 | UI or server on save | R.unit_price | D5 | Rule tested |
| F88 | CustomOrder:172 | TextField GST (%) | items[].gst_rate | optional, decimal ≥0 ≤40, blank follows existing zero coercion | adminOps:100 | UI or server on save | R.gst_rate | D5 | Rule tested |
| F89 | CustomOrder:172 | TextField Warranty (months) | items[].warranty_months | optional, whole ≥0 ≤240, blank follows existing zero coercion | adminOps:101 | UI or server on save | R.months | D5 | Rule tested |
| F90 | CustomOrder:176 | TextField Delivery address | delivery_address | required, trim, 1–500 UTF-16 units | adminOps:109 | UI or server on save | R.delivery_address | D5 | Rule tested |
| F91 | CustomOrder:177 | TextField City | delivery_city | required, trim, 1–100 UTF-16 units | adminOps:109 | UI or server on save | R.delivery_city | D5 | Rule tested |
| F92 | CustomOrder:177 | TextField State | delivery_state | required, trim, 1–100 UTF-16 units | adminOps:109 | UI or server on save | R.delivery_state | D5 | Rule tested |
| F93 | CustomOrder:177 | TextField Pincode | delivery_pincode | required, trim, ^\d{6}$ | adminOps:109 | UI or server on save | R.delivery_pincode | D5 | Rule tested |
| F94 | CustomOrder:178 | TextField Freight (₹) | freight | optional, decimal ≥0, blank follows existing zero coercion | adminOps:110 | UI or server on save | R.charge | D5 | Rule tested |
| F95 | CustomOrder:178 | TextField Installation (₹) | installation | optional, decimal ≥0, blank follows existing zero coercion | adminOps:110 | UI or server on save | R.charge | D5 | Rule tested |
| F96 | CustomOrder:178 | TextField Service (₹) | service | optional, decimal ≥0, blank follows existing zero coercion | adminOps:110 | UI or server on save | R.charge | D5 | Rule tested |
| F97 | CustomOrder:179 | input installation_required | installation_required | boolean | adminOps:111 | UI or server on save | existing choices / server | D5 | Fixed / existing |
| F98 | Payouts:216 | TextField Bank reference (UTR) | bank_reference | required, trim, 1–100 UTF-16 units | adminOps:206 | UI or server on save | R.bank_reference | F3 payouts | Rule tested |
| F99 | Disputes:290 | SelectField Outcome | resolution | required decision choice | adminOps:566,582,594 | restricted options | existing choices / server | F3 disputes | Fixed / existing |
| F100 | Disputes:295 | AreaField Note for both sides | note | required, trim, 5–2000 UTF-16 units | adminOps:566 | UI or server on save | R.decision | F3 disputes | Rule tested |
| F101 | PlatformSettings:322 | TextField {'${label(s.setting_key)} value'} | value | required, trim, 1–255 UTF-16 units, 8 numeric keys also require nonnegative number | adminOps:650 | UI or server on save | R.setting | D6 | Rule tested |

## Admin · admin/Users

/admin/users super · API /admin/users /admin/users/:id/role · routes/adminUsers.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F102 | Users:64 | input Search users | q | optional search, server takes first 100 after trim | adminUsers:44,53 | UI or server on save | existing choices / server | E2 | Fixed / existing |
| F103 | Users:99 | select {'Role for ${u.full_name}'} | admin_role | required, role choices from this panel, server rechecks authorization | adminUsers:79,152 | restricted options | existing choices / server | E2 | Fixed / existing |
| F104 | AddAdmin:149 | TextField Full name | full_name | required, trim, 1–150 UTF-16 units | adminUsers:76 + validation:37 | UI or server on save | R.full_name | V3 admin | Rule tested |
| F105 | AddAdmin:150 | TextField Email | email | required, trim, 0–190 UTF-16 units, ^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$, server email pattern, lowercase on server | adminUsers:77 + validation:12,14,38 | UI or server on save | R.email | V3 admin | Rule tested |
| F106 | AddAdmin:151 | TextField Mobile | mobile | required, trim, ^[6-9]\d{9}$ | adminUsers:78 + validation:16,39,43 | UI or server on save | R.mobile | V3 admin | Rule tested |
| F107 | AddAdmin:152 | SelectField Role | admin_role | required, role choices from this panel, server rechecks authorization | adminUsers:79,152 | restricted options | existing choices / server | V3 admin | Fixed / existing |

## Hospital · hospital/Cart

/hospital/cart buyer · API /cart/items/:id /cart/checkout · routes/cart.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F108 | Cart:86 | input {'Quantity for ${i.name}'} | quantity | required, whole ≥1 ≤100000, MOQ minimum, negotiated cart fixed | cart:83,91,125 | numeric control or sanitization | R.quantity | B3 F1 E3 E6 | Rule tested |
| F109 | Cart:108 | TextField Address | delivery_address | required, trim, 1–500 UTF-16 units | cart:142,150 | UI or server on save | R.delivery_address | B3 F1 E3 E6 | Rule tested |
| F110 | Cart:109 | TextField City | delivery_city | required, trim, 1–100 UTF-16 units | cart:142,150 | UI or server on save | R.delivery_city | B3 F1 E3 E6 | Rule tested |
| F111 | Cart:110 | TextField State | delivery_state | required, trim, 1–100 UTF-16 units | cart:142,150 | UI or server on save | R.delivery_state | B3 F1 E3 E6 | Rule tested |
| F112 | Cart:111 | TextField Pincode | delivery_pincode | required, trim, ^\d{6}$ | cart:142,150 | UI or server on save | R.delivery_pincode | B3 F1 E3 E6 | Rule tested |
| F113 | Cart:113 | CheckField installation_required | installation_required | boolean | cart:143 | UI or server on save | existing choices / server | B3 F1 E3 E6 | Fixed / existing |

## Hospital · hospital/Rfqs

/hospital/rfqs/new buyer · API /rfqs · routes/rfqs.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F114 | RfqNew:62 | TextField Title | title | required, trim, 1–250 UTF-16 units | rfqs:21 | UI or server on save | R.title | V5 | Rule tested |
| F115 | RfqNew:67 | SelectField Category | items[].category_id | required, whole ≥1 | rfqs:32,80 | restricted options | R.category_id | V5 | Rule tested |
| F116 | RfqNew:71 | TextField Item | items[].item_name | required, trim, 1–250 UTF-16 units | rfqs:34 | UI or server on save | R.item_name | V5 | Rule tested |
| F117 | RfqNew:72 | TextField Quantity | items[].quantity | required, whole ≥1 ≤100000 | rfqs:35,286 | numeric control or sanitization | R.quantity | V5 | Rule tested |
| F118 | RfqNew:74 | AreaField Specifications | items[].specifications | optional, trim, 0–4000 UTF-16 units | rfqs:36 | UI or server on save | R.specifications | V5 | Rule tested |
| F119 | RfqNew:86 | TextField Delivery address | delivery_address | required, trim, 1–500 UTF-16 units | rfqs:22 | UI or server on save | R.delivery_address | V5 | Rule tested |
| F120 | RfqNew:87 | TextField City | delivery_city | required, trim, 1–100 UTF-16 units | rfqs:23 | UI or server on save | R.delivery_city | V5 | Rule tested |
| F121 | RfqNew:88 | TextField State | delivery_state | required, trim, 1–100 UTF-16 units | rfqs:24 | UI or server on save | R.delivery_state | V5 | Rule tested |
| F122 | RfqNew:89 | TextField Pincode | delivery_pincode | required, trim, ^\d{6}$ | rfqs:25,55,85 | UI or server on save | R.delivery_pincode | V5 | Rule tested |
| F123 | RfqNew:90 | TextField Needed within (days) | required_within_days | optional, whole ≥0 ≤730, blank allowed | rfqs:26 | UI or server on save | R.required_within_days | V5 | Rule tested |
| F124 | RfqNew:91 | TextField Warranty needed (years) | warranty_years_required | optional, decimal ≥0 ≤20, blank allowed | rfqs:27 | UI or server on save | R.warranty_years_required | V5 | Rule tested |
| F125 | RfqNew:92 | TextField Quotes due in (days) | quotes_due_days | optional, whole ≥0 ≤90, blank allowed | rfqs:30,77 | UI or server on save | R.quotes_due_days | V5 | Rule tested |
| F126 | RfqNew:94 | CheckField installation_required | installation_required | boolean | rfqs:28 | UI or server on save | existing choices / server | V5 | Fixed / existing |
| F127 | RfqNew:95 | AreaField Notes for suppliers | notes | optional, trim, 0–4000 UTF-16 units, no contact details | rfqs:29,222 | UI or server on save | R.notes | V5 | Rule tested |

## Hospital · hospital/Team

/hospital/team hospital_admin · API /team/invite /team/:id/role · routes/team.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F128 | Team:69 | select {'Role for ${m.full_name}'} | role | required, role choices from this panel, server rechecks authorization | team:64,82,90 | restricted options | existing choices / server | E2 | Fixed / existing |
| F129 | Invite:126 | TextField Full name | full_name | required, trim, 1–150 UTF-16 units | team:64,90 + validation:37 | UI or server on save | R.full_name | V3 hospital | Rule tested |
| F130 | Invite:127 | TextField Email | email | required, trim, 0–190 UTF-16 units, ^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$, server email pattern, lowercase on server | team:64,90 + validation:12,14,38 | UI or server on save | R.email | V3 hospital | Rule tested |
| F131 | Invite:128 | TextField Mobile | mobile | required, trim, ^[6-9]\d{9}$ | team:64 + validation:16,39,43 | UI or server on save | R.mobile | V3 hospital | Rule tested |
| F132 | Invite:129 | SelectField Role | role | required, role choices from this panel, server rechecks authorization | team:64,82,90 | restricted options | existing choices / server | V3 hospital | Fixed / existing |

## Shared · shared/Negotiations

/:party/negotiations/:id buyer or supplier · API /negotiations/:id/messages · routes/negotiations.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F133 | NegotiationDetail:97 | TextField Counter offer per unit | offer_amount | optional, decimal >0 ≤1000000000, blank allowed, at most listed price, message or offer | negotiations:50,128,143 | UI or server on save | R.counter | D2 | Rule tested |
| F134 | NegotiationDetail:98 | AreaField Message | note | optional, trim, 0–1000 UTF-16 units, no contact details | negotiations:51,144 | UI or server on save | R.note | D2 | Rule tested |

## Shared · shared/Orders

/:party/orders/:id supplier dispatch or admin receipt · API /orders/:id/dispatch /admin/orders/:id/payments · routes/orders.js and routes/adminOps.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F135 | OrderDetail:237 | TextField Carrier or transporter | carrier_name | required, trim, 1–150 UTF-16 units | orders:172 | UI or server on save | R.carrier_name | D3 | Rule tested |
| F136 | OrderDetail:238 | TextField Tracking or LR number | tracking_reference | optional, trim, 0–150 UTF-16 units | orders:172 | UI or server on save | R.tracking_reference | D3 | Rule tested |
| F137 | OrderDetail:239 | TextField Your invoice number | supplier_invoice_number | required, trim, 1–60 UTF-16 units | orders:173 | UI or server on save | R.supplier_invoice_number | D3 | Rule tested |
| F138 | OrderDetail:240 | FileField Invoice copy (optional) | supplier_invoice_url | optional private upload or retained reference | orders:174 | immediate upload | U.files | D3 | Fixed / existing |
| F139 | OrderDetail:257 | TextField Amount received | amount | required, decimal >0 ≤10000000000, no more than due + 0.005 | orders:251 + adminOps:172 | UI or server on save | R.amount | D3 | Rule tested |
| F140 | OrderDetail:258 | TextField Bank reference or cheque number | reference | required, trim, 1–100 UTF-16 units | adminOps:172 | UI or server on save | R.reference | D3 | Rule tested |
| F141 | OrderDetail:259 | SelectField Method | method | required, bank_transfer/cheque/cash | orders:101 + adminOps:172 | restricted options | existing choices / server | D3 | Fixed / existing |

## Shared · shared/Reports

/:party/reports reporting roles · API /reports/summary /reports/orders.xlsx · routes/reports.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F142 | Reports:62 | TextField From | from | required, calendar YYYY-MM-DD, on or before To | reports:33,38 | UI or server on save | R.from | S5 E12 | Rule tested |
| F143 | Reports:63 | TextField To | to | required, calendar YYYY-MM-DD, on or after From | reports:33,39 + validation:18 | UI or server on save | R.to | S5 E12 | Rule tested |

## Shared · shared/Service

/:party/warranty service/new service/:id hospital or supplier · API /warranties/:id /service-requests /service-requests/:id/updates · routes/postsale.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F144 | WarrantyRow:44 | input Serial number | serial_number | optional, trim, 0–100 UTF-16 units | postsale:71 | UI or server on save | R.serial_number | D1 | Rule tested |
| F145 | WarrantyRow:44 | input Installation date | installation_date | optional, calendar YYYY-MM-DD | postsale:72 | UI or server on save | R.installation_date | D1 | Rule tested |
| F146 | ServiceNew:96 | SelectField Item | warranty_id | required, whole ≥1 | postsale:106 | restricted options | R.id | D1 | Rule tested |
| F147 | ServiceNew:100 | TextField What is wrong? | issue_summary | required, trim, 5–300 UTF-16 units | postsale:107 | UI or server on save | R.issue_summary | D1 | Rule tested |
| F148 | ServiceNew:101 | AreaField Details | description | optional, trim, 0–4000 UTF-16 units | postsale:108 | UI or server on save | R.details | D1 | Rule tested |
| F149 | ServiceNew:102 | SelectField Priority | priority | priority choice with default | postsale:109 | restricted options | existing choices / server | D1 | Fixed / existing |
| F150 | ServiceDetail:140 | AreaField Add an update | message | required, trim, 2–2000 UTF-16 units | postsale:146,158 | UI or server on save | R.message | D1 | Rule tested |
| F151 | ServiceDetail:141 | SelectField Change status | status | optional supplier update only | postsale:90,146,158 | restricted options | existing choices / server | D1 | Fixed / existing |

## Supplier · supplier/Products

/supplier/products/new or :id supplier · API /supplier/products /:id /:id/price-stock · routes/products.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F152 | ProductForm:102 | SelectField Category | category_id | required, whole ≥1 | products:20,59 | restricted options | R.category_id | V7 E4 E11 | Rule tested |
| F153 | ProductForm:103 | TextField Brand | brand | optional, trim, 0–150 UTF-16 units | products:21,222 | UI or server on save | R.brand | V7 E4 E11 | Rule tested |
| F154 | ProductForm:104 | TextField Product name | name | required, trim, 1–250 UTF-16 units | products:22,59,227 | UI or server on save | R.name | V7 E4 E11 | Rule tested |
| F155 | ProductForm:105 | TextField Model number | model_number | optional, trim, 0–100 UTF-16 units | products:23,59 | UI or server on save | R.model_number | V7 E4 E11 | Rule tested |
| F156 | ProductForm:106 | TextField SKU | sku | optional, trim, 0–100 UTF-16 units | products:24,59 | UI or server on save | R.sku | V7 E4 E11 | Rule tested |
| F157 | ProductForm:108 | TextField One-line summary | short_description | optional, trim, 0–500 UTF-16 units, no contact details | products:25,59 | UI or server on save | R.short_description | V7 E4 E11 | Rule tested |
| F158 | ProductForm:109 | AreaField Description | description | optional, trim, 0–8000 UTF-16 units, no contact details | products:26,59 | UI or server on save | R.description | V7 E4 E11 | Rule tested |
| F159 | ProductForm:115 | TextField Price per unit (₹) | unit_price | required, decimal >0 ≤1000000000 | products:34,159,249 | UI or server on save | R.unit_price | V7 E4 E11 | Rule tested |
| F160 | ProductForm:116 | TextField GST rate (%) | gst_rate | optional, decimal ≥0 ≤40, blank follows existing zero coercion | products:35 | UI or server on save | R.gst_rate | V7 E4 E11 | Rule tested |
| F161 | ProductForm:117 | TextField HSN code | hsn_code | optional, trim, 0–10 UTF-16 units | products:36 | UI or server on save | R.hsn_code | V7 E4 E11 | Rule tested |
| F162 | ProductForm:118 | TextField Minimum order quantity | min_order_qty | required, whole ≥1 ≤100000 | products:37 | UI or server on save | R.min_order_qty | V7 E4 E11 | Rule tested |
| F163 | ProductForm:119 | SelectField Stock | stock_status | required, in_stock/made_to_order/out_of_stock | products:38,159 | restricted options | existing choices / server | V7 E4 E11 | Fixed / existing |
| F164 | ProductForm:120 | TextField Delivery time (days) | lead_time_days | optional, whole ≥0 ≤100000, blank allowed | products:39 | UI or server on save | R.lead_time_days | V7 E4 E11 | Rule tested |
| F165 | ProductForm:121 | TextField Warranty (months) | warranty_months | optional, whole ≥0 ≤100000, blank allowed | products:40 | UI or server on save | R.warranty_months | V7 E4 E11 | Rule tested |
| F166 | ProductForm:122 | SelectField Shipping | logistics_type | logistics option | products:42 | restricted options | existing choices / server | V7 E4 E11 | Fixed / existing |
| F167 | ProductForm:124 | CheckField installation_available | installation_available | boolean | products:41 | UI or server on save | existing choices / server | V7 E4 E11 | Fixed / existing |
| F168 | ProductForm:131 | TextField {i === 0 ? 'Name' : 'Name '} | specifications.key → specifications[key] | trim, omit incomplete pairs, last repeated key wins | products:27 | UI or server on save | existing choices / server | V7 E4 E11 | Fixed / existing |
| F169 | ProductForm:132 | TextField {i === 0 ? 'Value' : 'Value '} | specifications.value → specifications[key] | optional, trim, 0–300 UTF-16 units, no contact details, only paired trimmed values submitted | products:27 | UI or server on save | R.spec | V7 E4 E11 | Rule tested |
| F170 | ProductForm:144 | FileField Add a photo | images | image picker, at most 8 photos | products:43 | immediate upload | U.files | V7 E4 E11 | Fixed / existing |
| F171 | DocAdder:172 | SelectField Document type | documents[].document_type | per uploaded document | products:44 | restricted options | existing choices / server | E4 V7 | Fixed / existing |
| F172 | DocAdder:173 | FileField Add a document | documents | optional, at most 10 files, brochure/datasheet/certificate/manual/other | products:44 | immediate upload | U.files | E4 V7 | Fixed / existing |
| F173 | QuickUpdate:192 | TextField Price per unit (₹) | unit_price | required, decimal >0 ≤1000000000 | products:34,159,249 | UI or server on save | R.unit_price | V7 | Rule tested |
| F174 | QuickUpdate:193 | SelectField Stock | stock_status | required, in_stock/made_to_order/out_of_stock | products:38,159 | restricted options | existing choices / server | V7 | Fixed / existing |

## Supplier · supplier/Rfqs

/supplier/rfqs/:id supplier · API /supplier/rfqs/:id/quote · routes/rfqs.js

| ID | Baseline component and line | Control and label | Payload or state | Applicable rule | Server reference | Before | Rule evidence | Workflow sample | Result |
|---|---|---|---|---|---|---|---|---|---|
| F175 | QuoteForm:106 | TextField Unit price (₹) | items[].unit_price | required, decimal >0 ≤1000000000 | rfqs:227 | UI or server on save | R.unit_price | V6 E5 | Rule tested |
| F176 | QuoteForm:107 | TextField GST rate (%) | items[].gst_rate | optional, decimal ≥0 ≤40, blank follows existing zero coercion | rfqs:228 | UI or server on save | R.gst_rate | V6 E5 | Rule tested |
| F177 | QuoteForm:108 | TextField Brand and model | items[].brand_model | optional, trim, 0–250 UTF-16 units | rfqs:226 | UI or server on save | R.brand_model | V6 E5 | Rule tested |
| F178 | QuoteForm:117 | TextField Freight (₹, GST included) | freight_charge | optional, decimal ≥0 ≤1000000000, blank follows existing zero coercion | rfqs:214,292,297 | UI or server on save | R.quoteCharge | V6 E5 | Rule tested |
| F179 | QuoteForm:118 | TextField Installation (₹, GST included) | installation_charge | optional, decimal ≥0 ≤1000000000, blank follows existing zero coercion | rfqs:215,292,297 | UI or server on save | R.quoteCharge | V6 E5 | Rule tested |
| F180 | QuoteForm:119 | TextField Service (₹, GST included) | service_charge | optional, decimal ≥0 ≤1000000000, blank follows existing zero coercion | rfqs:216,292,297 | UI or server on save | R.quoteCharge | V6 E5 | Rule tested |
| F181 | QuoteForm:120 | TextField Delivery time (days) | delivery_days | required, whole ≥1 ≤730 | rfqs:219,297 | UI or server on save | R.delivery_days | V6 E5 | Rule tested |
| F182 | QuoteForm:121 | TextField Warranty (months) | warranty_months | optional, whole ≥0 ≤240, blank allowed | rfqs:217,297 | UI or server on save | R.optionalMonths | V6 E5 | Rule tested |
| F183 | QuoteForm:122 | TextField Quotation valid until | valid_until | required, calendar YYYY-MM-DD, server local today or later | rfqs:221 | UI or server on save | R.valid_until | V6 E5 | Rule tested |
| F184 | QuoteForm:124 | TextField Payment terms | payment_terms | optional, trim, 0–500 UTF-16 units | rfqs:220 | UI or server on save | R.payment_terms | V6 E5 | Rule tested |
| F185 | QuoteForm:125 | AreaField Service terms | service_terms | optional, trim, 0–4000 UTF-16 units, no contact details | rfqs:218,297 | UI or server on save | R.service_terms | V6 E5 | Rule tested |
| F186 | QuoteForm:126 | AreaField Notes for the hospital | notes | optional, trim, 0–4000 UTF-16 units, no contact details | rfqs:29,222 | UI or server on save | R.notes | V6 E5 | Rule tested |

## Action and read inventory

Baseline controls, forms, click and blur handlers, component calls and request expressions. Repeated controls apply to each row. Some callbacks delegate to a shared helper. Line numbers refer to the captured pre-edit working tree. These entries document discovery, not individual browser passes.

| ID | File | Component | Line | Type | Handler, name or path |
|---|---|---|---|---|---|
| A1 | auth.jsx | AuthProvider | 13 | api | '/auth/me' |
| A2 | auth.jsx | AuthProvider | 21 | api | '/auth/me' |
| A3 | components/common.jsx | ReasonDialog | 79 | form | {submit} |
| A4 | components/common.jsx | ReasonDialog | 82 | button | {onClose} |
| A5 | components/common.jsx | ReasonDialog | 83 | button | submit |
| A6 | components/common.jsx | open | 104 | api | '/uploads/link/${url.replace('/files/', '')}' |
| A7 | components/common.jsx | FileLink | 108 | a | {open} |
| A8 | components/common.jsx | pick | 124 | uploadFile | file |
| A9 | components/common.jsx | FileField | 130 | button | {'${busy ? 'Uploading…' : value ? 'Replace file' : 'Choose file'}: ${text}'} |
| A10 | components/common.jsx | NotificationBell | 152 | api | '/notifications/unread-count' |
| A11 | components/common.jsx | NotificationBell | 159 | api | '/notifications' |
| A12 | components/common.jsx | NotificationBell | 166 | api | '/notifications/read-all' |
| A13 | components/common.jsx | NotificationBell | 176 | button | {unread ? 'Notifications, ${unread} unread' : 'Notifications'} |
| A14 | components/common.jsx | NotificationBell | 182 | button | {markAll} |
| A15 | components/common.jsx | NotificationBell | 187 | Link | {() => { setOpen(false); if (!n.is_read) api('/notifications/${n.id}/read', { method: 'POST' }).then(() => setUnread((u) => Math.max(0, u - 1))); }} |
| A16 | components/common.jsx | NotificationBell | 187 | api | '/notifications/${n.id}/read' |
| A17 | components/layouts.jsx | PublicLayout | 51 | button | {menuOpen ? 'Close navigation menu' : 'Open navigation menu'} |
| A18 | components/layouts.jsx | resend | 210 | api | '/auth/resend-verification' |
| A19 | components/layouts.jsx | VerifyEmailBanner | 218 | button | {resend} |
| A20 | components/layouts.jsx | AppShell | 236 | div | {() => setOpen(false)} |
| A21 | components/layouts.jsx | AppShell | 266 | button | {() => { signOut(); navigate('/'); }} |
| A22 | components/layouts.jsx | AppShell | 276 | button | {open ? 'Close menu' : 'Open menu'} |
| A23 | components/Wizard.jsx | Wizard | 24 | button | {() => onGo(s.id)} |
| A24 | components/Wizard.jsx | StepPanel | 47 | button | {onBack} |
| A25 | components/Wizard.jsx | StepPanel | 48 | button | {last ? undefined : onNext} |
| A26 | pages/Account.jsx | submit | 36 | api | '/auth/profile' |
| A27 | pages/Account.jsx | ProfileForm | 45 | form | {submit} |
| A28 | pages/Account.jsx | ProfileForm | 54 | button | submit |
| A29 | pages/Account.jsx | submit | 72 | api | '/auth/change-password' |
| A30 | pages/Account.jsx | PasswordForm | 82 | form | {submit} |
| A31 | pages/Account.jsx | PasswordForm | 90 | button | submit |
| A32 | pages/AdminDashboard.jsx | Queue | 34 | api | '/admin/${kind}?status=${status}' |
| A33 | pages/AdminDashboard.jsx | Queue | 53 | button | {() => setStatus(value)} |
| A34 | pages/AdminDashboard.jsx | Queue | 66 | button | {() => setSelected(r.id)} |
| A35 | pages/AdminDashboard.jsx | RejectDialog | 98 | button | {onClose} |
| A36 | pages/AdminDashboard.jsx | RejectDialog | 99 | button | {() => onConfirm(reason.trim())} |
| A37 | pages/AdminDashboard.jsx | SupplierReview | 117 | api | '/admin/suppliers/${id}' |
| A38 | pages/AdminDashboard.jsx | act | 121 | api | '/admin/suppliers/${id}/${path}' |
| A39 | pages/AdminDashboard.jsx | SupplierReview | 176 | button | {() => act('start-verification', undefined, 'Verification started')} |
| A40 | pages/AdminDashboard.jsx | SupplierReview | 192 | button | {() => act('verify', { checklist }, 'Supplier verified')} |
| A41 | pages/AdminDashboard.jsx | SupplierReview | 195 | button | {() => setRejecting(true)} |
| A42 | pages/AdminDashboard.jsx | HospitalReview | 215 | api | '/admin/hospitals/${id}' |
| A43 | pages/AdminDashboard.jsx | act | 219 | api | '/admin/hospitals/${id}/${path}' |
| A44 | pages/AdminDashboard.jsx | HospitalReview | 244 | button | {() => act('verify', undefined, 'Hospital verified')} |
| A45 | pages/AdminDashboard.jsx | HospitalReview | 245 | button | {() => setRejecting(true)} |
| A46 | pages/HospitalDashboard.jsx | HospitalDashboard | 29 | useLoad | '/summary' |
| A47 | pages/HospitalDashboard.jsx | HospitalDashboard | 31 | api | '/hospitals/me' |
| A48 | pages/HospitalDashboard.jsx | requestVerification | 38 | api | '/hospitals/me/request-verification' |
| A49 | pages/HospitalDashboard.jsx | HospitalDashboard | 69 | button | {requestVerification} |
| A50 | pages/Login.jsx | submit | 22 | api | '/auth/login' |
| A51 | pages/Login.jsx | Login | 44 | form | {submit} |
| A52 | pages/Login.jsx | Login | 53 | button | submit |
| A53 | pages/Marketplace.jsx | Marketplace | 11 | useLoad | '/categories' |
| A54 | pages/Marketplace.jsx | Marketplace | 23 | api | '/products?${key}' |
| A55 | pages/Marketplace.jsx | Marketplace | 36 | form | {(e) => { e.preventDefault(); set('q', q.trim()); }} |
| A56 | pages/Marketplace.jsx | Marketplace | 70 | button | {() => { setQ(''); setParams({}); }} |
| A57 | pages/Marketplace.jsx | Marketplace | 92 | button | {() => set('page', String(result.page - 1))} |
| A58 | pages/Marketplace.jsx | Marketplace | 94 | button | {() => set('page', String(result.page + 1))} |
| A59 | pages/PasswordReset.jsx | submit | 36 | api | '/auth/forgot-password' |
| A60 | pages/PasswordReset.jsx | ForgotPassword | 45 | button | {() => setSent(false)} |
| A61 | pages/PasswordReset.jsx | ForgotPassword | 52 | form | {submit} |
| A62 | pages/PasswordReset.jsx | ForgotPassword | 55 | button | submit |
| A63 | pages/PasswordReset.jsx | submit | 82 | api | '/auth/reset-password' |
| A64 | pages/PasswordReset.jsx | ResetPassword | 92 | form | {submit} |
| A65 | pages/PasswordReset.jsx | ResetPassword | 96 | button | submit |
| A66 | pages/ProductPage.jsx | ProductPage | 14 | useLoad | '/products/${slug}' |
| A67 | pages/ProductPage.jsx | addToCart | 40 | api | '/cart/items' |
| A68 | pages/ProductPage.jsx | negotiate | 48 | api | '/negotiations' |
| A69 | pages/ProductPage.jsx | ProductPage | 59 | button | {'Photo ${i + 1}'} |
| A70 | pages/ProductPage.jsx | ProductPage | 88 | button | {addToCart} |
| A71 | pages/ProductPage.jsx | ProductPage | 89 | button | {() => { if (qtyInvalid) { setProblem('Quantity must be a whole number between ${minQty} and 100,000.'); return; } setProblem(''); setOffer({ amount: '', note: '' }); setOfferError({}); setOfferOpen(true); }} |
| A72 | pages/ProductPage.jsx | ProductPage | 90 | Link | {(e) => { if (qtyInvalid) { e.preventDefault(); setProblem('Quantity must be a whole number between ${minQty} and 100,000.'); } }} |
| A73 | pages/ProductPage.jsx | ProductPage | 124 | form | {negotiate} |
| A74 | pages/ProductPage.jsx | ProductPage | 129 | button | {() => setOfferOpen(false)} |
| A75 | pages/ProductPage.jsx | ProductPage | 129 | button | submit |
| A76 | pages/RegisterHospital.jsx | RegisterHospital | 45 | api | '/terms/buyer' |
| A77 | pages/RegisterHospital.jsx | submit | 82 | api | '/auth/register/hospital' |
| A78 | pages/RegisterHospital.jsx | RegisterHospital | 101 | form | {submit} |
| A79 | pages/RegisterSupplier.jsx | RegisterSupplier | 66 | api | '/categories' |
| A80 | pages/RegisterSupplier.jsx | RegisterSupplier | 67 | api | '/terms/supplier' |
| A81 | pages/RegisterSupplier.jsx | submit | 117 | api | '/auth/register/supplier' |
| A82 | pages/RegisterSupplier.jsx | RegisterSupplier | 140 | form | {submit} |
| A83 | pages/SupplierDashboard.jsx | SupplierDashboard | 28 | useLoad | '/summary' |
| A84 | pages/SupplierDashboard.jsx | SupplierDashboard | 35 | api | '/suppliers/me' |
| A85 | pages/SupplierDashboard.jsx | SupplierDashboard | 35 | api | '/suppliers/me/checklist' |
| A86 | pages/SupplierDashboard.jsx | reapply | 43 | api | '/suppliers/me/reapply' |
| A87 | pages/SupplierDashboard.jsx | SupplierDashboard | 70 | button | {reapply} |
| A88 | pages/VerifyEmail.jsx | VerifyEmail | 20 | api | '/auth/verify-email' |
| A89 | components/errors/ErrorState.jsx | Action | 44 | button | {action.onClick} |
| A90 | pages/admin/Admin.jsx | AdminHome | 13 | useLoad | '/admin/stats' |
| A91 | pages/admin/Admin.jsx | ProductApproval | 38 | useLoad | '/admin/products?status=${status}' |
| A92 | pages/admin/Admin.jsx | ProductApproval | 43 | button | {() => { setStatus(v); setSel(null); }} |
| A93 | pages/admin/Admin.jsx | ProductApproval | 50 | button | {() => setSel(p.id)} |
| A94 | pages/admin/Admin.jsx | ProductReview | 61 | useLoad | '/admin/products/${id}' |
| A95 | pages/admin/Admin.jsx | ProductReview | 77 | button | {() => api('/admin/products/${id}/approve', { method: 'POST' }).then(() => { toast('Product approved'); onDone(); }).catch((e) => toast(e.message, 'bad'))} |
| A96 | pages/admin/Admin.jsx | ProductReview | 77 | api | '/admin/products/${id}/approve' |
| A97 | pages/admin/Admin.jsx | ProductReview | 78 | button | {() => setReject(true)} |
| A98 | pages/admin/Admin.jsx | ProductReview | 81 | ReasonDialog | Send back to the supplier |
| A99 | pages/admin/Admin.jsx | ProductReview | 81 | api | '/admin/products/${id}/reject' |
| A100 | pages/admin/Admin.jsx | ManualOrders | 89 | useLoad | '/admin/manual-requests${status ? '?status=${status}' : ''}' |
| A101 | pages/admin/Admin.jsx | ManualOrders | 93 | api | '/admin/manual-requests/${r.id}' |
| A102 | pages/admin/Admin.jsx | ManualOrders | 96 | button | {() => setCustom(true)} |
| A103 | pages/admin/Admin.jsx | ManualOrders | 97 | button | {() => setStatus(v)} |
| A104 | pages/admin/Admin.jsx | ManualOrders | 107 | button | {() => mark(r, 'contacted')} |
| A105 | pages/admin/Admin.jsx | ManualOrders | 108 | button | {() => setConvert(r)} |
| A106 | pages/admin/Admin.jsx | ManualOrders | 109 | button | {() => mark(r, 'closed')} |
| A107 | pages/admin/Admin.jsx | go | 126 | api | '/admin/orders' |
| A108 | pages/admin/Admin.jsx | ConvertDialog | 132 | form | {go} |
| A109 | pages/admin/Admin.jsx | ConvertDialog | 137 | button | {onClose} |
| A110 | pages/admin/Admin.jsx | ConvertDialog | 137 | button | submit |
| A111 | pages/admin/Admin.jsx | CustomOrder | 145 | useLoad | open ? '/admin/lookup/hospitals' : null |
| A112 | pages/admin/Admin.jsx | CustomOrder | 146 | useLoad | open ? '/admin/lookup/suppliers' : null |
| A113 | pages/admin/Admin.jsx | go | 157 | api | '/admin/orders' |
| A114 | pages/admin/Admin.jsx | CustomOrder | 163 | form | {go} |
| A115 | pages/admin/Admin.jsx | CustomOrder | 173 | button | {() => setItems(items.filter((x) => x.key !== it.key))} |
| A116 | pages/admin/Admin.jsx | CustomOrder | 175 | button | {() => setItems([...items, blankItem()])} |
| A117 | pages/admin/Admin.jsx | CustomOrder | 182 | button | {onClose} |
| A118 | pages/admin/Admin.jsx | CustomOrder | 182 | button | submit |
| A119 | pages/admin/Admin.jsx | Payouts | 191 | useLoad | '/admin/payouts?status=${status}' |
| A120 | pages/admin/Admin.jsx | release | 198 | api | '/admin/payouts/${sel.id}/release' |
| A121 | pages/admin/Admin.jsx | Payouts | 203 | button | {() => setStatus(v)} |
| A122 | pages/admin/Admin.jsx | Payouts | 212 | button | {() => { setSel(p); setRef(''); setErr(''); }} |
| A123 | pages/admin/Admin.jsx | Payouts | 214 | form | {release} |
| A124 | pages/admin/Admin.jsx | Payouts | 217 | button | {() => setSel(null)} |
| A125 | pages/admin/Admin.jsx | Payouts | 217 | button | submit |
| A126 | pages/admin/Admin.jsx | Disputes | 227 | useLoad | '/admin/disputes?status=${status}' |
| A127 | pages/admin/Admin.jsx | go | 237 | api | '/admin/disputes/${sel.id}/resolve' |
| A128 | pages/admin/Admin.jsx | reconcile | 244 | api | '/admin/disputes/${d.id}/reconcile-refunds' |
| A129 | pages/admin/Admin.jsx | Disputes | 252 | button | {() => setStatus(v)} |
| A130 | pages/admin/Admin.jsx | Disputes | 280 | button | {() => reconcile(d)} |
| A131 | pages/admin/Admin.jsx | Disputes | 281 | button | {() => { setSel(d); setResolution(refunds.length ? 'refund' : 'release'); setNote(d.resolution_note &#124;&#124; ''); setErr(''); }} |
| A132 | pages/admin/Admin.jsx | Disputes | 287 | form | {go} |
| A133 | pages/admin/Admin.jsx | Disputes | 296 | button | {() => setSel(null)} |
| A134 | pages/admin/Admin.jsx | Disputes | 296 | button | submit |
| A135 | pages/admin/Admin.jsx | PlatformSettings | 305 | useLoad | '/admin/settings' |
| A136 | pages/admin/Admin.jsx | save | 313 | api | '/admin/settings/${k}' |
| A137 | pages/admin/Admin.jsx | PlatformSettings | 323 | button | {() => save(s.setting_key)} |
| A138 | pages/admin/Users.jsx | Users | 35 | useLoad | '/admin/users${query ? '?${query}' : ''}' |
| A139 | pages/admin/Users.jsx | act | 38 | api | path |
| A140 | pages/admin/Users.jsx | setRole | 42 | api | '/admin/users/${u.id}/role' |
| A141 | pages/admin/Users.jsx | Users | 50 | button | {() => setAdding(true)} |
| A142 | pages/admin/Users.jsx | Users | 55 | button | {() => setTab(t.key)} |
| A143 | pages/admin/Users.jsx | Users | 104 | button | {() => act('/admin/users/${u.id}/activate', 'Account is active again')} |
| A144 | pages/admin/Users.jsx | Users | 107 | button | {() => act('/admin/users/${u.id}/send-reset', (o) => (o.emailed ? 'Reset link emailed' : 'Link created, but email is not set up (see server console)'))} |
| A145 | pages/admin/Users.jsx | Users | 108 | button | {() => setSuspend(u)} |
| A146 | pages/admin/Users.jsx | Users | 120 | ReasonDialog | {'Suspend ${suspend?.full_name &#124;&#124; ''}?'} |
| A147 | pages/admin/Users.jsx | Users | 122 | api | '/admin/users/${suspend.id}/suspend' |
| A148 | pages/admin/Users.jsx | submit | 137 | api | '/admin/users' |
| A149 | pages/admin/Users.jsx | AddAdmin | 146 | form | {submit} |
| A150 | pages/admin/Users.jsx | AddAdmin | 156 | button | {onClose} |
| A151 | pages/admin/Users.jsx | AddAdmin | 157 | button | submit |
| A152 | pages/hospital/Cart.jsx | Cart | 12 | useLoad | '/cart' |
| A153 | pages/hospital/Cart.jsx | setQty | 25 | api | '/cart/items/${line.id}' |
| A154 | pages/hospital/Cart.jsx | remove | 27 | api | '/cart/items/${line.id}' |
| A155 | pages/hospital/Cart.jsx | checkout | 32 | api | '/cart/checkout' |
| A156 | pages/hospital/Cart.jsx | Cart | 86 | input | {'Quantity for ${i.name}'} |
| A157 | pages/hospital/Cart.jsx | Cart | 90 | button | {() => remove(i)} |
| A158 | pages/hospital/Cart.jsx | Cart | 104 | form | {checkout} |
| A159 | pages/hospital/Cart.jsx | Cart | 114 | button | submit |
| A160 | pages/hospital/Rfqs.jsx | RfqList | 10 | useLoad | '/rfqs' |
| A161 | pages/hospital/Rfqs.jsx | RfqNew | 34 | useLoad | '/categories' |
| A162 | pages/hospital/Rfqs.jsx | submit | 50 | api | '/rfqs' |
| A163 | pages/hospital/Rfqs.jsx | RfqNew | 58 | form | {submit} |
| A164 | pages/hospital/Rfqs.jsx | RfqNew | 75 | button | {() => setItems(items.filter((x) => x.key !== it.key))} |
| A165 | pages/hospital/Rfqs.jsx | RfqNew | 80 | button | {() => setItems([...items, newItem()])} |
| A166 | pages/hospital/Rfqs.jsx | RfqNew | 97 | button | submit |
| A167 | pages/hospital/Rfqs.jsx | RfqDetail | 105 | useLoad | '/rfqs/${id}' |
| A168 | pages/hospital/Rfqs.jsx | accept | 120 | api | '/rfqs/${id}/accept' |
| A169 | pages/hospital/Rfqs.jsx | RfqDetail | 177 | button | {'Accept quotation from ${q.company_name}'} |
| A170 | pages/hospital/Rfqs.jsx | RfqDetail | 185 | button | {() => setCancel(true)} |
| A171 | pages/hospital/Rfqs.jsx | RfqDetail | 186 | ReasonDialog | Cancel this RFQ |
| A172 | pages/hospital/Rfqs.jsx | RfqDetail | 186 | api | '/rfqs/${id}/cancel' |
| A173 | pages/hospital/Team.jsx | Team | 20 | useLoad | '/team' |
| A174 | pages/hospital/Team.jsx | call | 25 | api | path |
| A175 | pages/hospital/Team.jsx | setRole | 29 | api | '/team/${m.id}/role' |
| A176 | pages/hospital/Team.jsx | Team | 40 | button | {() => setInviting(true)} |
| A177 | pages/hospital/Team.jsx | Team | 73 | button | {() => call('/team/${m.id}/resend', {}, sent)} |
| A178 | pages/hospital/Team.jsx | Team | 75 | button | {() => call('/team/${m.id}/reactivate', {}, (o) => (o.emailed === null ? 'Added back' : sent(o)))} |
| A179 | pages/hospital/Team.jsx | Team | 76 | button | {() => setConfirm(m)} |
| A180 | pages/hospital/Team.jsx | Team | 97 | button | {() => setConfirm(null)} |
| A181 | pages/hospital/Team.jsx | Team | 98 | button | {async () => { const m = confirm; setConfirm(null); await call('/team/${m.id}/deactivate', {}, m.status === 'invited' ? 'Invitation cancelled' : 'Removed from the team'); }} |
| A182 | pages/hospital/Team.jsx | submit | 117 | api | '/team/invite' |
| A183 | pages/hospital/Team.jsx | Invite | 123 | form | {submit} |
| A184 | pages/hospital/Team.jsx | Invite | 133 | button | {onClose} |
| A185 | pages/hospital/Team.jsx | Invite | 134 | button | submit |
| A186 | pages/shared/Negotiations.jsx | NegotiationsList | 9 | useLoad | '/negotiations' |
| A187 | pages/shared/Negotiations.jsx | NegotiationDetail | 37 | useLoad | '/negotiations/${id}' |
| A188 | pages/shared/Negotiations.jsx | post | 53 | api | '/negotiations/${id}/messages' |
| A189 | pages/shared/Negotiations.jsx | toCart | 58 | api | '/cart/items/negotiated' |
| A190 | pages/shared/Negotiations.jsx | close | 63 | api | '/negotiations/${id}/close' |
| A191 | pages/shared/Negotiations.jsx | NegotiationDetail | 90 | button | {toCart} |
| A192 | pages/shared/Negotiations.jsx | NegotiationDetail | 95 | button | {() => post({ accept: true }, 'Offer accepted')} |
| A193 | pages/shared/Negotiations.jsx | NegotiationDetail | 96 | form | {(e) => { e.preventDefault(); post({ offer_amount: offer &#124;&#124; undefined, note: note &#124;&#124; undefined }, 'Sent'); }} |
| A194 | pages/shared/Negotiations.jsx | NegotiationDetail | 99 | button | submit |
| A195 | pages/shared/Negotiations.jsx | NegotiationDetail | 99 | button | {close} |
| A196 | pages/shared/Orders.jsx | OrdersList | 12 | useLoad | '/orders${status ? '?status=${status}' : ''}' |
| A197 | pages/shared/Orders.jsx | OrdersList | 17 | button | {() => setStatus(v)} |
| A198 | pages/shared/Orders.jsx | OrderDetail | 57 | useLoad | '/orders/${id}' |
| A199 | pages/shared/Orders.jsx | run | 77 | api | '/orders/${id}/${path}' |
| A200 | pages/shared/Orders.jsx | startPayment | 84 | api | '/orders/${id}/pay' |
| A201 | pages/shared/Orders.jsx | startPayment | 91 | api | '/payments/verify' |
| A202 | pages/shared/Orders.jsx | mockPay | 108 | api | '/payments/mock-capture' |
| A203 | pages/shared/Orders.jsx | recordPayment | 122 | api | '/admin/orders/${id}/payments' |
| A204 | pages/shared/Orders.jsx | OrderDetail | 145 | button | {() => run('confirm', {}, 'Order confirmed')} |
| A205 | pages/shared/Orders.jsx | OrderDetail | 146 | button | {() => setDialog('reject')} |
| A206 | pages/shared/Orders.jsx | OrderDetail | 147 | button | {() => startPayment(false)} |
| A207 | pages/shared/Orders.jsx | OrderDetail | 148 | button | {() => startPayment(true)} |
| A208 | pages/shared/Orders.jsx | OrderDetail | 149 | button | {() => setDialog('dispatch')} |
| A209 | pages/shared/Orders.jsx | OrderDetail | 150 | button | {() => run('mark-delivered', {}, 'Marked as delivered')} |
| A210 | pages/shared/Orders.jsx | OrderDetail | 151 | button | {() => run('mark-installed', {}, 'Marked as installed')} |
| A211 | pages/shared/Orders.jsx | OrderDetail | 152 | button | {() => run('confirm-delivery', {}, 'Delivery confirmed')} |
| A212 | pages/shared/Orders.jsx | OrderDetail | 153 | button | {() => run('confirm-installation', {}, 'Installation confirmed')} |
| A213 | pages/shared/Orders.jsx | OrderDetail | 154 | button | {() => setDialog('dispute')} |
| A214 | pages/shared/Orders.jsx | OrderDetail | 155 | button | {() => setDialog('cancel')} |
| A215 | pages/shared/Orders.jsx | OrderDetail | 156 | button | {() => { setRec({ amount: String(balance), reference: '', method: 'bank_transfer' }); setRecErr({}); setDialog('record'); }} |
| A216 | pages/shared/Orders.jsx | OrderDetail | 219 | button | {() => openPdf('/orders/${o.id}/invoice').catch((e) => toast(e.message, 'bad'))} |
| A217 | pages/shared/Orders.jsx | OrderDetail | 219 | openPdf | '/orders/${o.id}/invoice' |
| A218 | pages/shared/Orders.jsx | OrderDetail | 231 | ReasonDialog | Decline this order |
| A219 | pages/shared/Orders.jsx | OrderDetail | 231 | api | '/orders/${id}/reject' |
| A220 | pages/shared/Orders.jsx | OrderDetail | 232 | ReasonDialog | Cancel this order |
| A221 | pages/shared/Orders.jsx | OrderDetail | 232 | api | '/orders/${id}/cancel' |
| A222 | pages/shared/Orders.jsx | OrderDetail | 233 | ReasonDialog | Report a problem |
| A223 | pages/shared/Orders.jsx | OrderDetail | 233 | api | '/orders/${id}/dispute' |
| A224 | pages/shared/Orders.jsx | OrderDetail | 236 | form | {dispatch} |
| A225 | pages/shared/Orders.jsx | OrderDetail | 241 | button | {() => setDialog('')} |
| A226 | pages/shared/Orders.jsx | OrderDetail | 241 | button | submit |
| A227 | pages/shared/Orders.jsx | OrderDetail | 249 | button | {() => setDialog('')} |
| A228 | pages/shared/Orders.jsx | OrderDetail | 249 | button | {mockPay} |
| A229 | pages/shared/Orders.jsx | OrderDetail | 254 | form | {recordPayment} |
| A230 | pages/shared/Orders.jsx | OrderDetail | 260 | button | {() => setDialog('')} |
| A231 | pages/shared/Orders.jsx | OrderDetail | 260 | button | submit |
| A232 | pages/shared/Reports.jsx | Reports | 38 | useLoad | '/reports/summary?from=${range.from}&to=${range.to}' |
| A233 | pages/shared/Reports.jsx | download | 44 | downloadFile | '/reports/orders.xlsx?from=${range.from}&to=${range.to}' |
| A234 | pages/shared/Reports.jsx | Reports | 55 | button | {download} |
| A235 | pages/shared/Reports.jsx | Reports | 60 | button | {() => pick(p)} |
| A236 | pages/shared/Service.jsx | WarrantyList | 9 | useLoad | '/warranties' |
| A237 | pages/shared/Service.jsx | save | 37 | api | '/warranties/${w.id}' |
| A238 | pages/shared/Service.jsx | WarrantyRow | 48 | button | {save} |
| A239 | pages/shared/Service.jsx | WarrantyRow | 48 | button | {() => setEdit(false)} |
| A240 | pages/shared/Service.jsx | WarrantyRow | 49 | button | {() => setEdit(true)} |
| A241 | pages/shared/Service.jsx | ServiceList | 56 | useLoad | '/service-requests' |
| A242 | pages/shared/Service.jsx | ServiceNew | 78 | useLoad | '/warranties' |
| A243 | pages/shared/Service.jsx | submit | 88 | api | '/service-requests' |
| A244 | pages/shared/Service.jsx | ServiceNew | 94 | form | {submit} |
| A245 | pages/shared/Service.jsx | ServiceNew | 103 | button | submit |
| A246 | pages/shared/Service.jsx | ServiceDetail | 111 | useLoad | '/service-requests/${id}' |
| A247 | pages/shared/Service.jsx | send | 122 | api | '/service-requests/${id}/updates' |
| A248 | pages/shared/Service.jsx | close | 127 | api | '/service-requests/${id}/close' |
| A249 | pages/shared/Service.jsx | ServiceDetail | 139 | form | {send} |
| A250 | pages/shared/Service.jsx | ServiceDetail | 142 | button | submit |
| A251 | pages/shared/Service.jsx | ServiceDetail | 142 | button | {close} |
| A252 | pages/supplier/Products.jsx | ProductList | 10 | useLoad | '/supplier/products' |
| A253 | pages/supplier/Products.jsx | ProductList | 12 | api | '/supplier/products/${id}${path}' |
| A254 | pages/supplier/Products.jsx | ProductList | 33 | button | {() => act(p.id, '/submit', 'Sent for approval')} |
| A255 | pages/supplier/Products.jsx | ProductList | 34 | button | {() => act(p.id, '/deactivate', 'Taken offline')} |
| A256 | pages/supplier/Products.jsx | ProductList | 35 | button | {() => act(p.id, '/activate', 'Back online')} |
| A257 | pages/supplier/Products.jsx | ProductForm | 52 | useLoad | '/supplier/products/categories' |
| A258 | pages/supplier/Products.jsx | ProductForm | 64 | api | '/supplier/products/${id}' |
| A259 | pages/supplier/Products.jsx | save | 84 | api | editing ? '/supplier/products/${id}' : '/supplier/products' |
| A260 | pages/supplier/Products.jsx | ProductForm | 96 | form | {save} |
| A261 | pages/supplier/Products.jsx | ProductForm | 133 | button | Remove this row |
| A262 | pages/supplier/Products.jsx | ProductForm | 136 | button | {() => setSpecs([...specs, { k: '', v: '' }])} |
| A263 | pages/supplier/Products.jsx | ProductForm | 142 | button | {() => setImages(images.filter((x) => x !== u))} |
| A264 | pages/supplier/Products.jsx | ProductForm | 146 | button | {() => setDocs(docs.filter((x) => x !== d))} |
| A265 | pages/supplier/Products.jsx | ProductForm | 153 | button | submit |
| A266 | pages/supplier/Products.jsx | go | 184 | api | '/supplier/products/${id}/price-stock' |
| A267 | pages/supplier/Products.jsx | QuickUpdate | 188 | form | {go} |
| A268 | pages/supplier/Products.jsx | QuickUpdate | 195 | button | submit |
| A269 | pages/supplier/Rfqs.jsx | SupplierRfqList | 12 | useLoad | '/supplier/rfqs' |
| A270 | pages/supplier/Rfqs.jsx | SupplierRfqDetail | 36 | useLoad | '/supplier/rfqs/${id}' |
| A271 | pages/supplier/Rfqs.jsx | SupplierRfqDetail | 57 | button | {() => api('/supplier/rfqs/${id}/withdraw', { method: 'POST' }).then(() => { toast('Quotation withdrawn'); reload(); }).catch((e) => toast(e.message, 'bad'))} |
| A272 | pages/supplier/Rfqs.jsx | SupplierRfqDetail | 57 | api | '/supplier/rfqs/${id}/withdraw' |
| A273 | pages/supplier/Rfqs.jsx | SupplierRfqDetail | 58 | ReasonDialog | Decline this RFQ |
| A274 | pages/supplier/Rfqs.jsx | SupplierRfqDetail | 58 | api | '/supplier/rfqs/${id}/decline' |
| A275 | pages/supplier/Rfqs.jsx | submit | 92 | api | '/supplier/rfqs/${rfqId}/quote' |
| A276 | pages/supplier/Rfqs.jsx | QuoteForm | 97 | form | {submit} |
| A277 | pages/supplier/Rfqs.jsx | QuoteForm | 134 | button | submit |
| A278 | pages/supplier/Rfqs.jsx | QuoteForm | 134 | button | {onDecline} |
