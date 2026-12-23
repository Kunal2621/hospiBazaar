// Keys refer to endpoint fields. The server remains authoritative for permissions,
// availability, time, document ownership and all business calculations.
const required = (max, min = 1) => ({ max, min });
const optional = max => ({ max, optional: true });
const number = (min, max, integer = false, blank = false) => ({ number: true, min, max, integer, optional: blank });
const price = { ...number(0, 1e9), positive: true };
const pin = { pattern: /^\d{6}$/, message: 'Enter exactly 6 digits.' };
const mobile = { pattern: /^[6-9]\d{9}$/, message: 'Enter 10 digits starting with 6, 7, 8 or 9.' };
const email = {
  pattern: /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$/i,
  max: 190, message: 'Enter a valid email address.'
};
const password = {
  raw: true, min: 8, max: 100, pattern: /^(?=[\s\S]*[A-Za-z])(?=[\s\S]*[0-9])/,
  message: 'Include an English letter and a digit.'
};

export const rules = {
  hospital_name: required(200), company_name: required(200), registration_number: required(100),
  registered_address: required(500), city: required(100), state: required(100), pincode: pin,
  phone: { max: 20, pattern: /^\+?\d+(?:[ -]\d+)*$/, message: 'Use 8–15 digits, optional leading + and single spaces or hyphens.' },
  website: optional(255), email, user_email: email, contact_person_email: email,
  contact_person_name: required(150), contact_person_designation: required(100),
  mobile, contact_person_mobile: mobile, user_mobile: mobile, full_name: required(150),
  password, new_password: password, current_password: { raw: true, ...required(100) }, confirm: { raw: true },
  pan: { upper: true, pattern: /^[A-Z]{5}\d{4}[A-Z]$/, message: 'Use the PAN format ABCDE1234F.' },
  gstin: { upper: true, pattern: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, message: 'Use the GSTIN format 27ABCDE1234F1Z5.' },
  ifsc: { upper: true, pattern: /^[A-Z]{4}0[A-Z0-9]{6}$/, message: 'Use 4 letters, a zero and 6 letters or digits.' },
  account_number: { pattern: /^\d{6,20}$/, message: 'Enter 6–20 digits.' },
  account_holder_name: required(200), business_proof_number: required(100),
  factory_address: required(500), trademark_number: optional(100), service_capability_note: optional(2000),
  brands: { optional: true, count: 50, each: 150 }, states: { optional: true, count: 100, each: 100 },
  cancelled_cheque_url: { file: true }, terms_accepted: { consent: true },
  delivery_address: required(500), delivery_city: required(100), delivery_state: required(100), delivery_pincode: pin,
  title: required(250), item_name: required(250), quantity: number(1, 100000, true),
  category_id: { ...number(1, Infinity, true) }, id: number(1, Infinity, true),
  specifications: optional(4000), notes: { ...optional(4000), contact: true },
  required_within_days: number(0, 730, true, true), quotes_due_days: number(0, 90, true, true),
  warranty_years_required: number(0, 20, false, true), min_order_qty: number(1, 100000, true),
  lead_time_days: number(0, 100000, true, true), warranty_months: number(0, 100000, true, true),
  months: number(0, 240, true, true), optionalMonths: number(0, 240, true, true),
  delivery_days: number(1, 730, true), unit_price: price, gst_rate: number(0, 40, false, true),
  charge: number(0, Infinity, false, true), quoteCharge: number(0, 1e9, false, true),
  brand_model: optional(250), payment_terms: optional(500), service_terms: { ...optional(4000), contact: true },
  initial: price, counter: { ...price, optional: true }, note: { ...optional(1000), contact: true },
  name: required(250), brand: optional(150), model_number: optional(100), sku: optional(100), hsn_code: optional(10),
  short_description: { ...optional(500), contact: true }, description: { ...optional(8000), contact: true },
  new_brand: required(150), new_model_number: required(100), new_sku: required(100), new_hsn_code: required(10),
  new_short_description: { ...required(500), contact: true }, new_description: { ...required(8000), contact: true },
  new_gst_rate: { pattern: /^(12|18)$/, message: 'Choose 12% or 18% GST.' },
  dispatch_days: number(3, 15, true), product_warranty: number(6, 60, true),
  stock_quantity: number(0, 100000, true), optional_stock_quantity: number(0, 100000, true, true),
  transport_percent: number(0, 100), optional_transport_percent: number(0, 100, false, true),
  spec: { ...optional(300), contact: true }, q: optional(100), filter: number(0, Infinity, false, true),
  issue_summary: required(300, 5), details: optional(4000), required_service_details: required(4000), message: required(2000, 2),
  carrier_name: required(150), tracking_reference: optional(150), supplier_invoice_number: required(60),
  serial_number: optional(100), reference: required(100), bank_reference: required(100),
  amount: { ...number(0, 1e10), positive: true }, decision: required(2000, 5),
  reject: required(500, 5), dispute: required(2000, 10), cancel: optional(500), suspend: required(500),
  installation_date: { optional: true, date: true }, valid_until: { date: true }, from: { date: true }, to: { date: true },
  setting: required(255), numericSetting: { ...number(0, Infinity), length: 255 },
};

const numericSettings = new Set(['online_order_cap', 'negotiation_min_unit_price', 'negotiation_inactivity_days',
  'price_lock_hours', 'delivery_auto_confirm_days', 'platform_fee_percent', 'default_gst_rate', 'rfq_default_quote_days']);
export const settingRule = key => numericSettings.has(key) ? 'numericSetting' : 'setting';

// Mirrors the specific pre-order text checks from contactGuard.js.
function containsContact(value) {
  return /[a-z0-9._%+-]+\s*(?:@|\(\s*at\s*\)|\[\s*at\s*\])\s*[a-z0-9-]+(?:\s*(?:\.|\(\s*dot\s*\)|\[\s*dot\s*\])\s*[a-z0-9-]+)+/i.test(value)
    || /(?:https?:\/\/|www\.|\b(?:wa\.me|t\.me|bit\.ly)\b|\b[a-z0-9-]{2,}\.(?:com|in|co|net|org|io|me|app)\b)/i.test(value)
    || /\b(?:whats\s?app|telegram|signal app|skype)\b/i.test(value)
    || /\+?\d(?:[\s.\-()]{0,2}\d){9,}/.test(value);
}

export function calendarDate(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function validate(key, input, context = {}) {
  const rule = rules[key];
  if (!rule) return '';
  if (rule.consent) return input === true ? '' : 'Accept the Terms & Conditions to continue.';
  const raw = String(input ?? '');
  const value = rule.raw ? raw : rule.upper ? raw.trim().toUpperCase() : raw.trim();
  if (!value) {
    if (rule.optional && !(rule.number && raw.length)) return '';
    return rule.file ? 'Upload a cancelled cheque.' : 'This field is required.';
  }
  if (rule.number) {
    if (rule.length && value.length > rule.length) return 'Use at most 255 characters.';
    const n = Number(value);
    if (!Number.isFinite(n) || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value))
      return 'Enter a number without commas or other text.';
    if (rule.integer && !Number.isInteger(n)) return 'Enter a whole number.';
    const min = context.minimum ?? rule.min;
    if (rule.positive && n <= 0) return 'Enter an amount above zero.';
    if (n < min || n > rule.max) return Number.isFinite(rule.max) ? 'Enter a value from ' + min + ' to ' + rule.max + '.' : 'Enter at least ' + min + '.';
    if (key === 'initial' && n >= context.listed) return 'Offer less than the listed price.';
    if (key === 'counter' && n > context.listed) return 'Do not exceed the listed price.';
    if (key === 'amount' && n > context.balance + 0.005) return 'Enter no more than the outstanding balance.';
    return '';
  }
  if (rule.date && !calendarDate(value)) return 'Choose a valid calendar date.';
  if (key === 'valid_until' && context.today && value < context.today) return 'Choose today or a later date.';
  if (key === 'confirm' && value !== context.password) return 'The two passwords do not match.';
  if (key === 'new_password' && value === context.current) return 'Choose a different password.';
  if (value.length < rule.min) return 'Use at least ' + rule.min + ' characters.';
  if (value.length > rule.max) return 'Use at most ' + rule.max + ' characters.';
  if (rule.pattern && !rule.pattern.test(value)) return rule.message;
  if (key === 'phone' && !/^\d{8,15}$/.test(value.replace(/\D/g, ''))) return rule.message;
  if (rule.count) {
    const entries = value.split(',').map(s => s.trim()).filter(Boolean);
    if (entries.length > rule.count || entries.some(s => s.length > rule.each))
      return 'Enter up to ' + rule.count + ' entries of at most ' + rule.each + ' characters each.';
  }
  if (rule.contact && containsContact(value)) return 'Remove contact details and links before sending.';
  return '';
}

export function registrationErrors(values, fields, picked = []) {
  const errors = {};
  const factory = !['authorised_dealer', 'distributor'].includes(values.supplier_type) && values.has_own_factory;
  for (const key of fields) {
    if (!factory && ['factory_address', 'trademark_number'].includes(key)) continue;
    const problem = validate(key, values[key]);
    if (problem) errors[key] = problem;
    if (key === 'categories' && (!picked.length || picked.length > 50)) errors.categories = 'Choose 1–50 categories.';
  }
  return errors;
}

export function uploadProblem(file, imagesOnly = false) {
  const types = ['image/jpeg', 'image/png', 'image/webp'];
  if (!imagesOnly) types.push('application/pdf');
  if (!types.includes(file.type)) return imagesOnly ? 'Choose a JPG, PNG or WebP image.' : 'Choose a PDF, JPG, PNG or WebP file.';
  if (file.size > 10 * 1024 * 1024) return 'Choose a file no larger than 10 MB.';
  return '';
}
