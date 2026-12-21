import '../../styles/admin-categories.css';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { Alert, Dialog, Loading, SelectField, TextField, useToast } from '../../components/ui.jsx';
import { Empty, Pagination } from '../../components/common.jsx';
import { useLoad } from '../../lib.js';

const CATEGORY_PAGE_SIZE = 10;

export default function Categories() {
  const { data, error, failure, reload } = useLoad('/admin/categories');
  const toast = useToast();
  const [dialog, setDialog] = useState({ kind: 'none' });
  const [form, setForm] = useState({ name: '', slug: '', parent_id: '', sort_order: '0', is_active: true });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);

  const cats = data?.categories || [];
  const roots = cats.filter((c) => !c.parent_id);
  const pages = Math.ceil(cats.length / CATEGORY_PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(1, pages));
  const first = (currentPage - 1) * CATEGORY_PAGE_SIZE;

  function openCreate() {
    setForm({ name: '', slug: '', parent_id: '', sort_order: '0', is_active: true });
    setErrs({});
    setDialog({ kind: 'create' });
  }

  function openEdit(c) {
    setForm({
      name: c.name,
      slug: c.slug,
      parent_id: c.parent_id ? String(c.parent_id) : '',
      sort_order: String(c.sort_order ?? 0),
      is_active: Boolean(c.is_active),
    });
    setErrs({});
    setDialog({ kind: 'edit', category: c });
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrs({});
    try {
      const payload = {
        name: form.name.trim(),
        slug: form.slug.trim() || undefined,
        parent_id: form.parent_id ? Number(form.parent_id) : (dialog.kind === 'edit' ? null : undefined),
        sort_order: Number(form.sort_order) || 0,
        is_active: Boolean(form.is_active),
      };
      if (dialog.kind === 'create') {
        await api('/admin/categories', { method: 'POST', body: payload });
        toast('Category created');
      } else {
        await api(`/admin/categories/${dialog.category.id}`, { method: 'PATCH', body: payload });
        toast('Category updated');
      }
      setDialog({ kind: 'none' });
      reload();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrs(err.fields);
      else setErrs({ form: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adm-cats">
      <section className="panel adm-cats__main" aria-labelledby="admin-categories-heading">
        <div className="adm-cats__card-head">
          <h2 className="adm-cats__card-title" id="admin-categories-heading">Equipment Categories</h2>
          <button type="button" className="btn btn--small" onClick={openCreate}>
            <Plus size={16} aria-hidden /> Add Category
          </button>
        </div>
        <ReadError compact failure={failure} reload={reload} />
        {!data && !error && <Loading />}
        {data && cats.length === 0 && <Empty title="No categories yet">Create a category group to get started.</Empty>}
        {cats.length > 0 && <>
          <div className="table-wrap">
            <table className="table adm-cats__table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="is-num">Listings</th>
                  <th>Status</th>
                  <th className="is-num">Action</th>
                </tr>
              </thead>
              <tbody>
                {cats.slice(first, first + CATEGORY_PAGE_SIZE).map((c) => (
                  <tr key={c.id}>
                    <td className={c.parent_id ? 'adm-cats__name-child' : undefined}>
                      {c.parent_id ? <span className="muted">↳ </span> : null}
                      <strong>{c.name}</strong>
                      {c.parent_name && <div className="muted small">Group: {c.parent_name}</div>}
                    </td>
                    <td className="is-num">{c.product_count ?? '—'}</td>
                    <td>
                      <span className={`badge adm-cats__badge ${c.is_active ? 'badge--ok' : 'badge--bad'}`}>
                        {c.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="is-num">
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

      <Dialog
        open={dialog.kind !== 'none'}
        onClose={() => !busy && setDialog({ kind: 'none' })}
        title={dialog.kind === 'edit' ? `Edit ${dialog.category?.name || 'category'}` : 'Add category'}
      >
        <form className="stack" onSubmit={submit}>
          <Alert>{errs.form}</Alert>
          <TextField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errs.name} required maxLength={150} />
          <TextField label="Slug" optional value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} error={errs.slug} hint="Leave blank to generate from name. Lowercase letters, numbers and hyphens." />
          <SelectField label="Parent group" value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })} error={errs.parent_id}>
            <option value="">None (top-level group)</option>
            {roots.filter((r) => dialog.kind !== 'edit' || r.id !== dialog.category.id).map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </SelectField>
          <TextField label="Sort order" type="number" min="0" max="10000" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} error={errs.sort_order} />
          <label className="check">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
            <span>Active (visible in public marketplace and supplier listings)</span>
          </label>
          <div className="dialog__actions">
            <button type="button" className="btn btn--quiet" disabled={busy} onClick={() => setDialog({ kind: 'none' })}>Cancel</button>
            <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save category'}</button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
