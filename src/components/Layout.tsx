import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { BarChart3, LogOut, Settings, ShoppingBasket, Store, Ticket, Timer } from 'lucide-react';
import { BranchProvider, useBranch } from '../lib/branch';
import { longDay, todayLocal } from '../lib/format';
import { Spinner } from './ui';

const NAV = [
  { to: '/', label: 'Sell', icon: Store, end: true, also: ['/past'] },
  { to: '/sessions', label: 'Sessions', icon: Timer },
  // One entry for the three ingredient screens (daily use, purchases, stock)
  { to: '/usage', label: 'Ingredients', icon: ShoppingBasket, also: ['/purchases', '/stock'] },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
  // Events (pre-orders), kept apart from the stall: share links, bookings and their own takings
  { to: '/events', label: 'Events', icon: Ticket },
];

function Brand() {
  return (
    <div className="brand">
      <img src="/logo-240.webp" alt="" width={36} height={36} />
      <div>
        <strong>MISU</strong>
        <span>Tiramisu stall</span>
      </div>
    </div>
  );
}

type NavEntry = (typeof NAV)[number] & { also?: string[] };

function isCurrent(n: NavEntry, pathname: string): boolean {
  const also = (n.also ?? []).some((p) => pathname.startsWith(p));
  if (n.end) return pathname === n.to || also;
  return pathname.startsWith(n.to) || also;
}

/** Screens wait for the branch list (one quick request, remembered after), so nothing loads for the wrong branch. */
function BranchGate({ children }: { children: React.ReactNode }) {
  const { ready } = useBranch();
  if (!ready) {
    return (
      <div className="page-loading">
        <Spinner />
      </div>
    );
  }
  return <>{children}</>;
}

export function Layout(props: { username: string; onLogout: () => void }) {
  return (
    <BranchProvider>
      <Shell {...props} />
    </BranchProvider>
  );
}

function Shell({ username, onLogout }: { username: string; onLogout: () => void }) {
  const { pathname } = useLocation();
  const current = NAV.find((n) => isCurrent(n, pathname));

  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={() => `nav-item ${isCurrent(n, pathname) ? 'active' : ''}`}>
              <n.icon size={18} strokeWidth={1.75} aria-hidden="true" />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span>{longDay(todayLocal())}</span>
          <div className="sidebar-user">
            <span className="avatar" aria-hidden="true">
              {username.charAt(0).toUpperCase()}
            </span>
            <span className="sidebar-username">{username}</span>
            <button type="button" className="icon-btn" onClick={onLogout} aria-label="Log out" title="Log out">
              <LogOut size={18} strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </aside>

      <header className="topbar">
        <img src="/logo-240.webp" alt="MISU" width={32} height={32} />
        <span className="topbar-title">{current?.label ?? 'MISU'}</span>
      </header>

      <main className="canvas">
        <BranchGate>
          <Outlet />
        </BranchGate>
      </main>

      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={() => `tab ${isCurrent(n, pathname) ? 'active' : ''}`}>
            <n.icon size={22} strokeWidth={1.75} aria-hidden="true" />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
