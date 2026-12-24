import { label } from '../lib.js';

export default function HospitalPageFilters({ search, setSearch, status, setStatus, statuses, placeholder, showStatus = true }) {
  return (
    <div className="hospital-page-filters">
      <label>Search this page
        <input type="search" className="input" value={search} placeholder={placeholder}
          onChange={event => setSearch(event.target.value)} />
      </label>
      {showStatus && <HospitalPageStatus {...{ status, setStatus, statuses }} />}
    </div>
  );
}

export function HospitalPageStatus({ status, setStatus, statuses }) {
  const options = [...new Set([status, ...statuses].filter(Boolean))];
  return <label className="table-status-filter">Status on this page
    <select className="input" value={status} onChange={event => setStatus(event.target.value)}>
      <option value="">All statuses</option>
      {options.map(value => <option key={value} value={value}>{label(value)}</option>)}
    </select>
  </label>;
}
