import '../../styles/admin-categories.css';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { Alert, Dialog, Loading, SelectField, TextField, useToast } from '../../components/ui.jsx';
import { Empty, PageHead } from '../../components/common.jsx';
import { useLoad } from '../../lib.js';

export default function Categories() {
  const { data, error, failure, reload } = useLoad('/admin/categories');
  const toast = useToast();
  const [dialog, setDialog] = useState({ kind: 'none' });
  const [form, setForm] = useState({ name: '', slug: '', parent_id: '', sort_order: '0', is_active: true });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);

  const cats = data?.categories || [];
  const roots = cats.filter((c) => !c.parent_id);
  const activeCount = cats.filter((c) => Boolean(c.is_active)).length;
  const inactiveCount = cats.length - activeCount;
  const rootList = roots.slice(0, 6);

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
      <PageHead
        title="Categories"
        sub="Manage catalogue groups and subcategories. Categories with products cannot be deleted; deactivate them to hide from new listings."
      >
        <button type="button" className="btn btn--small" onClick={openCreate}>
          <Plus size={16} aria-hidden /> Add category
        </button>
      </PageHead>

      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && cats.length === 0 && <Empty title="No categories yet">Create a category group to get started.</Empty>}
      {data && cats.length > 0 && (
        <div className="adm-cats__layout">
          <section className="panel adm-cats__main" aria-label="Categories table">
            <div className="adm-cats__card-head">
              <h2 className="adm-cats__card-title">Catalogue Categories</h2>
              <span className="adm-cats__card-meta">
                {cats.length} {cats.length === 1 ? 'category' : 'categories'}
              </span>
            </div>
            <div className="table-wrap">
              <table className="table adm-cats__table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Slug</th>
                    <th className="is-num">Sort</th>
                    <th className="is-num">Products</th>
                    <th className="is-num">Suppliers</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {cats.map((c) => (
                    <tr key={c.id}>
                      <td className={c.parent_id ? 'adm-cats__name-child' : undefined}>
                        {c.parent_id ? <span className="muted">↳ </span> : null}
                        <strong>{c.name}</strong>
                        {c.parent_name && <div className="muted small">Group: {c.parent_name}</div>}
                      </td>
                      <td className="small"><code>{c.slug}</code></td>
                      <td className="is-num">{c.sort_order}</td>
                      <td className="is-num">{c.product_count}</td>
                      <td className="is-num">{c.supplier_count}</td>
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
          </section>

          <aside className="panel adm-cats__side" aria-label="Category summary and actions">
            <h3 className="adm-cats__side-title">Add category</h3>
            <p className="muted small adm-cats__side-copy">
              Create a top-level catalogue group or assign a subcategory under an existing group.
            </p>
            <div className="adm-cats__stats">
              <div className="adm-cats__stat">
                <span className="adm-cats__stat-label">Total</span>
                <strong className="adm-cats__stat-value">{cats.length}</strong>
              </div>
              <div className="adm-cats__stat">
                <span className="adm-cats__stat-label">Groups</span>
                <strong className="adm-cats__stat-value">{roots.length}</strong>
              </div>
              <div className="adm-cats__stat">
                <span className="adm-cats__stat-label">Active</span>
                <strong className="adm-cats__stat-value">{activeCount}</strong>
              </div>
              <div className="adm-cats__stat">
                <span className="adm-cats__stat-label">Inactive</span>
                <strong className="adm-cats__stat-value">{inactiveCount}</strong>
              </div>
            </div>
            <button type="button" className="btn adm-cats__cta" onClick={openCreate}>
              <Plus size={16} aria-hidden /> Add category
            </button>
            {roots.length > 0 && (
              <div className="adm-cats__groups">
                <div className="adm-cats__groups-title">Top-level groups</div>
                <ul className="adm-cats__groups-list">
                  {rootList.map((r) => (
                    <li key={r.id} className="adm-cats__groups-item">
                      <div className="adm-cats__groups-info">
                        <span className="adm-cats__groups-name">{r.name}</span>
                        <span className="muted small">
                          {r.product_count ?? 0} {(r.product_count ?? 0) === 1 ? 'product' : 'products'}
                        </span>
                      </div>
                      <button type="button" className="btn btn--quiet btn--small" onClick={() => openEdit(r)}>
                        <Pencil size={13} aria-hidden /> Edit
                      </button>
                    </li>
                  ))}
                </ul>
                {roots.length > rootList.length && (
                  <p className="muted small adm-cats__groups-more">
                    +{roots.length - rootList.length} more in table
                  </p>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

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
