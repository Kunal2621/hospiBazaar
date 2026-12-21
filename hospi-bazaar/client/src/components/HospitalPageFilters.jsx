import { label } from '../lib.js';

export default function HospitalPageFilters({ search, setSearch, status, setStatus, statuses, placeholder }) {
  const options = [...new Set([status, ...statuses].filter(Boolean))];
  return (
    <div className="hospital-page-filters">
      <label>Search this page
        <input type="search" className="input" value={search} placeholder={placeholder}
          onChange={event => setSearch(event.target.value)} />
      </label>
      <label>Status on this page
        <select className="input" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {options.map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select>
      </label>
    </div>
  );
}
