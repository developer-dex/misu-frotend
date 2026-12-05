import { useEffect, useRef, useState } from 'react';
import { Check, MapPin, MoreVertical } from 'lucide-react';
import { useBranch } from '../lib/branch';

type Option = { id: string; name: string };

/**
 * The branch name with a ⋮ button beside it; the button opens a short list to switch.
 * Used wherever a screen is for one branch (or, in Reports, all of them).
 */
export function BranchPicker({ label, options, value, onChange }: { label: string; options: Option[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.id === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (!current) return null;

  return (
    <div className="branch-pick" ref={wrap}>
      <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
      <span className="branch-pick-name">
        <span className="visually-hidden">{label}: </span>
        {current.name}
      </span>
      <button
        type="button"
        className="icon-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Change ${label.toLowerCase()}`}
        title={`Change ${label.toLowerCase()}`}
        onClick={() => setOpen(!open)}
      >
        <MoreVertical size={18} />
      </button>
      {open && (
        <div className="branch-menu" role="menu" aria-label={label}>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="menuitemradio"
              aria-checked={o.id === current.id}
              onClick={() => {
                onChange(o.id);
                setOpen(false);
              }}
            >
              <span>{o.name}</span>
              {o.id === current.id && <Check size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Which branch this screen is working at. Shown only once there is more than one branch;
 * the choice is shared by Sell, Past days and Sessions and remembered on this device.
 */
export function BranchSwitch({ label = 'Branch' }: { label?: string }) {
  const { active, current, select } = useBranch();
  if (active.length < 2 || !current) return null;
  return <BranchPicker label={label} options={active} value={current.id} onChange={select} />;
}
