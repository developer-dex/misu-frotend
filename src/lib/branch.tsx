import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { api } from '../api';
import type { Branch } from '../types';
import { useLoad } from './useLoad';

const KEY = 'misu.branch';

function readSaved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

type BranchState = {
  /** Every branch, switched off ones too (reports still show their sales) */
  branches: Branch[];
  /** The ones that can sell */
  active: Branch[];
  /** The branch this device is working at; null only when the list could not be loaded */
  current: Branch | null;
  /** The id to send with a request; empty means "the first branch" to the server */
  currentId: string;
  select: (id: string) => void;
  reload: () => Promise<void>;
  /** The list has loaded, or failed (then requests go without a branch and get the first one) */
  ready: boolean;
};

const BranchContext = createContext<BranchState | null>(null);

/** Loads the branches once for the whole app and remembers, per device, which one it is selling at. */
export function BranchProvider({ children }: { children: React.ReactNode }) {
  const list = useLoad(() => api.branches(), [], 'branches');
  const [saved, setSaved] = useState(readSaved);

  const select = useCallback((id: string) => {
    setSaved(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      // Private mode: the choice lasts until the page is closed
    }
  }, []);

  const value = useMemo<BranchState>(() => {
    const branches = list.data ?? [];
    const active = branches.filter((b) => b.active);
    // A remembered branch that was switched off or removed falls back to the first one
    const current = active.find((b) => b.id === saved) ?? active[0] ?? null;
    return {
      branches,
      active,
      current,
      currentId: current?.id ?? '',
      select,
      reload: list.reload,
      ready: list.data !== null || list.error !== null,
    };
  }, [list.data, list.error, list.reload, saved, select]);

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}

export function useBranch(): BranchState {
  const ctx = useContext(BranchContext);
  if (!ctx) throw new Error('useBranch must be used inside BranchProvider');
  return ctx;
}
