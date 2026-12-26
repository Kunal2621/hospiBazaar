import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { dateTimeText, inr, label, useLoad } from '../../lib.js';
import { Alert, Dialog, Loading, SelectField, TextField, useToast } from '../../components/ui.jsx';
import { Empty, Pagination } from '../../components/common.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';

const rupees = (paise) => inr(Number(paise ?? 0) / 100);

function Rows({ headings, rows }) {
  if (!rows.length) return <Empty title="No records" />;
  return <div className="table-wrap hb-wallet__table" role="region" aria-label="Wallet records" tabIndex={0}><table role="table">
    <thead><tr>{headings.map((title) => <th key={title} scope="col">{title}</th>)}</tr></thead>
    <tbody role="rowgroup">{rows.map(({ key, cells }) => (
      <tr role="row" key={key}>{cells.map((content, i) => (
        <td role="cell" key={headings[i]}>
          <span className="hb-wallet__field-label">{headings[i]}</span>{content}
        </td>
      ))}</tr>
    ))}</tbody>
  </table></div>;
}

export function SupplierWallet() {
  const base = '/supplier/wallet';
  const summary = useLoad(base);
  const [entryPage, setEntryPage] = useState(1);
  const [requestPage, setRequestPage] = useState(1);
  const entries = useLoad(`${base}/entries?page=${entryPage}`);
  const withdrawals = useLoad(`${base}/withdrawals?page=${requestPage}`);
  const [amount, setAmount] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  async function submit(e) {
    e.preventDefault();
    const parsed = Number(amount);
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount.trim()) || parsed <= 0) {
      setError('Enter a positive amount with up to two decimal places.');
      return;
    }
    setBusy(true); setError('');
    try {
      await api(`${base}/withdrawals`, { method: 'POST', body: { amount_paise: Math.round(parsed * 100), request_key: key } });
      setKey(crypto.randomUUID()); setAmount('');
      await Promise.all([summary.reload(), withdrawals.reload()]);
      toast('Withdrawal requested');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (!summary.data) return summary.failure ? <ReadError failure={summary.failure} reload={summary.reload} /> : <Loading />;
  const totals = summary.data;
  return <section className="hb-wallet">
    <h1 className="sr-only">Supplier Wallet</h1>
    <div className="card hb-wallet__panel">
      <dl className="hb-wallet__balances">
        <div><dt>Available to withdraw</dt><dd>{rupees(totals.withdrawable_paise)}</dd></div>
        <div><dt>Pending dispatch</dt><dd>{rupees(totals.pending_paise)}</dd></div>
        <div><dt>Reserved for requests</dt><dd>{rupees(totals.reserved_paise)}</dd></div>
      </dl>
      <p className="muted small">Net earnings are credited at dispatch. HospiBazaar reviews withdrawal requests.</p>
      {Number(totals.outstanding_paise) > 0 && <Alert kind="warn">Outstanding balance {rupees(totals.outstanding_paise)}. Future earnings will be applied to it.</Alert>}
      <form className="hb-wallet__withdrawal" onSubmit={submit}>
        <Alert>{error}</Alert>
        <TextField label="Withdrawal amount (₹)" required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <button className="btn" disabled={busy || !Number(totals.withdrawable_paise)}>{busy ? 'Submitting…' : 'Request withdrawal'}</button>
      </form>
    </div>
    <section className="card hb-wallet__panel">
      <h2>Wallet transactions</h2>
      <ReadError compact failure={entries.failure} reload={entries.reload} />
      <Rows headings={['Transaction','Order','Amount','Date']} rows={(entries.data?.rows || []).map((r) => ({
        key: r.id, cells: [label(r.entry_type), r.order_id ? <Link to={`/supplier/orders/${r.order_id}`}>View order</Link> : '—', rupees(r.amount_paise), dateTimeText(r.created_at)],
      }))} />
      {entries.data && <Pagination {...entries.data} onPage={setEntryPage} />}
    </section>
    <section className="card hb-wallet__panel">
      <h2>Withdrawal requests</h2>
      <ReadError compact failure={withdrawals.failure} reload={withdrawals.reload} />
      <Rows headings={['Amount','Status','Bank reference','Date']} rows={(withdrawals.data?.rows || []).map((r) => ({
        key: r.id, cells: [rupees(r.amount_paise), label(r.status), r.bank_reference || '—', dateTimeText(r.created_at)],
      }))} />
      {withdrawals.data && <Pagination {...withdrawals.data} onPage={setRequestPage} />}
    </section>
  </section>;
}

const sections = {
  withdrawals: 'Withdrawal requests', debts: 'Supplier debts', 'overdue-orders': 'Overdue dispatches', 'cancellation-refunds': 'Cancellation refunds',
};

export function AdminWallet() {
  const [section, setSection] = useState('withdrawals');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [bankDetails, setBankDetails] = useState(null);
  const [value, setValue] = useState('');
  const [amount, setAmount] = useState('');
  const toast = useToast();
  const endpoint = `/admin/wallet/${section}`;
  const data = useLoad(`${endpoint}?page=${page}`, { keepPrevious: false });
  function open(r, action, title, prompt, extra = {}) {
    setDialog({ r, action, title, prompt, ...extra }); setError(''); setValue(''); setAmount('');
  }
  async function showBankDetails(id) {
    setError('');
    try {
      const bank = await api(`/admin/wallet/withdrawals/${id}/bank-details`);
      setBankDetails(bank);
    } catch (err) { setError(err.message); }
  }
  async function save(e) {
    e.preventDefault();
    const { r, action, fault } = dialog;
    const key = section === 'debts' ? r.supplier_id : r.id;
    let body = { action };
    if (section === 'debts') {
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) { setError('Enter the amount received.'); return; }
      body = { amount_paise: Math.round(Number(amount) * 100), reference: value.trim() };
    } else if (action === 'record_paid') body.bank_reference = value.trim();
    else if (action === 'record_offline') body.reference = value.trim();
    else if (section === 'overdue-orders') body = { action, note: value.trim(), supplier_at_fault: fault };
    else if (value.trim()) body.note = value.trim();
    setWorking(true); setError('');
    try {
      await api(`${endpoint}/${key}${section === 'debts' ? '/repayment' : ''}`, { method: 'POST', body });
      setDialog(null); setBankDetails(null); toast('Recorded'); await data.reload();
    } catch (err) { setError(err.message); }
    finally { setWorking(false); }
  }
  const rows = data.data?.rows || [];
  const link = (r) => <Link to={`/admin/orders/${r.order_id || r.id}`}>{r.order_number}</Link>;
  const button = (r, action, title, prompt, extra) =>
    <button type="button" className="btn btn--quiet btn--small" onClick={() => open(r, action, title, prompt, extra)}>{title}</button>;
  const lists = {
    withdrawals: {
      headings: ['Supplier','Amount','Status','Bank reference','Actions'],
      rows: rows.map((r) => ({ key: r.id, cells: [r.company_name, rupees(r.amount_paise), label(r.status), r.bank_reference || '—',
        <div className="row">
          {r.status === 'requested' && button(r, 'approve', 'Approve', null)}
          {['approved','uncertain'].includes(r.status) && button(r, 'record_paid', 'Record bank transfer', 'Verified bank reference')}
          {r.status === 'approved' && <button type="button" className="btn btn--quiet btn--small" onClick={() => showBankDetails(r.id)}>Review bank details</button>}
          {r.status === 'approved' && button(r, 'mark_uncertain', 'Hold for reconciliation', 'Transfer status notes')}
          {['requested','approved','uncertain'].includes(r.status) && button(r, 'reject', 'Reject', 'Reason and confirmation that funds were not transferred')}
        </div>] })),
    },
    debts: {
      headings: ['Supplier','Charges','Collected','Outstanding','Actions'],
      rows: rows.map((r) => ({ key: r.supplier_id, cells: [r.company_name, rupees(r.assessed_paise), rupees(r.collected_paise), rupees(r.outstanding_paise),
        Number(r.outstanding_paise) > 0 && button(r, 'repay', 'Record repayment', 'Verified repayment reference')] })),
    },
    'overdue-orders': {
      headings: ['Order','Hospital','Supplier','Dispatch due','Actions'],
      rows: rows.map((r) => ({ key: r.id, cells: [link(r), r.hospital_name, r.company_name, dateTimeText(r.dispatch_due_at),
        <div className="row">
          {button(r, 'record_contact', 'Record contact', 'Contact notes')}
          {button(r, 'cancel', 'Cancel with supplier charge', 'Reason for cancellation', { fault: true })}
          {button(r, 'cancel', 'Cancel without charge', 'Reason for cancellation', { fault: false })}
        </div>] })),
    },
    'cancellation-refunds': {
      headings: ['Order','Amount','Channel','Status','Actions'],
      rows: rows.map((r) => ({ key: r.id, cells: [link(r), inr(r.amount), label(r.refund_channel), label(r.status),
        r.status !== 'processed' && (r.refund_channel === 'offline'
          ? button(r, 'record_offline', 'Record offline refund', 'Verified bank reference')
          : r.cancellation_submission === 'attempted' && <div className="row">
            {button(r, 'reconcile', 'Check provider', null)}
            {r.status === 'failed' && r.gateway_status === 'failed' && button(r, 'retry_failed', 'Submit confirmed failed refund', null)}
          </div>)] })),
    },
  };
  return <section className="hb-wallet">
    <h2 className="sr-only">Wallet queues</h2>
    <div className="card hb-wallet__panel">
      <SelectField label="Queue" value={section} onChange={(e) => { setSection(e.target.value); setPage(1); setBankDetails(null); setError(''); }}>
      {Object.entries(sections).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
      </SelectField>
      <ReadError compact failure={data.failure} reload={data.reload} />
      {!data.data && !data.failure ? <Loading /> : <Rows {...lists[section]} />}
      {data.data?.pages > 1 && <Pagination {...data.data} onPage={setPage} />}
    </div>
    {!dialog && <Alert>{error}</Alert>}
    <Dialog open={Boolean(bankDetails)} title="Verified transfer details" onClose={() => setBankDetails(null)}>
      {bankDetails && <>
        <p>{bankDetails.account_holder_name}</p>
        <p>Account {bankDetails.account_number} · IFSC {bankDetails.ifsc}</p>
        <button type="button" className="btn btn--quiet" onClick={() => setBankDetails(null)}>Hide bank details</button>
      </>}
    </Dialog>
    <Dialog open={Boolean(dialog)} title={dialog?.title} onClose={() => { if (!working) setDialog(null); }}>
      {dialog && <form className="stack" onSubmit={save}>
        <Alert>{error}</Alert>
        {dialog.action === 'approve' && <p>Verify the supplier bank account before making the transfer. Record the reference once the transfer is confirmed.</p>}
        {section === 'debts' && <TextField label="Amount received (₹)" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} />}
        {dialog.prompt && <TextField label={dialog.prompt} required maxLength={500} value={value} onChange={(e) => setValue(e.target.value)} />}
        <div className="row"><button type="button" className="btn btn--quiet" disabled={working} onClick={() => setDialog(null)}>Back</button>
          <button className="btn" disabled={working}>{working ? 'Saving…' : 'Confirm'}</button></div>
      </form>}
    </Dialog>
  </section>;
}
