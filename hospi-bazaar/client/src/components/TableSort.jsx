
import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function useTableSort(columns, { enabled = true, busy = false } = {}) {
  const [order, setOrder] = useState(null);
  function toggle(key) {
    setOrder(previous => ({ key, descending: previous?.key === key && !previous.descending }));
  }
  function rows(items) {
    if (!enabled || busy || !order || !columns[order.key]) return items;
    const value = columns[order.key];
    return items.map(item => ({ item, key: value(item) })).sort((a, b) => {
      const missing = key => key == null || key === '' || Number.isNaN(key);
      if (missing(a.key) || missing(b.key)) return Number(missing(a.key)) - Number(missing(b.key));
      const comparison = typeof a.key === 'number' && typeof b.key === 'number'
        ? a.key - b.key : collator.compare(a.key, b.key);
      return order.descending ? -comparison : comparison;
    }).map(entry => entry.item);
  }
  return { enabled, busy, order, setOrder, toggle, rows };
}

export function SortHeader({ sort, column, children, className, filter }) {
  const active = sort.enabled && Boolean(column) && sort.order?.key === column;
  const direction = active ? (sort.order.descending ? 'descending' : 'ascending') : undefined;
  const Icon = active ? (sort.order.descending ? ArrowDown : ArrowUp) : ArrowUpDown;
  return <th scope="col" className={className} aria-sort={direction}>
    {sort.enabled && column ? <button type="button" className="table-sort" disabled={sort.busy}
      onClick={() => sort.toggle(column)}>{children}<Icon size={14} aria-hidden /></button> : children}
    {filter}
  </th>;
}

export function PageSortNote() {
  return <p className="table-sort-note muted small">Sort this page</p>;
}

export function PageSortSelect({ sort, columns, className }) {
  return <select className={`input ${className}`} aria-label="Sort this page" disabled={sort.busy}
    value={sort.order ? `${sort.order.key}-${sort.order.descending ? 'desc' : 'asc'}` : ''}
    onChange={event => {
      const [key, direction] = event.target.value.split('-');
      sort.setOrder(key ? { key, descending: direction === 'desc' } : null);
    }}>
    <option value="">Sort this page</option>
    {columns.flatMap(([key, label]) => [
      <option key={`${key}-asc`} value={`${key}-asc`}>{label} ↑</option>,
      <option key={`${key}-desc`} value={`${key}-desc`}>{label} ↓</option>,
    ])}
  </select>;
}

export const numericCell = value => value == null || value === '' ? null : Number(value);
