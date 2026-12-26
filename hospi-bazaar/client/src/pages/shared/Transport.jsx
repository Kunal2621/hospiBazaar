import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { dateTimeText, inr, useLoad } from '../../lib.js';
import { Pagination } from '../../components/common.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { Alert, Loading, TextField } from '../../components/ui.jsx';

export function TransportInbox({ base }) {
  const [page, setPage] = useState(1);
  const result = useLoad(`/transport?page=${page}`, { keepPrevious: true });
  const data = result.data;
  return <section className="hb-transport">
    <h1 className="sr-only">Transport conversations</h1>
    <ReadError {...result} />
    {data && <>
      {data.threads.length === 0 && <div className="hb-transport__panel hb-transport__padded"><p>No transport conversations yet.</p></div>}
      {data.threads.length > 0 && <ul className="hb-transport__panel hb-transport__list">
        {data.threads.map((thread) => <li className="hb-transport__thread" key={thread.id}>
          <Link to={`${base}/transport/${thread.id}`}>
            {base === '/supplier' ? thread.hospital_name : thread.company_name} · {thread.destination.city}
          </Link>
          <p>{thread.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}</p>
        </li>)}
      </ul>}
      <Pagination {...data} onPage={setPage} busy={result.isFetching} />
    </>}
    {!data && !result.failure && <Loading />}
  </section>;
}

export function TransportNew() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [destination, setDestination] = useState(state?.destination ?? { address: '', city: '', state: '', pincode: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!state?.items?.length) return <section className="hb-transport__panel hb-transport__padded">
    <h1 className="sr-only">Discuss transport</h1>
    <p>Open a product or your cart to discuss transport.</p>
  </section>;

  async function start(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const out = await api('/transport', { method: 'POST', body: { items: state.items, destination } });
      navigate(`/hospital/transport/${out.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <form className="hb-transport__panel hb-transport__padded hb-transport__start" onSubmit={start}>
    <h1 className="sr-only">Discuss transport</h1>
    <p>{state.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}</p>
    <Alert>{error}</Alert>
    <div className="hb-transport__address">
      {Object.entries({ address: 'Delivery address', city: 'City', state: 'State', pincode: 'Pincode' }).map(([field, name]) => (
        <TextField key={field} label={name} required value={destination[field]}
          onChange={(event) => setDestination({ ...destination, [field]: event.target.value })} />
      ))}
    </div>
    <div className="hb-transport__footer"><button type="submit" className="btn" disabled={busy}>Start conversation</button></div>
  </form>;
}

export function TransportDetail() {
  const { id } = useParams();
  const path = `/transport/${id}`;
  const result = useLoad(path);
  const data = result.data;
  const [draft, setDraft] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [history, setHistory] = useState({ messages: [], before: undefined });
  const draftId = useRef(null);
  if (!data) return result.failure ? <ReadError {...result} /> : <Loading />;
  const { thread, quote, side } = data;
  const before = history.before === undefined ? data.before : history.before;
  const messages = new Map([...history.messages, ...data.messages].map((message) => [message.id, message]));

  async function run(action) {
    setBusy(true);
    setProblem('');
    try { await action(); }
    catch (err) { setProblem(err.message); }
    finally { setBusy(false); }
  }
  const send = (event) => {
    event.preventDefault();
    run(async () => {
      draftId.current ||= crypto.randomUUID();
      await api(`${path}/messages`, { method: 'POST', body: { message: draft, client_id: draftId.current } });
      setDraft('');
      draftId.current = null;
      await result.reload();
    });
  };
  const quoteFreight = (event) => {
    event.preventDefault();
    run(async () => {
      await api(`${path}/quotes`, { method: 'POST', body: { amount: amount.trim() } });
      setAmount('');
      await result.reload();
    });
  };

  return <div className="hb-transport">
    <h1 className="sr-only">Transport conversation</h1>
    <ReadError compact {...result} />
    <Alert>{problem}</Alert>
    <div className="hb-transport__detail">
      <section className="hb-transport__panel hb-transport__padded">
        <h2>Delivery and freight</h2>
        <p>{thread.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}</p>
        <p>{Object.values(thread.destination).join(', ')}</p>
        <p>{quote ? <><strong>{Number(quote.amount_paise) ? inr(quote.amount_paise / 100) : 'Free transport'}</strong> · {quote.accepted_at ? 'Accepted' : 'Awaiting hospital approval'}</> : 'Awaiting transport quote'}</p>
        {side === 'supplier' && <form className="hb-transport__quote" onSubmit={quoteFreight}>
          <TextField label="Freight amount in INR" hint="Enter 0 for free transport" inputMode="decimal"
            value={amount} onChange={(event) => setAmount(event.target.value)} required />
          <div><button type="submit" className="btn" disabled={busy}>Send freight quote</button></div>
        </form>}
        {side === 'hospital' && quote && (quote.accepted_at
          ? <div><Link className="btn" to={`/hospital/cart?transport=${id}`}>Use quote in cart</Link></div>
          : <div><button type="button" className="btn" disabled={busy} onClick={() => run(async () => {
            await api(`${path}/quotes/${quote.id}/accept`, { method: 'POST' });
            await result.reload();
          })}>Accept transport quote</button></div>)}
      </section>
      <section className="hb-transport__panel hb-transport__padded">
        <h2>Messages</h2>
        {before && <div><button type="button" className="btn btn--quiet" disabled={busy} onClick={() => run(async () => {
          const older = await api(`${path}?before=${before}`);
          setHistory({ messages: [...older.messages, ...history.messages], before: older.before });
        })}>Load earlier messages</button></div>}
        {messages.size === 0 && <p>No messages yet.</p>}
        {[...messages.values()].sort((a, b) => Number(a.id) - Number(b.id)).map((message) => <div className="hb-transport__message" key={message.id}>
          <strong>{message.full_name}</strong> <span className="muted small">{dateTimeText(message.created_at)}</span>
          <p>{message.body}</p>
        </div>)}
        <form className="hb-transport__composer" onSubmit={send}>
          <div className="hb-transport__message-field">
            <label htmlFor="transport-message">Message</label>
            <textarea id="transport-message" className="input" rows={3} value={draft} maxLength={3000}
              onChange={(event) => { setDraft(event.target.value); draftId.current = null; }} />
          </div>
          <div><button type="submit" className="btn" disabled={busy || !draft.trim()}>Send message</button></div>
        </form>
      </section>
    </div>
  </div>;
}
