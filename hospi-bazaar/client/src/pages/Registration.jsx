import { Link } from 'react-router-dom';
import '../styles/registration.css';

const options = [
  { role: 'Buyer', title: 'Hospital / Clinic Signup', description: 'For procurement managers and clinical teams issuing RFQs and orders.', form: 'Hospital', to: '/register/hospital' },
  { role: 'Seller', title: 'Medical Supplier Signup', description: 'For manufacturers, dealers and distributors with GST and CDSCO MD-42.', form: 'Supplier', to: '/register/supplier' },
];

export default function Registration() {
  return (
    <section className="registration-chooser" aria-labelledby="registration-title">
      <div className="registration-chooser__card">
        <header>
          <h1 id="registration-title">Register on HospiBazaar</h1>
          <p className="muted">Choose your organization type to complete onboarding and compliance verification.</p>
        </header>
        <nav className="registration-chooser__options" aria-label="Registration options">
          {options.map(option => (
            <Link key={option.to} to={option.to}>
              <span className="registration-chooser__role">{option.role}</span>
              <h2>{option.title}</h2>
              <p className="small muted">{option.description}</p>
              <strong>Continue to {option.form} Form <span aria-hidden="true">→</span></strong>
            </Link>
          ))}
        </nav>
        <footer>
          <Link className="text-link" to="/login">Already registered? Sign in</Link>
          <Link className="text-link" to="/">Cancel</Link>
        </footer>
      </div>
    </section>
  );
}
