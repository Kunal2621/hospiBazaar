import '../../styles/admin-categories.css';
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { Alert, Dialog, Loading, SelectField, TextField, useToast } from '../../components/ui.jsx';
import { Empty, Pagination } from '../../components/common.jsx';
import { useLoad } from '../../lib.js';

const CATEGORY_PAGE_SIZE = 10;
const EMPTY_CATEGORY = { name: '', slug: '', parent_id: '', sort_order: '0', is_active: true };

export default function Categories() {
  const { data, error, failure, reload } = useLoad('/admin/categories');
  const toast = useToast();
  const [dialog, setDialog] = useState({ kind: 'none' });
  const [newCategory, setNewCategory] = useState(EMPTY_CATEGORY);
  const [editCategory, setEditCategory] = useState(EMPTY_CATEGORY);
  const editing = dialog.kind === 'edit';
  const [form, setForm] = editing ? [editCategory, setEditCategory] : [newCategory, setNewCategory];
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);

  const cats = data?.categories || [];
  const roots = cats.filter((c) => !c.parent_id);
  const pages = Math.ceil(cats.length / CATEGORY_PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(1, pages));
  const first = (currentPage - 1) * CATEGORY_PAGE_SIZE;

  function openEdit(c) {
    setEditCategory({
      name: c.name,
      slug: c.slug,
      parent_id: c.parent_id ? String(c.parent_id) : '',
      sort_order: String(c.sort_order ?? 0),
      is_active: Boolean(c.is_active),
    });
    setErrs({});
    setDialog({ kind: 'edit', category: c });
  }

  function closeEdit() {
    if (busy) return;
    setDialog({ kind: 'none' });
    setErrs({});
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrs({});
    try {
      const payload = {
        name: form.name.trim(),
        slug: form.slug.trim() || undefined,
        parent_id: form.parent_id ? Number(form.parent_id) : (editing ? null : undefined),
        sort_order: Number(form.sort_order) || 0,
        is_active: Boolean(form.is_active),
      };
      if (!editing) {
        await api('/admin/categories', { method: 'POST', body: payload });
        toast('Category created');
      } else {
        await api(`/admin/categories/${dialog.category.id}`, { method: 'PATCH', body: payload });
        toast('Category updated');
      }
      setDialog({ kind: 'none' });
      setForm(EMPTY_CATEGORY);
      reload();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrs(err.fields);
      else setErrs({ form: err.message });
    } finally {
      setBusy(false);
    }
  }

  const categoryForm = (
    <form className="stack adm-cats__form" onSubmit={submit}>
      <Alert>{errs.form}</Alert>
      <TextField label="Category name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errs.name} required maxLength={150} />
      <details open={editing || Boolean(errs.slug || errs.parent_id || errs.sort_order)}>
        <summary>Category options</summary>
        <div className="adm-cats__options">
          <TextField label="Slug" optional value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} error={errs.slug} hint="Leave blank to generate from name. Lowercase letters, numbers and hyphens." />
          <SelectField label="Parent group" value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })} error={errs.parent_id}>
            <option value="">None (top-level group)</option>
            {roots.filter((r) => !editing || r.id !== dialog.category.id).map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </SelectField>
          <TextField label="Sort order" type="number" min="0" max="10000" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} error={errs.sort_order} />
          <label className="check">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
            <span>Active (visible in public marketplace and supplier listings)</span>
          </label>
        </div>
      </details>
      <div className="dialog__actions">
        {editing && <button type="button" className="btn btn--quiet" disabled={busy} onClick={closeEdit}>Cancel</button>}
        <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save category'}</button>
      </div>
    </form>
  );

  return (
    <div className="adm-cats">
      <section className="panel adm-cats__main" aria-labelledby="admin-categories-heading">
        <div className="adm-cats__card-head">
          <h2 className="adm-cats__card-title" id="admin-categories-heading">Equipment Categories</h2>
          {data && <span className="muted small">{cats.length} categories</span>}
        </div>
        <ReadError compact failure={failure} reload={reload} />
        {!data && !error && <Loading />}
        {data && cats.length === 0 && <Empty title="No categories yet">Create a category group to get started.</Empty>}
        {cats.length > 0 && <>
          <div className="table-wrap" role="region" aria-label="Equipment categories table" tabIndex={0}>
            <table role="table" className="table adm-cats__table hb-record-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="is-num">Listings</th>
                  <th>Status</th>
                  <th className="is-num">Action</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {cats.slice(first, first + CATEGORY_PAGE_SIZE).map((c) => (
                  <tr role="row" key={c.id}>
                    <td role="cell" className={c.parent_id ? 'adm-cats__name-child' : undefined}>
                      {c.parent_id ? <span className="muted">↳ </span> : null}
                      <strong>{c.name}</strong>
                      {c.parent_name && <div className="muted small">Group: {c.parent_name}</div>}
                    </td>
                    <td role="cell" className="is-num"><span className="hb-record-label">Listings</span>{c.product_count ?? '—'}</td>
                    <td role="cell">
                      <span className={`badge adm-cats__badge ${c.is_active ? 'badge--ok' : 'badge--bad'}`}>
                        {c.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td role="cell" className="is-num hb-record-action">
                      <button type="button" className="btn btn--quiet btn--small" onClick={() => openEdit(c)}>
                        <Pencil size={14} aria-hidden /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={currentPage} pages={pages} total={cats.length} limit={CATEGORY_PAGE_SIZE}
            onPage={setPage} label="Category pages" itemLabel={['category', 'categories']} />
        </>}
      </section>

      {editing ? (
        <Dialog open onClose={closeEdit} title={`Edit ${dialog.category.name}`}>
          {categoryForm}
        </Dialog>
      ) : (
        <aside className="panel adm-cats__create" aria-labelledby="category-create-title">
          <h2 id="category-create-title">Add Category</h2>
          {categoryForm}
        </aside>
      )}
    </div>
  );
}
