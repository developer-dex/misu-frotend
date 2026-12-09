import { useState, type FormEvent } from 'react';
import { Check, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useToast } from '../components/Toast';
import { Empty, LoadError, MoneyInput, Panel, Sheet, Spinner, toAmount } from '../components/ui';
import { useBranch } from '../lib/branch';
import { inr, num, plural } from '../lib/format';
import { useLoad } from '../lib/useLoad';
import type { EventKind, PreorderLink, PreorderLinkInput } from '../types';
import { whenLabel } from './PublicOrderPage';

export const linkUrl = (slug: string) => `${window.location.origin}/order/${slug}`;

/** Copies text, falling back to a hidden box for browsers that block the clipboard API. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

/** Tiramisu still unsold at a stall event, across the flavours on sale */
function stallLeft(l: PreorderLink): number {
  return l.flavours.reduce((sum, f) => sum + Math.max(0, (l.stock?.[f.id] ?? 0) - (l.sold?.[f.id] ?? 0)), 0);
}

/** "Taking orders", "Closed" or "Switched off", with when it closes */
export function LinkStatus({ link }: { link: PreorderLink }) {
  return (
    <>
      <span className={`pill ${link.open ? 'pill-live' : 'pill-off'}`}>{link.open ? 'Taking orders' : link.active ? 'Closed' : 'Switched off'}</span>
      {link.closesAt && ` · ${new Date(link.closesAt) > new Date() ? 'closes' : 'closed'} ${whenLabel(link.closesAt)}`}
    </>
  );
}

/**
 * Pre-orders, kept apart from the stall: one link per place (a college, an office) where people book
 * tiramisu ahead and get a code. Each link has its own selling page where bookings are collected and paid.
 * None of it counts in the stall's takings or reports.
 */
export function PreordersPage() {
  const links = useLoad(() => api.preorderLinks(), [], 'preorder-links');
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();

  return (
    <div className="page">
      <div className="title-row">
        <div>
          <h1>Events</h1>
          <p className="subtitle">Pre-orders and stalls you hold elsewhere, kept apart from your regular sales</p>
        </div>
        <div className="title-actions">
          <button type="button" className="day-picker page-refresh" onClick={() => void links.reload()} disabled={links.loading} aria-label="Refresh events">
            <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" className={links.loading ? 'is-spinning' : ''} />
            <span>{links.loading ? 'Refreshing' : 'Refresh'}</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" />
            New event
          </button>
        </div>
      </div>

      {links.error && !links.data ? (
        <LoadError message={links.error} onRetry={links.reload} />
      ) : !links.data ? (
        <div className="page-loading">
          <Spinner />
        </div>
      ) : links.data.length === 0 ? (
        <Panel>
          <Empty>No events yet. Make a pre-order for a place like a college, or a stall you hold somewhere.</Empty>
        </Panel>
      ) : (
        <ul className="po-links">
          {links.data.map((l) => (
            <li key={l.id}>
              <Link to={`/events/${l.id}`} className={`panel po-link-row ${l.open ? '' : 'is-closed'}`}>
                <div className="po-link-row-main">
                  <h2>{l.place}</h2>
                  {l.kind === 'stall' ? (
                    <>
                      <p className="meta">
                        <span className="pill pill-live">Stall</span>
                        {l.pickup && ` · ${l.pickup}`}
                      </p>
                      <p className="po-link-row-figures">
                        <span>
                          <strong>{inr(l.sales?.total ?? 0)}</strong> sold
                        </span>
                        <span>
                          <strong>{num(stallLeft(l))}</strong> left of {num(Object.values(l.stock ?? {}).reduce((a, b) => a + b, 0))}
                        </span>
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="meta">
                        <span className="pill pill-hold">Pre-order</span> <LinkStatus link={l} />
                      </p>
                      <p className="po-link-row-figures">
                        <span>
                          <strong>{plural(l.pending.units, 'tiramisu', 'tiramisu')}</strong> waiting
                        </span>
                        <span>
                          <strong>{inr(l.collected.paid)}</strong> collected
                        </span>
                      </p>
                    </>
                  )}
                </div>
                <ChevronRight size={20} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title="New event">
        {adding && (
          <LinkForm
            link={null}
            onDone={(saved) => {
              setAdding(false);
              if (saved) navigate(`/events/${saved.id}`);
              else void links.reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

/** "2026-12-12T18:00" for a datetime-local box, in this phone's time */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function LinkForm({ link, onDone }: { link: PreorderLink | null; onDone: (saved: PreorderLink | null) => void }) {
  const toast = useToast();
  const { branches, currentId } = useBranch();
  const [branchId, setBranchId] = useState(link?.branchId ?? currentId ?? branches[0]?.id ?? '');
  const products = useLoad(() => api.products(branchId), [branchId], `products:${branchId}`);
  const [kind, setKind] = useState<EventKind>(link?.kind ?? 'preorder');
  const stall = kind === 'stall';
  const [place, setPlace] = useState(link?.place ?? '');
  // Stall events: how many of each flavour are taken along, as typed
  const [stock, setStock] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(link?.stock ?? {}).map(([id, n]) => [id, String(n)])),
  );
  const [picked, setPicked] = useState<string[] | null>(link?.productIds ?? null);
  // This page's own prices as typed; empty = the branch price
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(link?.prices ?? {}).map(([id, price]) => [id, String(price)])),
  );
  const [pickup, setPickup] = useState(link?.pickup ?? '');
  const [message, setMessage] = useState(link?.message ?? '');
  const [closesAt, setClosesAt] = useState(toLocalInput(link?.closesAt ?? null));
  const [maxUnits, setMaxUnits] = useState(link?.maxUnits ? String(link.maxUnits) : '');
  const [maxPerOrder, setMaxPerOrder] = useState(String(link?.maxPerOrder ?? 10));
  const [active, setActive] = useState(link?.active ?? true);
  const [busy, setBusy] = useState(false);

  const flavours = (products.data ?? []).filter((p) => p.active);
  // A new link starts with every flavour picked
  const chosen = picked ?? flavours.map((p) => p.id);
  const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!place.trim()) return toast('Enter the event or place', { tone: 'error' });
    if (chosen.length === 0) return toast('Pick at least one flavour', { tone: 'error' });
    const body: PreorderLinkInput = {
      kind,
      place: place.trim(),
      stock: stall ? Object.fromEntries(chosen.map((id) => [id, Math.max(0, Math.round(Number(stock[id]) || 0))])) : {},
      branchId,
      // Keep the menu order
      productIds: flavours.map((p) => p.id).filter((id) => chosen.includes(id)),
      // Only real changes: a price equal to the branch's stays linked to it
      prices: Object.fromEntries(
        flavours
          .filter((p) => chosen.includes(p.id) && (prices[p.id] ?? '').trim() !== '' && toAmount(prices[p.id]) !== p.price)
          .map((p) => [p.id, toAmount(prices[p.id])]),
      ),
      pickup: pickup.trim(),
      message: message.trim(),
      closesAt: closesAt ? new Date(closesAt).toISOString() : null,
      maxUnits: maxUnits ? Math.max(1, Math.round(Number(maxUnits))) : null,
      maxPerOrder: Math.min(50, Math.max(1, Math.round(Number(maxPerOrder) || 10))),
      active,
    };
    setBusy(true);
    try {
      const saved = link ? await api.updatePreorderLink(link.id, body) : await api.addPreorderLink(body);
      if (!link && !stall) toast((await copyText(linkUrl(saved.slug))) ? 'Event made and its link copied. Share it!' : 'Event made');
      else if (!link) toast('Event made. Start selling!');
      else toast('Saved');
      onDone(saved);
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!link || !window.confirm(stall ? `Delete the event ${link.place}?` : `Delete the event ${link.place}? Its link stops working for anyone who has it.`)) return;
    try {
      await api.deletePreorderLink(link.id);
      toast(`Deleted ${link.place}`);
      onDone(null);
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
    }
  };

  const booked = link ? link.pending.orders + link.collected.orders + link.cancelled.orders + (link.sales?.orders ?? 0) : 0;

  return (
    <form className="po-form-admin" onSubmit={save}>
      {!link && (
        <fieldset className="field">
          <legend>Kind of event</legend>
          <div className="po-kinds" role="radiogroup" aria-label="Kind of event">
            {(
              [
                ['preorder', 'Pre-order', 'Share a link, people book ahead and collect later'],
                ['stall', 'Stall', 'Take stock to a place and sell there'],
              ] as const
            ).map(([id, title, text]) => (
              <button key={id} type="button" role="radio" aria-checked={kind === id} className={`po-kind ${kind === id ? 'is-on' : ''}`} onClick={() => setKind(id)}>
                <strong>{title}</strong>
                <span>{text}</span>
                {kind === id && <Check size={18} className="pay-check" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="field">
        <label htmlFor="pl-place">Event or place</label>
        <input id="pl-place" className="input" placeholder={stall ? 'e.g. Sunday market, Sindhu Bhavan' : 'e.g. LD College of Engineering'} value={place} onChange={(e) => setPlace(e.target.value)} maxLength={60} />
      </div>

      {branches.length > 1 && (
        <div className="field">
          <label htmlFor="pl-branch">{stall ? 'Prices from' : 'Collect at (sets the prices)'}</label>
          <select id="pl-branch" className="input" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <fieldset className="field">
        <legend>{stall ? 'Flavours you take' : 'Flavours on the page'}</legend>
        {!products.data ? (
          <Spinner />
        ) : (
          <div className="chips">
            {flavours.map((p) => {
              const on = chosen.includes(p.id);
              return (
                <button key={p.id} type="button" className={`chip ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => toggle(p.id)}>
                  {on && <Check size={14} aria-hidden="true" />} {p.name}
                </button>
              );
            })}
          </div>
        )}
      </fieldset>

      {flavours.some((p) => chosen.includes(p.id)) && (
        <fieldset className="field">
          <legend>{stall ? 'Price at this event' : 'Price on this page'}</legend>
          <ul className="po-prices">
            {flavours
              .filter((p) => chosen.includes(p.id))
              .map((p) => (
                <li key={p.id}>
                  <label htmlFor={`pl-price-${p.id}`}>{p.name}</label>
                  <MoneyInput id={`pl-price-${p.id}`} value={prices[p.id] ?? ''} placeholder={String(p.price)} onChange={(v) => setPrices({ ...prices, [p.id]: v })} />
                </li>
              ))}
          </ul>
          <p className="field-hint">Leave empty to use the usual price ({branches.length > 1 ? 'of that branch' : 'shown in grey'}).</p>
        </fieldset>
      )}

      {stall && flavours.some((p) => chosen.includes(p.id)) && (
        <fieldset className="field">
          <legend>How many you take</legend>
          <ul className="po-prices">
            {flavours
              .filter((p) => chosen.includes(p.id))
              .map((p) => (
                <li key={p.id}>
                  <label htmlFor={`pl-stock-${p.id}`}>{p.name}</label>
                  <input
                    id={`pl-stock-${p.id}`}
                    className="input"
                    inputMode="numeric"
                    placeholder="0"
                    value={stock[p.id] ?? ''}
                    onChange={(e) => setStock({ ...stock, [p.id]: e.target.value.replace(/\D/g, '') })}
                  />
                </li>
              ))}
          </ul>
          <p className="field-hint">You can change these later, for example when you bring more.</p>
        </fieldset>
      )}

      <div className="field">
        <label htmlFor="pl-pickup">{stall ? <>When and where <span className="meta">(optional)</span></> : 'When and where to collect'}</label>
        <textarea
          id="pl-pickup"
          className="input po-textarea"
          rows={2}
          placeholder={stall ? 'e.g. Sunday 14 Dec, 10 am – 8 pm' : 'e.g. Saturday 13 Dec, 4–7 pm, at the main gate'}
          value={pickup}
          onChange={(e) => setPickup(e.target.value)}
          maxLength={300}
        />
      </div>

      {!stall && (
        <>
          <div className="field">
            <label htmlFor="pl-message">
              Message <span className="meta">(optional)</span>
            </label>
            <textarea
              id="pl-message"
              className="input po-textarea"
              rows={2}
              placeholder="e.g. Fresh tiramisu made the same morning. Pay when you collect."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
            />
          </div>

          <div className="field">
            <label htmlFor="pl-closes">
              Stop taking orders at <span className="meta">(optional)</span>
            </label>
            <input id="pl-closes" className="input" type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="pl-max">
                Most tiramisu in all <span className="meta">(optional)</span>
              </label>
              <input id="pl-max" className="input" inputMode="numeric" placeholder="No limit" value={maxUnits} onChange={(e) => setMaxUnits(e.target.value.replace(/\D/g, ''))} />
            </div>
            <div className="field">
              <label htmlFor="pl-per">Most in one order</label>
              <input id="pl-per" className="input" inputMode="numeric" value={maxPerOrder} onChange={(e) => setMaxPerOrder(e.target.value.replace(/\D/g, ''))} />
            </div>
          </div>

        </>
      )}

      {link && !stall && (
        <label className="po-toggle">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Taking orders (switch off to close the page)
        </label>
      )}

      <div className="sheet-actions">
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {link ? 'Save' : 'Make the event'}
        </button>
        {link && booked === 0 && (
          <button type="button" className="btn btn-quiet btn-block" onClick={remove}>
            Delete this event
          </button>
        )}
      </div>
    </form>
  );
}
