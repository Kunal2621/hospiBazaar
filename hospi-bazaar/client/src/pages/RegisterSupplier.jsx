import '../styles/register-supplier.css';
import { registrationErrors } from '../validation.js';
import { ValidatedForm } from '../components/ValidatedForm.jsx';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api.js';
import { useAuth, homeFor } from '../auth.jsx';
import { Wizard, StepPanel } from '../components/Wizard.jsx';
import { FileField } from '../components/common.jsx';
import { Alert, AreaField, CheckField, SelectField, TextField, focusFirstError, useFields } from '../components/ui.jsx';

const STEPS = [
  { id: 'company', label: 'Company' },
  { id: 'offer', label: 'What you supply' },
  { id: 'bank', label: 'Bank and documents' },
  { id: 'account', label: 'Your account' },
];

const STEP_FIELDS = {
  company: ['company_name', 'supplier_type', 'pan', 'gstin', 'phone', 'email', 'website', 'business_proof_type', 'business_proof_number', 'registered_address', 'city', 'state', 'pincode'],
  offer: ['has_own_factory', 'factory_address', 'trademark_number', 'brands', 'categories', 'states', 'service_capability_note'],
  bank: ['account_holder_name', 'account_number', 'ifsc', 'cancelled_cheque_url', 'documents'],
  account: ['full_name', 'user_email', 'user_mobile', 'password', 'terms_accepted'],
};
const stepOf = (field) => Object.keys(STEP_FIELDS).find((s) => STEP_FIELDS[s].includes(field));

const INITIAL = {
  company_name: '', supplier_type: 'manufacturer', pan: '', gstin: '', phone: '', email: '', website: '',
  business_proof_type: 'udyam', business_proof_number: '', registered_address: '', city: '', state: '', pincode: '',
  has_own_factory: true, factory_address: '', trademark_number: '', brands: '', states: '', service_capability_note: '',
  account_holder_name: '', account_number: '', ifsc: '', cancelled_cheque_url: '',
  full_name: '', user_email: '', user_mobile: '', password: '', terms_accepted: false,
};

const isDealerType = (t) => t === 'authorised_dealer' || t === 'distributor';

// Supporting documents asked for, by supplier type (spec §19).
const DOC_FIELDS = [
  { type: 'business_proof', label: 'Business proof' },
  { type: 'factory_license', label: 'Factory or manufacturing licence', show: (v) => !isDealerType(v.supplier_type) && v.has_own_factory },
  { type: 'trademark', label: 'Trademark registration', show: (v) => !isDealerType(v.supplier_type) && v.has_own_factory },
  { type: 'sourcing_invoice', label: 'Sample purchase invoice from your manufacturer', show: (v) => !isDealerType(v.supplier_type) && !v.has_own_factory },
  { type: 'dealer_authorisation', label: 'Dealer authorisation letter', show: (v) => isDealerType(v.supplier_type) },
  { type: 'iso_13485', label: 'ISO 13485 or CDSCO certificate', optional: true },
];

const SERVER_KEY = { 'user.full_name': 'full_name', 'user.email': 'user_email', 'user.mobile': 'user_mobile', 'user.password': 'password' };

export default function RegisterSupplier() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { values, bind: originalBind } = useFields(INITIAL);
  const [docUrls, setDocUrls] = useState({});
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [picked, setPicked] = useState([]);
  const [step, setStep] = useState('company');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [terms, setTerms] = useState(null);

  useEffect(() => {
    let active = true;
    api('/categories')
      .then((d) => { if (active) setCategories(Array.isArray(d.categories) ? d.categories : []); })
      .catch(() => {})
      .finally(() => { if (active) setCategoriesLoading(false); });
    api('/terms/supplier')
      .then((d) => { if (active) setTerms(d.terms); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const errorSteps = useMemo(() => new Set(Object.keys(errors).filter(k => errors[k]).map(stepOf).filter(Boolean)), [errors]);
  const idx = STEPS.findIndex((s) => s.id === step);
  const err = (name) => errors[name];
  const dealer = isDealerType(values.supplier_type);
  const togglePick = (id) => { setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); if (errors.categories) setErrors(e => ({ ...e, categories: undefined })); };

  function bind(name) {
    const field = originalBind(name);
    return {
      ...field,
      onBlur: () => {
        const problem = registrationErrors(values, [name])[name];
        setErrors(old => ({ ...old, [name]: problem }));
      },
      onChange: event => {
        field.onChange(event);
        const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
        const next = { ...values, [name]: value };
        setErrors(old => {
          const updated = { ...old };
          if (old[name]) updated[name] = registrationErrors(next, [name])[name];
          if (name === 'supplier_type' || name === 'has_own_factory') {
            delete updated.factory_address;
            delete updated.trademark_number;
            delete updated.documents;
          }
          return updated;
        });
      },
    };
  }

  function checkStep(id) {
    const missing = registrationErrors(values, STEP_FIELDS[id], picked);
    setErrors(old => {
      const updated = { ...old };
      for (const key of STEP_FIELDS[id]) delete updated[key];
      return { ...updated, ...missing };
    });
    if (!Object.keys(missing).length) return true;
    setStep(id);
    setFormError('Check the highlighted fields before continuing.');
    focusFirstError();
    return false;
  }
  const next = () => {
    if (checkStep(step)) {
      setFormError('');
      setStep(STEPS[idx + 1].id);
    }
  };

  async function submit(e) {
    e.preventDefault();
    if (step !== 'account') return next();
    for (const { id } of STEPS) if (!checkStep(id)) return;
    setBusy(true); setFormError('');
    const v = values;
    const ownFactory = !dealer && v.has_own_factory;
    const body = {
      supplier: {
        company_name: v.company_name, supplier_type: v.supplier_type, registered_address: v.registered_address,
        city: v.city, state: v.state, pincode: v.pincode, phone: v.phone, email: v.email, website: v.website,
        pan: v.pan, gstin: v.gstin, business_proof_type: v.business_proof_type, business_proof_number: v.business_proof_number,
        has_own_factory: ownFactory, factory_address: ownFactory ? v.factory_address : '',
        trademark_number: ownFactory ? v.trademark_number : '', service_capability_note: v.service_capability_note,
      },
      user: { full_name: v.full_name, email: v.user_email, mobile: v.user_mobile, password: v.password },
      categories: picked,
      brands: v.brands.split(',').map((b) => b.trim()).filter(Boolean),
      service_locations: v.states.split(',').map((s) => s.trim()).filter(Boolean).map((state) => ({ state })),
      bank: { account_holder_name: v.account_holder_name, account_number: v.account_number, ifsc: v.ifsc, cancelled_cheque_url: v.cancelled_cheque_url },
      documents: DOC_FIELDS.filter((d) => (!d.show || d.show(v)) && docUrls[d.type]).map((d) => ({ document_type: d.type, file_url: docUrls[d.type] })),
      terms_accepted: v.terms_accepted,
    };
    try {
      const data = await api('/auth/register/supplier', { method: 'POST', body });
      signIn(data);
      navigate(homeFor(data.user), { replace: true });
    } catch (ex) {
      if (ex instanceof ApiError) {
        const mapped = {};
        for (const [k, msg] of Object.entries(ex.fields || {})) {
          const key = SERVER_KEY[k] || k.replace(/^supplier\./, '').replace(/^bank\./, '');
          const group = key.split('.')[0];
          mapped[group === 'service_locations' ? 'states' : group] = msg;
        }
        setErrors(mapped);
        setFormError(Object.keys(mapped).length ? 'Some details need fixing. The steps marked with ! show where.' : ex.message);
        const order = (id) => STEPS.findIndex((s) => s.id === id);
        const first = Object.keys(mapped).map(stepOf).filter(Boolean).sort((a, b) => order(a) - order(b))[0];
        if (first) setStep(first);
        focusFirstError();
      } else setFormError('Something went wrong. Try again.');
    } finally { setBusy(false); }
  }

  const t = (label, name, extra = {}) => <TextField label={label} error={err(name)} {...bind(name)} {...extra} />;

  return (
    <div className="reg-sup">
      <div className="reg-sup__card">
        <div className="reg-sup__meta">
          <span className="reg-sup__pill" aria-live="polite">Step {idx + 1} of {STEPS.length}</span>
          <div className="reg-sup__progress" aria-hidden="true">
            {STEPS.map((s, i) => (
              <span
                key={s.id}
                className={
                  'reg-sup__bar' +
                  (errorSteps.has(s.id) ? ' reg-sup__bar--error' : i === idx ? ' reg-sup__bar--active' : i < idx ? ' reg-sup__bar--done' : '')
                }
              />
            ))}
          </div>
        </div>

        <ValidatedForm onSubmit={submit} noValidate className="reg-sup__form">
          <Wizard
            title="Apply as a supplier"
            intro="Our team reviews every application. You can list products and quote on RFQs once you are verified."
            steps={STEPS}
            current={step}
            onGo={id => { if (STEPS.findIndex(s => s.id === id) < idx || checkStep(step)) setStep(id); }}
            errorSteps={errorSteps}
          >
            <div className="reg-sup__body">
              {formError && (
                <div className="reg-sup__alert">
                  <Alert>{formError}</Alert>
                </div>
              )}

              {step === 'company' && (
                <StepPanel title="Company" description="Enter these exactly as they appear on your GST and PAN records." onNext={next}>
                  <div className="reg-sup__panel">
                    <div className="form-grid reg-sup__grid">
                      {t('Company name', 'company_name', { autoComplete: 'organization' })}
                      <SelectField label="Supplier type" error={err('supplier_type')} {...bind('supplier_type')}>
                        <option value="manufacturer">Manufacturer</option>
                        <option value="brand_oem">Brand owner or OEM</option>
                        <option value="authorised_dealer">Authorised dealer</option>
                        <option value="distributor">Distributor</option>
                      </SelectField>
                      <div className="reg-sup__upper">
                        {t('PAN', 'pan', { placeholder: 'AAACM1234B' })}
                      </div>
                      <div className="reg-sup__upper">
                        {t('GSTIN', 'gstin', { placeholder: '27AAACM1234B1Z5' })}
                      </div>
                      {t('Phone', 'phone', { type: 'tel', autoComplete: 'tel' })}
                      {t('Company email', 'email', { type: 'email' })}
                      {t('Website', 'website', { optional: true, placeholder: 'https://' })}
                      <div className="reg-sup__pair">
                        <SelectField label="Business proof" error={err('business_proof_type')} {...bind('business_proof_type')}>
                          <option value="udyam">Udyam (MSME) registration</option>
                          <option value="incorporation_certificate">Certificate of Incorporation</option>
                          <option value="shop_establishment">Shop and Establishment</option>
                          <option value="trade_license">Trade licence</option>
                        </SelectField>
                        {t('Business proof number', 'business_proof_number')}
                      </div>
                    </div>

                    <div className="reg-sup__subpanel">
                      <div className="form-grid form-grid--full reg-sup__full">
                        {t('Registered address', 'registered_address', { autoComplete: 'street-address' })}
                      </div>
                      <div className="form-grid reg-sup__grid reg-sup__grid--three">
                        {t('City', 'city')}
                        {t('State', 'state')}
                        {t('Pincode', 'pincode', { inputMode: 'numeric' })}
                      </div>
                    </div>
                  </div>
                </StepPanel>
              )}

              {step === 'offer' && (
                <StepPanel title="What you supply" description="Choose the categories you sell. Hospitals asking for these categories will see your quotations." onBack={() => setStep('company')} onNext={next}>
                  <div className="reg-sup__panel">
                    {!dealer && (
                      <div className="reg__section reg-sup__subpanel">
                        <h3 className="reg__section-title reg-sup__section-title">Manufacturing</h3>
                        <CheckField {...bind('has_own_factory')} checked={values.has_own_factory}>We manufacture in our own factory</CheckField>
                        {values.has_own_factory ? (
                          <div className="form-grid reg-sup__grid">
                            {t('Factory address', 'factory_address')}
                            {t('Trademark number', 'trademark_number', { optional: true, hint: 'Proof that the brand is yours' })}
                          </div>
                        ) : (
                          <p className="muted small reg-sup__hint">You will be asked for a sample purchase invoice from your manufacturer in the next step.</p>
                        )}
                      </div>
                    )}

                    <div className="reg__section reg-sup__section">
                      <h3 className="reg__section-title reg-sup__section-title">Categories</h3>
                      {err('categories') && <span id="category-error" className="field__error reg-sup__error">{err('categories')}</span>}
                      {categoriesLoading ? (
                        <p className="muted small reg-sup__state" role="status">Loading categories…</p>
                      ) : categories.length === 0 ? (
                        <p className="muted small reg-sup__state">No categories are available right now.</p>
                      ) : (
                        <div className="reg-sup__groups">
                          {categories.map((g) => (
                            <div key={g.id} className="reg__group reg-sup__group">
                              <span className="reg__group-name reg-sup__group-name">{g.name}</span>
                              <div className="choice-chips reg-sup__chips">
                                {g.children.map((c) => (
                                  <label key={c.id} className={`choice reg-sup__chip${picked.includes(c.id) ? ' reg-sup__chip--selected' : ''}`}>
                                    <input
                                      type="checkbox"
                                      aria-invalid={!!err('categories')}
                                      aria-describedby={err('categories') ? 'category-error' : undefined}
                                      checked={picked.includes(c.id)}
                                      onChange={() => togglePick(c.id)}
                                    />
                                    <span>{c.name}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="reg__section reg-sup__section">
                      <h3 className="reg__section-title reg-sup__section-title">Brands and service</h3>
                      <div className="form-grid reg-sup__grid">
                        {t('Brands you sell', 'brands', { optional: true, hint: 'Separate with commas' })}
                        {t('States where you provide service', 'states', { optional: true, hint: 'Separate with commas' })}
                      </div>
                      <div className="form-grid form-grid--full reg-sup__full">
                        <AreaField label="Service capability" optional hint="Service centres, technician availability, response times" error={err('service_capability_note')} {...bind('service_capability_note')} />
                      </div>
                    </div>
                  </div>
                </StepPanel>
              )}

              {step === 'bank' && (
                <StepPanel title="Bank and documents" description="Your bank account is used for payouts and refunds. It is shown to our verification team only." onBack={() => setStep('offer')} onNext={next}>
                  <div className="reg-sup__panel">
                    <div className="form-grid reg-sup__grid">
                      {t('Account holder name', 'account_holder_name')}
                      {t('Account number', 'account_number', { inputMode: 'numeric' })}
                      <div className="reg-sup__upper">
                        {t('IFSC', 'ifsc', { placeholder: 'HDFC0001234' })}
                      </div>
                      <FileField
                        label="Cancelled cheque"
                        registration
                        value={values.cancelled_cheque_url}
                        error={err('cancelled_cheque_url')}
                        hint="PDF, JPG or PNG, up to 10 MB. Only our verification team can open it."
                        onChange={(url) => bind('cancelled_cheque_url').onChange({ target: { value: url } })}
                      />
                    </div>

                    <div className="reg__section reg-sup__subpanel">
                      <h3 className="reg__section-title reg-sup__section-title">Supporting documents</h3>
                      {err('documents') && <span className="field__error reg-sup__error">{err('documents')}</span>}
                      <div className="form-grid reg-sup__grid">
                        {DOC_FIELDS.filter((d) => !d.show || d.show(values)).map((d) => (
                          <FileField
                            key={d.type}
                            label={`${d.label}${d.optional ? ' (optional)' : ''}`}
                            registration
                            value={docUrls[d.type] || ''}
                            onChange={(url) => { setDocUrls(u => ({ ...u, [d.type]: url })); setErrors(old => ({ ...old, documents: undefined })); }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </StepPanel>
              )}

              {step === 'account' && (
                <StepPanel title="Your account" description="You will be the account owner for this supplier." onBack={() => setStep('bank')} last busy={busy} nextLabel="Submit application">
                  <div className="reg-sup__panel">
                    <div className="form-grid reg-sup__grid">
                      {t('Your full name', 'full_name', { autoComplete: 'name' })}
                      {t('Your email', 'user_email', { type: 'email', autoComplete: 'email' })}
                      {t('Your mobile', 'user_mobile', { inputMode: 'numeric', autoComplete: 'tel-national' })}
                      {t('Password', 'password', { type: 'password', autoComplete: 'new-password', hint: 'At least 8 characters with a letter and a number' })}
                    </div>

                    <div className="reg-sup__consent">
                      <CheckField error={err('terms_accepted')} {...bind('terms_accepted')} checked={values.terms_accepted}>
                        I accept the {terms ? <a href={terms.document_url} target="_blank" rel="noreferrer">Terms &amp; Conditions (version {terms.version})</a> : 'Terms & Conditions'}
                      </CheckField>
                    </div>
                  </div>
                </StepPanel>
              )}

              <p className="muted small reg-sup__footer">Already registered? <Link to="/login">Sign in</Link></p>
            </div>
          </Wizard>
        </ValidatedForm>
      </div>
    </div>
  );
}
