import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Banknote, Check, Pencil, RefreshCw, Smartphone } from 'lucide-react';
import { api, newClientId } from '../api';
import { useToast } from '../components/Toast';
import { Empty, LoadError, MoneyInput, Panel, Sheet, Spinner, Stepper, toAmount } from '../components/ui';
import { clockTime, inr, num, payLabel, plural, shortDay } from '../lib/format';
import { useLoad } from '../lib/useLoad';
import type { EventSale, Payment, PreorderLink } from '../types';
import { CashChange } from './SellPage';

/**
 * The selling page of a stall event: a stall held somewhere with stock taken along.
 * Sell from that stock with any discount, cash or online. Kept apart from the regular stall.
 */
export function EventStallPage({ event, onEvent, onReload, reloading, onEdit }: {
  event: PreorderLink;
  onEvent: (e: PreorderLink) => void;
  onReload: () => void;
  reloading: boolean;
  onEdit: () => void;
}) {
  const sales = useLoad(() => api.eventSales(event.id), [event.id], `event-sales:${event.id}`);
  const s = event.sales ?? { orders: 0, units: 0, total: 0, discount: 0, cash: 0, online: 0 };
  const stock = event.stock ?? {};
  const sold = event.sold ?? {};
  const left = (id: string) => (stock[id] ?? 0) - (sold[id] ?? 0);
  const taken = event.flavours.reduce((sum, f) => sum + (stock[f.id] ?? 0), 0);

  const changed = (e: PreorderLink | null) => {
    if (e) onEvent(e);
    void sales.reload();
  };

  return (
    <div className="page">
      <Link to="/events" className="link-btn po-back">
        <ArrowLeft size={16} aria-hidden="true" />
        All events
      </Link>
      <div className="title-row">
        <div>
          <h1>{event.place}</h1>
          <p className="subtitle">
            <span className="pill pill-live">Stall</span>
            {event.pickup && ` · ${event.pickup}`}
          </p>
        </div>
        <div className="title-actions">
          <button
            type="button"
            className="day-picker page-refresh"
            onClick={() => {
              onReload();
              void sales.reload();
            }}
            disabled={reloading || sales.loading}
            aria-label="Refresh"
          >
            <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" className={reloading || sales.loading ? 'is-spinning' : ''} />
            <span>{reloading || sales.loading ? 'Refreshing' : 'Refresh'}</span>
          </button>
          <button type="button" className="day-picker" onClick={onEdit} aria-label="Edit this event">
            <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Edit</span>
          </button>
        </div>
      </div>

      <div className="sell-grid">
        <div className="sell-main">
          <StallOrderForm event={event} left={left} onSaved={changed} />
        </div>
        <div className="sell-side">
          <Panel title="Takings" id="ev-takings" aside={<span className="meta">{plural(s.orders, 'order')}</span>}>
            <dl className="till-now-sum">
              <div>
                <dt>
                  Sold<span className="meta"> · {plural(s.units, 'tiramisu', 'tiramisu')}</span>
                </dt>
                <dd>{inr(s.total)}</dd>
              </div>
              <div className="till-now-part">
                <dt>
                  <i className="swatch swatch-cash" aria-hidden="true" />
                  Cash
                </dt>
                <dd>{inr(s.cash)}</dd>
              </div>
              <div className="till-now-part">
                <dt>
                  <i className="swatch swatch-online" aria-hidden="true" />
                  Online
                </dt>
                <dd>{inr(s.online)}</dd>
              </div>
              <div className="till-now-part">
                <dt>Discounts given</dt>
                <dd>{inr(s.discount)}</dd>
              </div>
            </dl>
            <p className="meta">Kept apart from the stall: not in Sell, Reports or Till now.</p>
          </Panel>

          <Panel title="Stock" id="ev-stock" aside={<span className="meta">{num(Math.max(0, taken - s.units))} left of {num(taken)}</span>}>
            {event.flavours.length === 0 ? (
              <Empty>No flavours. Add them with Edit.</Empty>
            ) : (
              <table className="ev-stock">
                <thead>
                  <tr>
                    <th scope="col">Flavour</th>
                    <th scope="col">Took</th>
                    <th scope="col">Sold</th>
                    <th scope="col">Left</th>
                  </tr>
                </thead>
                <tbody>
                  {event.flavours.map((f) => {
                    const l = left(f.id);
                    return (
                      <tr key={f.id}>
                        <th scope="row">{f.name}</th>
                        <td>{num(stock[f.id] ?? 0)}</td>
                        <td>{num(sold[f.id] ?? 0)}</td>
                        <td className={l <= 0 ? 'is-bad' : ''}>{num(l)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Panel>

          <SalesPanel sales={sales.data} error={sales.error} onRetry={sales.reload} onChange={changed} />
        </div>
      </div>
    </div>
  );
}

function StallOrderForm({ event, left, onSaved }: { event: PreorderLink; left: (id: string) => number; onSaved: (e: PreorderLink | null) => void }) {
  const toast = useToast();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [discount, setDiscount] = useState('');
  const [mode, setMode] = useState<'amount' | 'percent'>('amount');
  const [payment, setPayment] = useState<Payment | null>(null);
  const [received, setReceived] = useState('');
  const [busy, setBusy] = useState(false);
  // Kept for a sale that failed, so sending it again cannot count it twice
  const failed = useRef<{ clientId: string; key: string } | null>(null);

  const lines = event.flavours.filter((f) => (qty[f.id] ?? 0) > 0);
  const units = lines.reduce((s, f) => s + qty[f.id], 0);
  const subtotal = lines.reduce((s, f) => s + f.price * qty[f.id], 0);
  const pct = mode === 'percent' ? toAmount(discount) : 0;
  const off = mode === 'percent' ? Math.round((subtotal * Math.min(pct, 100)) / 100) : toAmount(discount);
  const tooBig = units > 0 && (mode === 'percent' ? pct > 100 : off > subtotal);
  const total = Math.max(0, subtotal - off);
  const ready = units > 0 && payment !== null && !tooBig && !busy;

  let hint = '';
  if (units === 0) hint = 'Add a tiramisu to start';
  else if (!payment) hint = 'Choose cash or online';
  else if (tooBig) hint = mode === 'percent' ? 'Discount cannot be more than 100%' : 'Discount is more than the order';

  const reset = () => {
    setQty({});
    setDiscount('');
    setPayment(null);
    setReceived('');
  };

  const submit = async () => {
    if (!ready || !payment) return;
    const items = lines.map((f) => ({ productId: f.id, qty: qty[f.id] }));
    const key = JSON.stringify({ items, off, payment });
    const clientId = failed.current?.key === key ? failed.current.clientId : newClientId();
    setBusy(true);
    try {
      const e = await api.addEventSale(event.id, { items, discount: off, payment, clientId });
      failed.current = null;
      toast(`Saved ${plural(units, 'tiramisu', 'tiramisu')} · ${inr(total)} ${payment}`);
      reset();
      onSaved(e);
    } catch (err) {
      failed.current = { clientId, key };
      toast(`Not saved: ${(err as Error).message} Submit again; it will not be counted twice.`, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="New order" id="ev-order" aside={units > 0 ? <button type="button" className="link-btn" onClick={reset}>Clear</button> : null}>
      <ul className="flavour-list">
        {event.flavours.map((f) => {
          const n = qty[f.id] ?? 0;
          const l = left(f.id) - n;
          return (
            <li key={f.id} className={n > 0 ? 'is-picked' : ''}>
              <button type="button" className="flavour-name" onClick={() => setQty({ ...qty, [f.id]: n + 1 })}>
                <strong>{f.name}</strong>
                <span>
                  {inr(f.price)}
                  <span className={`flavour-left ${l <= 0 ? 'is-bad' : l <= 5 ? 'is-low' : ''}`}> · {l <= 0 ? 'Sold out' : `${num(l)} left`}</span>
                </span>
              </button>
              <Stepper value={n} label={f.name} onChange={(v) => setQty({ ...qty, [f.id]: v })} />
            </li>
          );
        })}
        {event.flavours.length === 0 && <Empty>No flavours. Add them with Edit.</Empty>}
      </ul>

      <div className="order-discount">
        <label htmlFor="ev-discount">Discount</label>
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
          <MoneyInput id="ev-discount" value={discount} onChange={setDiscount} percent={mode === 'percent'} />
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

      <dl className="order-sum">
        {off > 0 && (
          <>
            <div>
              <dt>Subtotal</dt>
              <dd>{inr(subtotal)}</dd>
            </div>
            <div>
              <dt>Discount{mode === 'percent' && <span> · {num(pct)}%</span>}</dt>
              <dd className={tooBig ? 'is-bad' : ''}>−{inr(off)}</dd>
            </div>
          </>
        )}
        <div className="order-total">
          <dt>Total{units > 0 && <span> · {plural(units, 'tiramisu', 'tiramisu')}</span>}</dt>
          <dd>{inr(total)}</dd>
        </div>
      </dl>

      {payment === 'cash' && units > 0 && <CashChange total={total} received={received} onChange={setReceived} />}

      <button type="button" className="btn btn-primary btn-block btn-lg" disabled={!ready} onClick={submit} aria-describedby="ev-hint">
        {busy ? 'Saving…' : 'Submit order'}
      </button>
      <p id="ev-hint" className="form-hint" aria-live="polite">
        {hint}
      </p>
    </Panel>
  );
}

function SalesPanel({ sales, error, onRetry, onChange }: { sales: EventSale[] | null; error: string | null; onRetry: () => void; onChange: (e: PreorderLink | null) => void }) {
  const toast = useToast();
  const [show, setShow] = useState<'all' | Payment>('all');
  const [open, setOpen] = useState<EventSale | null>(null);
  const [busy, setBusy] = useState(false);

  const all = sales ?? [];
  const shown = show === 'all' ? all : all.filter((x) => x.payment === show);

  const remove = async (sale: EventSale) => {
    setBusy(true);
    try {
      const e = await api.deleteEventSale(sale.id);
      toast(`Deleted the ${inr(sale.total)} order`);
      setOpen(null);
      onChange(e);
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Orders" id="ev-orders">
      {error && !sales ? (
        <LoadError message={error} onRetry={onRetry} />
      ) : !sales ? (
        <Spinner />
      ) : all.length === 0 ? (
        <Empty>No orders yet. Orders you submit show up here.</Empty>
      ) : (
        <>
          <div className="order-filter">
            <div className="segmented" role="tablist" aria-label="Show orders paid by">
              {(['all', 'cash', 'online'] as const).map((id) => (
                <button key={id} type="button" role="tab" aria-selected={show === id} className={show === id ? 'is-on' : ''} onClick={() => setShow(id)}>
                  {id === 'all' ? 'All' : payLabel(id)} ({id === 'all' ? all.length : all.filter((x) => x.payment === id).length})
                </button>
              ))}
            </div>
            {show !== 'all' && <span className="order-filter-total">{inr(shown.reduce((sum, x) => sum + x.total, 0))}</span>}
          </div>
          <ul className="order-list">
            {shown.map((x) => (
              <li key={x.id}>
                <button type="button" className="order-row" onClick={() => setOpen(x)}>
                  <span className="order-time">{clockTime(x.createdAt)}</span>
                  <span className="order-items">
                    {x.items.map((i) => `${i.qty} ${i.name}`).join(' · ')}
                    {x.discount > 0 && <span className="order-discount-note"> · −{inr(x.discount)}</span>}
                  </span>
                  <span className={`pill pill-${x.payment}`}>{payLabel(x.payment)}</span>
                  <span className="order-amount">{inr(x.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open ? `Order at ${clockTime(open.createdAt)}` : ''}>
        {open && (
          <div className="po-sheet">
            <p className="meta">{shortDay(open.createdAt.slice(0, 10))}</p>
            <dl className="order-sum">
              {open.items.map((i) => (
                <div key={i.productId}>
                  <dt>
                    {i.qty} × {i.name} <span className="meta">at {inr(i.unitPrice)}</span>
                  </dt>
                  <dd>{inr(i.unitPrice * i.qty)}</dd>
                </div>
              ))}
              {open.discount > 0 && (
                <div>
                  <dt>Discount</dt>
                  <dd>−{inr(open.discount)}</dd>
                </div>
              )}
              <div className="order-total">
                <dt>Paid {payLabel(open.payment).toLowerCase()}</dt>
                <dd>{inr(open.total)}</dd>
              </div>
            </dl>
            <div className="sheet-actions">
              <button type="button" className="btn btn-quiet btn-block" disabled={busy} onClick={() => window.confirm('Delete this order? Its tiramisu go back into stock.') && void remove(open)}>
                Delete this order
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </Panel>
  );
}
