import { NavLink, useParams } from 'react-router-dom';
import { HeartbeatPulse } from './HeartbeatPulse';
import { useAuth } from '../context/AuthContext';

const linkCls = ({ isActive }: { isActive: boolean }) =>
  `block rounded px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-ink-700 text-signal-amber' : 'text-ash-500 hover:bg-ink-800 hover:text-ash-100'
  }`;

export function Sidebar() {
  const { projectId } = useParams();
  const { logout } = useAuth();

  if (!projectId) return null;
  const base = `/p/${projectId}`;

  return (
    <aside className="flex h-screen w-56 flex-col border-r border-ink-600 bg-ink-900 px-3 py-4">
      <div className="mb-6 flex items-center gap-2 px-2">
        <HeartbeatPulse />
      </div>
      <div className="mb-4 px-2 text-xs uppercase tracking-widest text-ash-700">Scheduler</div>
      <nav className="flex flex-col gap-1">
        <NavLink to={`${base}/overview`} className={linkCls}>Overview</NavLink>
        <NavLink to={`${base}/queues`} className={linkCls}>Queues</NavLink>
        <NavLink to={`${base}/workers`} className={linkCls}>Workers</NavLink>
      </nav>
      <div className="mt-auto">
        <button
          onClick={logout}
          className="focus-ring w-full rounded px-3 py-2 text-left text-sm text-ash-500 hover:bg-ink-800 hover:text-signal-red"
        >
          Sign out
        </button>
      </div>
    </aside>
  );
}
