import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import { Worker } from '../api/types';
import { usePolling } from '../hooks/usePolling';
import { StatusBadge } from '../components/StatusBadge';
import { HeartbeatPulse } from '../components/HeartbeatPulse';

export function WorkersPage() {
  const { projectId } = useParams();
  const { data, loading } = usePolling(
    () => api.get<{ data: Worker[] }>(`/metrics/projects/${projectId}/workers`),
    3000,
    [projectId],
  );

  return (
    <div className="px-8 py-6">
      <h1 className="mb-1 text-lg font-semibold text-ash-100">Workers</h1>
      <p className="mb-6 text-sm text-ash-500">
        Every process currently polling this project's queues, with its most recent heartbeat.
      </p>

      {loading && <div className="text-sm text-ash-500">Loading…</div>}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {data?.data.map((w) => {
          const staleMs = Date.now() - new Date(w.last_seen_at).getTime();
          const alive = w.status !== 'OFFLINE' && staleMs < 15000;
          return (
            <div key={w.id} className="panel p-4">
              <div className="mb-2 flex items-center justify-between">
                <div className="font-mono text-sm text-ash-100">{w.hostname}</div>
                <StatusBadge status={w.status} />
              </div>
              <div className="mb-3 flex items-center gap-2">
                <HeartbeatPulse alive={alive} />
                <span className="text-xs text-ash-700">
                  {alive ? 'live' : 'stale'} · last seen {Math.round(staleMs / 1000)}s ago
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-ash-500">
                <div>
                  PID <span className="font-mono text-ash-300">{w.pid ?? '—'}</span>
                </div>
                <div>
                  Load{' '}
                  <span className="font-mono text-ash-300">
                    {w.current_load}/{w.concurrency}
                  </span>
                </div>
                <div>
                  CPU (1m avg) <span className="font-mono text-ash-300">{w.cpu_pct?.toFixed(2) ?? '—'}</span>
                </div>
                <div>
                  Memory <span className="font-mono text-ash-300">{w.memory_mb ? `${w.memory_mb.toFixed(0)}MB` : '—'}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {data?.data.length === 0 && !loading && (
        <div className="mt-6 text-sm text-ash-700">
          No workers registered yet. Start one with <code className="font-mono">npm run worker</code> in the backend.
        </div>
      )}
    </div>
  );
}
