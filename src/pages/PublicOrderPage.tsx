import { useEffect, useRef, useState } from 'react';
import { Check, Clock, Copy, MapPin } from 'lucide-react';
import { ApiError, api, newClientId } from '../api';
import { Empty, LoadError, Spinner, Stepper } from '../components/ui';
import { inr, plural } from '../lib/format';
import type { Preorder, PublicPreorderPage } from '../types';

/** "Fri, 12 Dec, 6:00 pm" */
export function whenLabel(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

const CLOSED_TEXT = {
  off: 'Pre-orders on this page are closed.',
  time: 'Pre-orders on this page have closed.',
  full: 'Every tiramisu on this page is booked.',
} as const;

// Codes booked from this phone, so they can be found again after closing the page
const SAVED_KEY = 'misu.preorders';
type Saved = { slug: string; code: string; name: string; total: number; units: number; at: string };

function readSaved(slug: string): Saved[] {
  try {
    const all = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as Saved[];
    return Array.isArray(all) ? all.filter((s) => s.slug === slug) : [];
  } catch {
    return [];
  }
}

function remember(entry: Saved) {
  try {
    const all = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as Saved[];
    localStorage.setItem(SAVED_KEY, JSON.stringify([entry, ...(Array.isArray(all) ? all : [])].slice(0, 30)));
  } catch {
    // Private mode: the code is still on screen to copy
  }
}

/**
 * The page a pre-order link opens, for anyone: pick tiramisu, give a name and number,
 * and get a code to show at the stall. Payment happens at the stall.
 */
export function PublicOrderPage({ slug }: { slug: string }) {
  const [page, setPage] = useState<PublicPreorderPage | null>(null);
  const [error, setError] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  // Bots fill every box; people never see this one
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState<Preorder | null>(null);
  const [saved, setSaved] = useState<Saved[]>(() => readSaved(slug));
  // Kept for the same booking, so a retry after a dropped connection does not book twice
  const clientId = useRef(newClientId());

  const load = () => {
    setError('');
    api
      .publicPreorder(slug)
      .then((p) => {
        setPage(p);
        document.title = `Pre-order · ${p.place} · MISU`;
      })
      .catch((err: Error) => setError(err.message));
  };
  useEffect(load, [slug]);

  if (error && !page) {
    return (
      <PublicShell>
        {error.includes('does not exist') ? <Empty>{error}</Empty> : <LoadError message={error} onRetry={load} />}
      </PublicShell>
    );
  }
  if (!page) {
    return (
      <PublicShell>
        <div className="page-loading">
          <Spinner />
        </div>
      </PublicShell>
    );
  }

  if (done) {
    return (
      <PublicShell>
        <Booked order={done} pickup={page.pickup} onAnother={() => {
          setDone(null);
          clientId.current = newClientId();
        }} />
      </PublicShell>
    );
  }

  const lines = page.flavours.filter((f) => (qty[f.id] ?? 0) > 0);
  const units = lines.reduce((s, f) => s + qty[f.id], 0);
  const total = lines.reduce((s, f) => s + f.price * qty[f.id], 0);
  const cap = Math.min(page.maxPerOrder, page.left ?? Infinity);
  const digits = phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');

  let hint = '';
  if (units === 0) hint = 'Pick at least one tiramisu';
  else if (units > cap) hint = page.left !== null && page.left < page.maxPerOrder ? `Only ${page.left} left to book` : `Up to ${page.maxPerOrder} tiramisu in one order`;
  else if (name.trim().length < 2) hint = 'Enter your name';
  else if (!/^[6-9]\d{9}$/.test(digits)) hint = 'Enter your 10-digit mobile number';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hint || busy) return;
    setBusy(true);
    setFormError('');
    try {
      const res = await api.placePreorder(slug, {
        name: name.trim(),
        phone: digits,
        note: '',
        items: lines.map((f) => ({ productId: f.id, qty: qty[f.id] })),
        clientId: clientId.current,
        website,
      });
      remember({ slug, code: res.code, name: res.name, total: res.total, units, at: res.createdAt });
      setSaved(readSaved(slug));
      setQty({});
      setDone(res);
      window.scrollTo(0, 0);
    } catch (err) {
      setFormError((err as Error).message);
      // Closed or sold out meanwhile: show the page as it is now
      if (err instanceof ApiError && err.status === 409) load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicShell>
      <header className="po-head">
        <p className="po-kicker">Pre-order MISU tiramisu</p>
        <h1>{page.place}</h1>
        {page.message && <p className="po-message">{page.message}</p>}
        <ul className="po-facts">
          {page.pickup && (
            <li>
              <MapPin size={18} aria-hidden="true" />
              <span>{page.pickup}</span>
            </li>
          )}
          {page.closesAt && !page.closed && (
            <li>
              <Clock size={18} aria-hidden="true" />
              <span>Book before {whenLabel(page.closesAt)}</span>
            </li>
          )}
        </ul>
      </header>

      {saved.length > 0 && (
        <section className="panel po-saved">
          <h2>Your pre-orders</h2>
          <ul>
            {saved.map((s) => (
              <li key={s.code}>
                <strong className="po-code-sm">{s.code}</strong>
                <span>
                  {s.name} · {plural(s.units, 'tiramisu', 'tiramisu')} · {inr(s.total)}
                </span>
              </li>
            ))}
          </ul>
          <p className="meta">Show the code at the stall to collect and pay.</p>
        </section>
      )}

      {page.closed ? (
        <section className="panel">
          <Empty>{CLOSED_TEXT[page.closed]}</Empty>
        </section>
      ) : (
        <form className="panel po-form" onSubmit={submit} noValidate>
          <h2>Your order</h2>
          {page.left !== null && <p className="meta">{plural(page.left, 'tiramisu', 'tiramisu')} left to book</p>}
          <ul className="flavour-list">
            {page.flavours.map((f) => {
              const n = qty[f.id] ?? 0;
              return (
                <li key={f.id} className={n > 0 ? 'is-picked' : ''}>
                  <button type="button" className="flavour-name" onClick={() => setQty({ ...qty, [f.id]: Math.min(n + 1, cap) })}>
                    <strong>{f.name}</strong>
                    <span>{inr(f.price)}</span>
                  </button>
                  <Stepper value={n} label={f.name} onChange={(v) => setQty({ ...qty, [f.id]: Math.min(v, cap) })} />
                </li>
              );
            })}
          </ul>

          <div className="field">
            <label htmlFor="po-name">Your name</label>
            <input id="po-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
          </div>
          <div className="field">
            <label htmlFor="po-phone">Mobile number</label>
            <input
              id="po-phone"
              className="input"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d+\-\s]/g, ''))}
              maxLength={16}
              autoComplete="tel"
            />
          </div>
          <div className="po-trap" aria-hidden="true">
            <label htmlFor="po-website">Website</label>
            <input id="po-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>

          <dl className="order-sum">
            <div className="order-total">
              <dt>Total{units > 0 && <span> · {plural(units, 'tiramisu', 'tiramisu')}</span>}</dt>
              <dd>{inr(total)}</dd>
            </div>
          </dl>
          <p className="meta">Pay at the stall when you collect, by cash or online.</p>

          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={Boolean(hint) || busy}>
            {busy ? 'Booking…' : 'Book my tiramisu'}
          </button>
          <p className={`form-hint ${formError ? 'is-bad' : ''}`} role={formError ? 'alert' : undefined} aria-live="polite">
            {formError || hint}
          </p>
        </form>
      )}
    </PublicShell>
  );
}

function Booked({ order, pickup, onAnother }: { order: Preorder; pickup: string; onAnother: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(order.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the code is large on screen to write down
    }
  };
  const units = order.items.reduce((s, i) => s + i.qty, 0);

  return (
    <section className="panel po-done">
      <Check size={32} className="po-done-icon" aria-hidden="true" />
      <h1>Booked, {order.name.split(' ')[0]}!</h1>
      <p>Show this code at the stall to collect your tiramisu.</p>
      <p className="po-code" aria-label={`Your code is ${order.code.split('').join(' ')}`}>
        {order.code}
      </p>
      <button type="button" className="btn btn-quiet" onClick={copy}>
        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {copied ? 'Copied' : 'Copy code'}
      </button>
      <p className="meta">Copy it or take a screenshot. It is also saved on this phone.</p>

      <dl className="order-sum">
        {order.items.map((i) => (
          <div key={i.productId}>
            <dt>
              {i.qty} × {i.name}
            </dt>
            <dd>{inr(i.unitPrice * i.qty)}</dd>
          </div>
        ))}
        <div className="order-total">
          <dt>To pay at the stall · {plural(units, 'tiramisu', 'tiramisu')}</dt>
          <dd>{inr(order.total)}</dd>
        </div>
      </dl>
      {pickup && (
        <p className="po-pickup">
          <MapPin size={18} aria-hidden="true" />
          {pickup}
        </p>
      )}
      <button type="button" className="link-btn" onClick={onAnother}>
        Book another order
      </button>
    </section>
  );
}

function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="po-shell">
      <div className="po-brand">
        <img src="/logo-240.webp" alt="" width={40} height={40} />
        <div>
          <strong>MISU</strong>
          <span>Tiramisu</span>
        </div>
      </div>
      <main className="po-main">{children}</main>
    </div>
  );
}
