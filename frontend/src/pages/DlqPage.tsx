import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import { DlqEntry, Paginated } from '../api/types';
import { usePolling } from '../hooks/usePolling';

export function DlqPage() {
  const { projectId, queueId } = useParams();
  const { data, loading, error } = usePolling(
    () => api.get<Paginated<DlqEntry>>(`/projects/${projectId}/queues/${queueId}/dlq?pageSize=50`),
    5000,
    [queueId],
  );

  async function replay(entryId: string) {
    await api.post(`/projects/${projectId}/queues/${queueId}/dlq/${entryId}/replay`);
  }

  return (
    <div className="px-8 py-6">
      <h1 className="mb-1 text-lg font-semibold text-ash-100">Dead letter queue</h1>
      <p className="mb-6 text-sm text-ash-500">
        Jobs that exhausted every retry attempt. Replaying re-queues the original job with a clean attempt counter.
      </p>

      {loading && <div className="text-sm text-ash-500">Loading…</div>}
      {error && <div className="text-sm text-signal-red">Failed to load dead letter entries.</div>}

      <div className="flex flex-col gap-3">
        {data?.data.map((entry) => (
          <div key={entry.id} className="panel p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="font-medium text-ash-100">{entry.job_name}</div>
              <button className="btn-primary" onClick={() => replay(entry.id)}>
                Replay
              </button>
            </div>
            <div className="mb-2 text-xs text-ash-500">
              {entry.attempts_made} attempts · moved {new Date(entry.moved_at).toLocaleString()}
            </div>
            {entry.final_error && (
              <div className="mb-2 rounded bg-signal-red/10 px-3 py-2 text-xs text-signal-red">
                {entry.final_error}
              </div>
            )}
            <details>
              <summary className="cursor-pointer text-xs text-ash-500">Payload snapshot</summary>
              <pre className="mt-2 overflow-x-auto rounded bg-ink-900 p-3 font-mono text-xs text-ash-300">
                {JSON.stringify(entry.payload_snapshot, null, 2)}
              </pre>
            </details>
          </div>
        ))}
        {data?.data.length === 0 && !loading && (
          <div className="text-sm text-ash-700">Nothing here — no jobs have exhausted their retries.</div>
        )}
      </div>
    </div>
  );
}
