import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const nav = [
  { to: '/worklist', label: 'Worklist' },
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/platforms', label: 'Platforms' },
  { to: '/audit', label: 'Audit' },
];

export function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/" className="font-semibold text-slate-800 tracking-tight">
            Utilization Review
          </Link>
          <nav className="flex gap-4 text-sm">
            {nav.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) =>
                  isActive ? 'text-indigo-600 font-medium' : 'text-slate-600 hover:text-slate-900'
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <span>{user?.displayName}</span>
            <button type="button" onClick={logout} className="text-indigo-600 font-medium">
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
