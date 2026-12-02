import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { api, downloadBackup } from '../api';
import { useToast } from '../components/Toast';
import { Empty, LoadError, MoneyInput, Panel, Spinner, toAmount } from '../components/ui';
import { inr } from '../lib/format';
import { useLoad } from '../lib/useLoad';
import type { Ingredient, Product } from '../types';

export function SettingsPage({ username, onLogout }: { username: string; onLogout: () => void }) {
  return (
    <div className="page">
      <div className="title-row">
        <div>
          <h1>Settings</h1>
          <p className="subtitle">Flavours, prices and the purchase list</p>
        </div>
      </div>
      <div className="settings-grid">
        <FlavoursPanel />
        <ItemsPanel />
        <BackupPanel />
        <Panel title="Account" id="account">
          <div className="account-row">
            <div className="settings-name">
              <strong>Logged in as {username}</strong>
              <span className="meta">You stay logged in on this device for 30 days.</span>
            </div>
            <button type="button" className="btn btn-quiet" onClick={onLogout}>
              Log out
            </button>
          </div>
        </Panel>
      </div>
    </div>
  );
}

/** "1.4 MB", "320 KB" */
function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Everything in the database as one file, to keep before old data is cleared out. */
function BackupPanel() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const { filename, bytes } = await downloadBackup();
      toast(`Saved ${filename} (${fileSize(bytes)})`);
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Backup" id="backup">
      <div className="account-row">
        <div className="settings-name">
          <strong>Download all data</strong>
          <span className="meta">Every sale, session, purchase, stock entry, flavour and item, in one JSON file to keep on your computer. Take one before clearing old data.</span>
        </div>
        <button type="button" className="btn btn-quiet" onClick={download} disabled={busy}>
          {busy ? 'Preparing…' : 'Download backup'}
        </button>
      </div>
    </Panel>
  );
}

function FlavoursPanel() {
  const products = useLoad(() => api.products(), [], 'products');
  const toast = useToast();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || toAmount(price) <= 0) return toast('Enter a name and a price', { tone: 'error' });
    try {
      const p = await api.addProduct({ name: name.trim(), price: toAmount(price) });
      setName('');
      setPrice('');
      toast(`Added ${p.name}`);
      void products.reload();
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
    }
  };

  return (
    <Panel title="Flavours and prices" id="flavours">
      {products.error && <LoadError message={products.error} onRetry={products.reload} />}
      {!products.data && !products.error && <Spinner />}
      {products.data && (
        <ul className="settings-list">
          {products.data.map((p) => (
            <FlavourRow key={p.id} product={p} onChange={products.reload} />
          ))}
        </ul>
      )}
      <p className="meta settings-note">A new price applies to orders from now on. Past orders keep the price they were sold at.</p>
      <form className="inline-form" onSubmit={add}>
        <input className="input" placeholder="New flavour, e.g. Nutella" value={name} onChange={(e) => setName(e.target.value)} aria-label="New flavour name" maxLength={60} />
        <MoneyInput id="new-flavour-price" value={price} onChange={setPrice} placeholder="Price" />
        <button type="submit" className="btn btn-quiet">
          Add
        </button>
      </form>
    </Panel>
  );
}

function FlavourRow({ product, onChange }: { product: Product; onChange: () => void }) {
  const toast = useToast();
  const [price, setPrice] = useState(String(product.price));
  useEffect(() => setPrice(String(product.price)), [product.price]);
  const dirty = toAmount(price) !== product.price;
  // null while not renaming
  const [name, setName] = useState<string | null>(null);

  const save = async (body: Partial<Pick<Product, 'name' | 'price' | 'active'>>, message: string) => {
    try {
      await api.updateProduct(product.id, body);
      toast(message);
      onChange();
      return true;
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
      return false;
    }
  };

  const rename = async (e: FormEvent) => {
    e.preventDefault();
    const next = (name ?? '').trim();
    if (!next) return toast('Enter a name', { tone: 'error' });
    if (next === product.name) return setName(null);
    if (await save({ name: next }, `${product.name} is now called ${next}`)) setName(null);
  };

  if (name !== null) {
    return (
      <li>
        <form className="rename-form" onSubmit={rename}>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setName(null)}
            aria-label={`New name for ${product.name}`}
            maxLength={60}
            autoFocus
          />
          <button type="submit" className="btn btn-primary">
            Save
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setName(null)}>
            Cancel
          </button>
        </form>
      </li>
    );
  }

  return (
    <li className={product.active ? '' : 'is-off'}>
      <div className="settings-name">
        <span className="settings-title">
          <strong>{product.name}</strong>
          <button type="button" className="icon-btn" onClick={() => setName(product.name)} aria-label={`Rename ${product.name}`} title="Rename">
            <Pencil size={15} aria-hidden />
          </button>
        </span>
        <span className="meta">{product.active ? `On sale at ${inr(product.price)}` : 'Not on sale'}</span>
      </div>
      <form
        className="settings-controls"
        onSubmit={(e) => {
          e.preventDefault();
          if (toAmount(price) > 0) void save({ price: toAmount(price) }, `${product.name} is now ${inr(toAmount(price))}`);
        }}
      >
        <MoneyInput id={`price-${product.id}`} value={price} onChange={setPrice} />
        {dirty ? (
          <button type="submit" className="btn btn-primary">
            Save
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => save({ active: !product.active }, product.active ? `${product.name} hidden from the order screen` : `${product.name} back on sale`)}
          >
            {product.active ? 'Hide' : 'Show'}
          </button>
        )}
      </form>
    </li>
  );
}

function ItemsPanel() {
  const items = useLoad(() => api.ingredients(), [], 'ingredients');
  const toast = useToast();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !unit.trim()) return toast('Enter a name and a unit', { tone: 'error' });
    try {
      await api.addIngredient({ name: name.trim(), unit: unit.trim() });
      setName('');
      setUnit('');
      void items.reload();
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
    }
  };

  const remove = async (item: Ingredient) => {
    try {
      await api.deleteIngredient(item.id);
      toast(`Removed ${item.name}. Past purchases are kept.`);
      void items.reload();
    } catch (err) {
      toast((err as Error).message, { tone: 'error' });
    }
  };

  return (
    <Panel title="Purchase list" id="items">
      {items.error && <LoadError message={items.error} onRetry={items.reload} />}
      {!items.data && !items.error && <Spinner />}
      {items.data && items.data.length === 0 && <Empty>No items yet. Add what you usually buy.</Empty>}
      {items.data && items.data.length > 0 && (
        <ul className="settings-list">
          {items.data.map((i) => (
            <li key={i.id}>
              <div className="settings-name">
                <strong>{i.name}</strong>
                <span className="meta">Counted in {i.unit}</span>
              </div>
              <button type="button" className="icon-btn" onClick={() => remove(i)} aria-label={`Remove ${i.name}`}>
                <Trash2 size={18} strokeWidth={1.75} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="inline-form" onSubmit={add}>
        <input className="input" placeholder="Item, e.g. Cocoa powder" value={name} onChange={(e) => setName(e.target.value)} aria-label="New item name" maxLength={60} />
        <input className="input input-unit" placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Unit" maxLength={20} />
        <button type="submit" className="btn btn-quiet">
          Add
        </button>
      </form>
    </Panel>
  );
}
