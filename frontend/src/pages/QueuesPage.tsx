import { FormEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { Queue } from '../api/types';
import { usePolling } from '../hooks/usePolling';

export function QueuesPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);

  const { data, loading, error } = usePolling(
    () => api.get<{ data: Queue[] }>(`/projects/${projectId}/queues?pageSize=100`),
    4000,
    [projectId],
  );

  return (
    <div className="px-8 py-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-ash-100">Queues</h1>
          <p className="text-sm text-ash-500">Priority, concurrency, and retry policy per queue.</p>
        </div>
        <button className="btn-primary" onClick={() => setShowForm((s) => !s)}>
          {showForm ? 'Cancel' : 'New queue'}
        </button>
      </div>

      {showForm && (
        <CreateQueueForm
          projectId={projectId!}
          onDone={() => setShowForm(false)}
        />
      )}

      {loading && <div className="text-sm text-ash-500">Loading…</div>}
      {error && <div className="text-sm text-signal-red">Failed to load queues.</div>}

      <div className="mt-2 overflow-hidden rounded-lg border border-ink-600">
        <table className="w-full text-left text-sm">
          <thead className="bg-ink-800 text-xs uppercase tracking-wider text-ash-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Concurrency</th>
              <th className="px-4 py-3">Queued</th>
              <th className="px-4 py-3">Running</th>
              <th className="px-4 py-3">Failed</th>
              <th className="px-4 py-3">Dead</th>
              <th className="px-4 py-3">State</th>
            </tr>
          </thead>
          <tbody>
            {data?.data.map((q) => (
              <tr
                key={q.id}
                onClick={() => navigate(`/p/${projectId}/queues/${q.id}`)}
                className="cursor-pointer border-t border-ink-600 bg-ink-900 hover:bg-ink-800"
              >
                <td className="px-4 py-3 font-medium text-ash-100">{q.name}</td>
                <td className="px-4 py-3 font-mono text-ash-300">{q.priority}</td>
                <td className="px-4 py-3 font-mono text-ash-300">{q.concurrency_limit}</td>
                <td className="px-4 py-3 font-mono text-signal-sky">{q.total_queued ?? 0}</td>
                <td className="px-4 py-3 font-mono text-signal-amber">{q.total_running ?? 0}</td>
                <td className="px-4 py-3 font-mono text-signal-red">{q.total_failed ?? 0}</td>
                <td className="px-4 py-3 font-mono text-signal-red">{q.total_dead ?? 0}</td>
                <td className="px-4 py-3">
                  {q.is_paused ? (
                    <span className="text-xs font-medium text-signal-amber">Paused</span>
                  ) : (
                    <span className="text-xs font-medium text-signal-green">Active</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.data.length === 0 && !loading && (
          <div className="px-4 py-8 text-center text-sm text-ash-700">
            No queues yet. Create one to start submitting jobs.
          </div>
        )}
      </div>
    </div>
  );
}

function CreateQueueForm({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const [name, setName] = useState('');
  const [priority, setPriority] = useState(0);
  const [concurrencyLimit, setConcurrencyLimit] = useState(5);
  const [strategy, setStrategy] = useState<'FIXED' | 'LINEAR' | 'EXPONENTIAL'>('EXPONENTIAL');
  const [maxAttempts, setMaxAttempts] = useState(5);
  const [baseDelayMs, setBaseDelayMs] = useState(1000);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/projects/${projectId}/queues`, {
        name,
        priority,
        concurrencyLimit,
        retryPolicy: { strategy, maxAttempts, baseDelayMs, maxDelayMs: 300000, jitter: true },
      });
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="panel mb-6 grid grid-cols-2 gap-3 p-5 md:grid-cols-3">
      <label className="flex flex-col gap-1 text-xs text-ash-500">
        Queue name
        <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ash-500">
        Priority (higher = served first)
        <input
          type="number"
          className="input"
          value={priority}
          onChange={(e) => setPriority(Number(e.target.value))}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ash-500">
        Concurrency limit
        <input
          type="number"
          min={1}
          className="input"
          value={concurrencyLimit}
          onChange={(e) => setConcurrencyLimit(Number(e.target.value))}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ash-500">
        Retry strategy
        <select className="input" value={strategy} onChange={(e) => setStrategy(e.target.value as typeof strategy)}>
          <option value="FIXED">Fixed</option>
          <option value="LINEAR">Linear</option>
          <option value="EXPONENTIAL">Exponential</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ash-500">
        Max attempts
        <input
          type="number"
          min={0}
          className="input"
          value={maxAttempts}
          onChange={(e) => setMaxAttempts(Number(e.target.value))}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ash-500">
        Base delay (ms)
        <input
          type="number"
          min={0}
          className="input"
          value={baseDelayMs}
          onChange={(e) => setBaseDelayMs(Number(e.target.value))}
        />
      </label>
      <div className="col-span-full flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button className="btn-primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create queue'}
        </button>
      </div>
    </form>
  );
}
