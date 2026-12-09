import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, Check, Copy, ExternalLink, Pencil, Phone, RefreshCw, Share2, Smartphone } from 'lucide-react';
import { api } from '../api';
import { useToast } from '../components/Toast';
import { Empty, LoadError, MoneyInput, Panel, Sheet, Spinner, toAmount } from '../components/ui';
import { useBranch } from '../lib/branch';
import { clockTime, inr, num, payLabel, plural, shortDay } from '../lib/format';
import { useLoad } from '../lib/useLoad';
import type { Payment, Preorder, PreorderLink, PreorderStatus } from '../types';
import { EventStallPage } from './EventStallPage';
import { LinkForm, LinkStatus, copyText, linkUrl } from './PreordersPage';

const SHOW: { id: PreorderStatus | 'all'; label: string }[] = [
  { id: 'pending', label: 'Waiting' },
  { id: 'collected', label: 'Collected' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'all', label: 'All' },
];

const when = (iso: string) => `${shortDay(iso.slice(0, 10))} ${clockTime(iso)}`;

/**
 * The selling page of one pre-order link: share the link, see what to make, and collect each
 * booking when its code is shown, with any discount, paid cash or online. Kept apart from Sell.
 */
export function PreorderLinkPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const link = useLoad(() => api.preorderLink(id), [id], `preorder-link:${id}`);
  const list = useLoad(() => api.preorders(id), [id], `preorders:${id}`);
  const [editing, setEditing] = useState(false);
  const [show, setShow] = useState<PreorderStatus | 'all'>('pending');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Preorder | null>(null);
  const [finding, setFinding] = useState(false);

  const reload = () => {
    void link.reload();
    void list.reload();
  };

  if (link.error && !link.data) return <LoadError message={link.error} onRetry={link.reload} />;
  if (!link.data) {
    return (
      <div className="page-loading">
        <Spinner />
      </div>
    );
  }
  const l = link.data;
  const all = list.data ?? [];

  const editSheet = (
    <Sheet open={editing} onClose={() => setEditing(false)} title={`Edit ${l.place}`}>
      {editing && (
        <LinkForm
          link={l}
          onDone={(saved) => {
            setEditing(false);
            if (saved) link.setData(saved);
            else navigate('/events');
          }}
        />
      )}
    </Sheet>
  );

  // A stall event sells from its stock on its own page
  if (l.kind === 'stall') {
    return (
      <>
        <EventStallPage event={l} onEvent={link.setData} onReload={() => void link.reload()} reloading={link.loading} onEdit={() => setEditing(true)} />
        {editSheet}
      </>
    );
  }

  // A code typed in full finds its booking at once; anything else filters by code or name
  const term = search.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '');
  const matching = term ? all.filter((p) => p.code.includes(term.replace(/ /g, '')) || p.name.toUpperCase().includes(term)) : all;
  const shown = show === 'all' || term ? matching : matching.filter((p) => p.status === show);

  const toMake = new Map<string, number>();
  for (const p of all) if (p.status === 'pending') for (const i of p.items) toMake.set(i.name, (toMake.get(i.name) ?? 0) + i.qty);

  const findCode = async (e: FormEvent) => {
    e.preventDefault();
    const code = search.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4 || finding) return;
    const here = all.find((p) => p.code === code);
    if (here) return setOpen(here);
    setFinding(true);
    try {
      const p = await api.findPreorder(code);
      toast(p.linkId === id ? `Found ${p.code}` : `${p.code} was booked for another event: ${p.place ?? ''}`, { tone: p.linkId === id ? undefined : 'error' });
      if (p.linkId === id) {
        void list.reload();
        setOpen(p);
      }
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
    } finally {
      setFinding(false);
    }
  };

  return (
    <div className="page">
      <Link to="/events" className="link-btn po-back">
        <ArrowLeft size={16} aria-hidden="true" />
        All events
      </Link>
      <div className="title-row">
        <div>
          <h1>{l.place}</h1>
          <p className="subtitle">
            <LinkStatus link={l} />
          </p>
        </div>
        <div className="title-actions">
          <button type="button" className="day-picker page-refresh" onClick={reload} disabled={link.loading || list.loading} aria-label="Refresh">
            <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" className={link.loading || list.loading ? 'is-spinning' : ''} />
            <span>{link.loading || list.loading ? 'Refreshing' : 'Refresh'}</span>
          </button>
          <button type="button" className="day-picker" onClick={() => setEditing(true)} aria-label="Edit this event">
            <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Edit</span>
          </button>
        </div>
      </div>

      <ShareBox link={l} />

      <div className="sell-grid">
        <div className="sell-main">
          <Panel title="Bookings" id="bookings">
            <form className="po-find" onSubmit={findCode}>
              <input
                className="input"
                placeholder="Code or name"
                aria-label="Find a booking by code or name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                maxLength={40}
                autoComplete="off"
              />
              <button type="submit" className="btn btn-primary" disabled={finding || search.trim().length < 4}>
                Find code
              </button>
            </form>

            {!term && (
              <div className="segmented po-show" role="tablist" aria-label="Show bookings">
                {SHOW.map((s) => (
                  <button key={s.id} type="button" role="tab" aria-selected={show === s.id} className={show === s.id ? 'is-on' : ''} onClick={() => setShow(s.id)}>
                    {s.label} ({s.id === 'all' ? all.length : all.filter((p) => p.status === s.id).length})
                  </button>
                ))}
              </div>
            )}

            {list.error && !list.data ? (
              <LoadError message={list.error} onRetry={list.reload} />
            ) : !list.data ? (
              <Spinner />
            ) : shown.length === 0 ? (
              <Empty>{all.length === 0 ? 'No bookings yet. Share the link to get some.' : term ? 'No booking matches that.' : 'None here.'}</Empty>
            ) : (
              <ul className="order-list">
                {shown.map((p) => (
                  <li key={p.id}>
                    <button type="button" className={`order-row po-row is-${p.status}`} onClick={() => setOpen(p)}>
                      <span className="po-code-sm">{p.code}</span>
                      <span className="order-items">
                        <strong className="order-customer">{p.name}</strong>
                        <span className="held-items">{p.items.map((i) => `${i.qty} ${i.name}`).join(' · ')}</span>
                      </span>
                      <span className={`pill ${p.status === 'pending' ? 'pill-hold' : p.status === 'collected' ? `pill-${p.payment ?? 'cash'}` : 'pill-off'}`}>
                        {p.status === 'pending' ? 'Collect' : p.status === 'collected' ? payLabel(p.payment) : 'Cancelled'}
                      </span>
                      <span className="order-amount">{inr(p.status === 'collected' ? p.paid : p.total)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="sell-side">
          <Panel title="Takings from this event" id="po-takings">
            <dl className="till-now-sum">
              <div>
                <dt>
                  Collected<span className="meta"> · {plural(l.collected.units, 'tiramisu', 'tiramisu')}</span>
                </dt>
                <dd>{inr(l.collected.paid)}</dd>
              </div>
              <div className="till-now-part">
                <dt>
                  <i className="swatch swatch-cash" aria-hidden="true" />
                  Cash
                </dt>
                <dd>{inr(l.collected.cash)}</dd>
              </div>
              <div className="till-now-part">
                <dt>
                  <i className="swatch swatch-online" aria-hidden="true" />
                  Online
                </dt>
                <dd>{inr(l.collected.online)}</dd>
              </div>
              <div className="till-now-part">
                <dt>Discounts given</dt>
                <dd>{inr(l.collected.discount)}</dd>
              </div>
              <div>
                <dt>
                  Still to collect<span className="meta"> · {plural(l.pending.orders, 'booking')}</span>
                </dt>
                <dd>{inr(l.pending.total)}</dd>
              </div>
            </dl>
            <p className="meta">Kept apart from the stall: not in Sell, Reports or Till now.</p>
          </Panel>

          <Panel title="To make" id="po-make">
            {toMake.size === 0 ? (
              <Empty>Nothing waiting.</Empty>
            ) : (
              <ul className="po-make-list">
                {[...toMake].map(([name, n]) => (
                  <li key={name}>
                    <span>{name}</span>
                    <strong>{num(n)}</strong>
                  </li>
                ))}
                <li className="po-make-total">
                  <span>Total</span>
                  <strong>{num(l.pending.units)}</strong>
                </li>
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <BookingSheet
        booking={open}
        onClose={() => setOpen(null)}
        onChange={() => {
          setOpen(null);
          setSearch('');
          reload();
        }}
      />

      {editSheet}
    </div>
  );
}

function ShareBox({ link }: { link: PreorderLink }) {
  const toast = useToast();
  const { branches } = useBranch();
  const url = linkUrl(link.slug);
  const branchName = branches.find((b) => b.id === link.branchId)?.name;

  const share = async () => {
    const text = `Pre-order MISU tiramisu for ${link.place}${link.pickup ? `. ${link.pickup}` : ''}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `MISU pre-order · ${link.place}`, text, url });
        return;
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
      }
    }
    toast((await copyText(url)) ? 'Link copied' : url);
  };

  return (
    <Panel className="po-share">
      <div className="po-link-url">
        <input className="input" readOnly value={url} aria-label="Link to share" onFocus={(e) => e.target.select()} />
        <button type="button" className="btn btn-quiet" onClick={async () => toast((await copyText(url)) ? 'Link copied' : 'Could not copy. Select the link and copy it.')}>
          <Copy size={16} aria-hidden="true" />
          Copy
        </button>
        <button type="button" className="btn btn-quiet" onClick={share}>
          <Share2 size={16} aria-hidden="true" />
          Share
        </button>
        <a className="btn btn-quiet" href={url} target="_blank" rel="noreferrer">
          <ExternalLink size={16} aria-hidden="true" />
          Open
        </a>
      </div>
      <p className="meta">
        {link.pickup && <>{link.pickup} · </>}
        {branches.length > 1 && branchName && <>prices of {branchName} · </>}
        up to {link.maxPerOrder} per order{link.maxUnits !== null && ` · ${link.maxUnits} in all`}
      </p>
    </Panel>
  );
}

/** One booking: collect it (discount, cash or online), or cancel, restore, undo. */
function BookingSheet({ booking, onClose, onChange }: { booking: Preorder | null; onClose: () => void; onChange: () => void }) {
  const toast = useToast();
  const [discount, setDiscount] = useState('');
  const [mode, setMode] = useState<'amount' | 'percent'>('amount');
  const [payment, setPayment] = useState<Payment | null>(null);
  const [busy, setBusy] = useState(false);
  const [shownId, setShownId] = useState<string | null>(null);

  // A different booking starts with a clean form
  if (booking && booking.id !== shownId) {
    setShownId(booking.id);
    setDiscount('');
    setPayment(null);
  }

  const total = booking?.total ?? 0;
  const pct = mode === 'percent' ? toAmount(discount) : 0;
  const off = mode === 'percent' ? Math.round((total * Math.min(pct, 100)) / 100) : toAmount(discount);
  const tooBig = mode === 'percent' ? pct > 100 : off > total;
  const toPay = Math.max(0, total - off);

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast(done);
      onChange();
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const units = booking?.items.reduce((s, i) => s + i.qty, 0) ?? 0;

  return (
    <Sheet open={booking !== null} onClose={onClose} title={booking ? `${booking.code} · ${booking.name}` : ''}>
      {booking && (
        <div className="po-sheet">
          <p className="meta">
            <a href={`tel:${booking.phone}`}>
              <Phone size={12} aria-hidden="true" /> {booking.phone}
            </a>{' '}
            · booked {when(booking.createdAt)}
          </p>
          {booking.note && <p className="meta">“{booking.note}”</p>}

          <dl className="order-sum">
            {booking.items.map((i) => (
              <div key={i.productId}>
                <dt>
                  {i.qty} × {i.name} <span className="meta">at {inr(i.unitPrice)}</span>
                </dt>
                <dd>{inr(i.unitPrice * i.qty)}</dd>
              </div>
            ))}
            {booking.status === 'collected' ? (
              <>
                {booking.discount > 0 && (
                  <div>
                    <dt>Discount</dt>
                    <dd>−{inr(booking.discount)}</dd>
                  </div>
                )}
                <div className="order-total">
                  <dt>Paid {payLabel(booking.payment).toLowerCase()}</dt>
                  <dd>{inr(booking.paid)}</dd>
                </div>
              </>
            ) : (
              booking.status === 'pending' &&
              off > 0 && (
                <div>
                  <dt>Discount{mode === 'percent' && <span> · {num(pct)}%</span>}</dt>
                  <dd className={tooBig ? 'is-bad' : ''}>−{inr(off)}</dd>
                </div>
              )
            )}
            {booking.status === 'pending' && (
              <div className="order-total">
                <dt>To pay · {plural(units, 'tiramisu', 'tiramisu')}</dt>
                <dd>{inr(toPay)}</dd>
              </div>
            )}
          </dl>

          {booking.status === 'pending' && (
            <>
              <div className="order-discount">
                <label htmlFor="po-discount">Discount</label>
                <div className="discount-entry">
                  <div className="segmented discount-mode" role="radiogroup" aria-label="Discount as">
                    {(['amount', 'percent'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={mode === m}
                        aria-label={m === 'amount' ? 'Rupees off' : 'Percent off'}
                        className={mode === m ? 'is-on' : ''}
                        onClick={() => {
                          if (m === mode) return;
                          setMode(m);
                          setDiscount('');
                        }}
                      >
                        {m === 'amount' ? '₹' : '%'}
                      </button>
                    ))}
                  </div>
                  <MoneyInput id="po-discount" value={discount} onChange={setDiscount} percent={mode === 'percent'} />
                </div>
              </div>

              <div className="pay-choice" role="radiogroup" aria-label="Payment">
                {(['cash', 'online'] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={payment === m} className={`pay-btn ${payment === m ? 'is-on' : ''}`} onClick={() => setPayment(m)}>
                    {m === 'cash' ? <Banknote size={22} strokeWidth={1.75} aria-hidden="true" /> : <Smartphone size={22} strokeWidth={1.75} aria-hidden="true" />}
                    {payLabel(m)}
                    {payment === m && <Check size={18} className="pay-check" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="sheet-actions">
            {booking.status === 'pending' && (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-block btn-lg"
                  disabled={busy || !payment || tooBig}
                  onClick={() =>
                    void run(() => api.collectPreorder(booking.id, { discount: off, payment: payment! }), `Collected ${booking.code} · ${inr(toPay)} ${payment}`)
                  }
                >
                  {payment ? `Collect · ${inr(toPay)} ${payment}` : 'Choose cash or online'}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet btn-block"
                  disabled={busy}
                  onClick={() => window.confirm(`Cancel ${booking.code} for ${booking.name}?`) && void run(() => api.setPreorderStatus(booking.id, 'cancelled'), `Cancelled ${booking.code}`)}
                >
                  Cancel booking
                </button>
              </>
            )}
            {booking.status === 'collected' && (
              <>
                {booking.collectedAt && <p className="meta">Collected {when(booking.collectedAt)}</p>}
                <button
                  type="button"
                  className="btn btn-quiet btn-block"
                  disabled={busy}
                  onClick={() =>
                    window.confirm(`Undo collecting ${booking.code}? It goes back to waiting and its payment is removed.`) &&
                    void run(() => api.setPreorderStatus(booking.id, 'pending'), `${booking.code} is waiting again`)
                  }
                >
                  Undo collect
                </button>
              </>
            )}
            {booking.status === 'cancelled' && (
              <button type="button" className="btn btn-quiet btn-block" disabled={busy} onClick={() => void run(() => api.setPreorderStatus(booking.id, 'pending'), `${booking.code} is waiting again`)}>
                Restore booking
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}
