import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { Project } from '../api/types';
import { usePolling } from '../hooks/usePolling';

export function ProjectsPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);

  const { data, loading } = usePolling(() => api.get<{ data: Project[] }>('/projects'), 5000);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const project = await api.post<{ id: string; name: string; apiKey: string }>('/projects', { name });
      setNewKey(project.apiKey);
      setName('');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="mb-1 text-xl font-semibold text-ash-100">Projects</h1>
      <p className="mb-6 text-sm text-ash-500">
        Each project owns its own queues, workers, and API key for worker authentication.
      </p>

      {newKey && (
        <div className="mb-6 rounded border border-signal-amber/30 bg-signal-amber/5 p-4">
          <div className="text-sm font-medium text-signal-amber">
            Project created. Save this API key now — it won't be shown again.
          </div>
          <code className="mt-2 block break-all rounded bg-ink-900 px-3 py-2 font-mono text-xs text-ash-100">
            {newKey}
          </code>
          <p className="mt-2 text-xs text-ash-500">Set it as PROJECT_ID (and use it for worker auth) in the worker's .env.</p>
        </div>
      )}

      <form onSubmit={onCreate} className="mb-8 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New project name"
          className="input flex-1"
          required
        />
        <button className="btn-primary" disabled={creating}>
          {creating ? 'Creating…' : 'Create project'}
        </button>
      </form>

      {loading && <div className="text-sm text-ash-500">Loading…</div>}

      <div className="flex flex-col gap-2">
        {data?.data.map((p) => (
          <button
            key={p.id}
            onClick={() => navigate(`/p/${p.id}/overview`)}
            className="panel focus-ring flex items-center justify-between px-4 py-3 text-left hover:border-signal-amber/40"
          >
            <div>
              <div className="font-medium text-ash-100">{p.name}</div>
              <div className="text-xs text-ash-700">{p.queue_count ?? 0} queues</div>
            </div>
            <span className="text-ash-700">→</span>
          </button>
        ))}
        {data?.data.length === 0 && !loading && (
          <div className="text-sm text-ash-700">No projects yet — create one above to get started.</div>
        )}
      </div>
    </div>
  );
}
