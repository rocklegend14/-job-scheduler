import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import { Job } from '../api/types';
import { usePolling } from '../hooks/usePolling';
import { StatusBadge } from '../components/StatusBadge';

export function JobDetailPage() {
  const { projectId, queueId, jobId } = useParams();
  const { data: job, error } = usePolling(
    () => api.get<Job>(`/projects/${projectId}/queues/${queueId}/jobs/${jobId}`),
    3000,
    [jobId],
  );

  async function retry() {
    await api.post(`/projects/${projectId}/queues/${queueId}/jobs/${jobId}/retry`);
  }
  async function cancel() {
    await api.post(`/projects/${projectId}/queues/${queueId}/jobs/${jobId}/cancel`);
  }

  if (error) return <div className="px-8 py-6 text-sm text-signal-red">Failed to load job.</div>;
  if (!job) return <div className="px-8 py-6 text-sm text-ash-500">Loading…</div>;

  return (
    <div className="px-8 py-6">
      <div className="mb-6 flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-ash-100">{job.name}</h1>
            <StatusBadge status={job.status} />
          </div>
          <p className="mt-1 font-mono text-xs text-ash-700">{job.id}</p>
        </div>
        <div className="flex gap-2">
          {(job.status === 'DEAD' || job.status === 'FAILED') && (
            <button className="btn-primary" onClick={retry}>
              Retry job
            </button>
          )}
          {(job.status === 'SCHEDULED' || job.status === 'QUEUED') && (
            <button className="btn-ghost" onClick={cancel}>
              Cancel job
            </button>
          )}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Field label="Type" value={job.type} />
        <Field label="Attempts" value={`${job.attempt_count} / ${job.max_attempts}`} />
        <Field label="Priority" value={String(job.priority)} />
        <Field label="Next run" value={new Date(job.next_run_at).toLocaleString()} />
      </div>

      {job.cron_expression && (
        <div className="mb-6">
          <div className="mb-1 text-xs uppercase tracking-wider text-ash-500">Cron expression</div>
          <code className="rounded bg-ink-900 px-3 py-1.5 font-mono text-sm text-ash-100">{job.cron_expression}</code>
        </div>
      )}

      <div className="mb-6">
        <div className="mb-2 text-xs uppercase tracking-wider text-ash-500">Payload</div>
        <pre className="panel overflow-x-auto p-4 font-mono text-xs text-ash-300">
          {JSON.stringify(job.payload, null, 2)}
        </pre>
      </div>

      <div className="mb-6">
        <div className="mb-2 text-xs uppercase tracking-wider text-ash-500">Execution history</div>
        <div className="overflow-hidden rounded-lg border border-ink-600">
          <table className="w-full text-left text-sm">
            <thead className="bg-ink-800 text-xs uppercase tracking-wider text-ash-500">
              <tr>
                <th className="px-4 py-2">Attempt</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Worker</th>
                <th className="px-4 py-2">Duration</th>
                <th className="px-4 py-2">Started</th>
                <th className="px-4 py-2">Error</th>
              </tr>
            </thead>
            <tbody>
              {job.executions?.map((ex) => (
                <tr key={ex.id} className="border-t border-ink-600 bg-ink-900">
                  <td className="px-4 py-2 font-mono">{ex.attempt_number}</td>
                  <td className="px-4 py-2">
                    <StatusBadge status={ex.status} />
                  </td>
                  <td className="px-4 py-2 font-mono text-xs text-ash-500">{ex.worker_id?.slice(0, 8) ?? '—'}</td>
                  <td className="px-4 py-2 font-mono text-ash-300">{ex.duration_ms ? `${ex.duration_ms}ms` : '—'}</td>
                  <td className="px-4 py-2 font-mono text-xs text-ash-500">{new Date(ex.started_at).toLocaleTimeString()}</td>
                  <td className="px-4 py-2 text-xs text-signal-red">{ex.error_message ?? ''}</td>
                </tr>
              ))}
              {job.executions?.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-sm text-ash-700">
                    No attempts yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <div className="mb-2 text-xs uppercase tracking-wider text-ash-500">Logs</div>
        <div className="panel max-h-64 overflow-y-auto p-3 font-mono text-xs">
          {job.logs?.map((log, i) => (
            <div key={i} className="flex gap-3 py-0.5">
              <span className="text-ash-700">{new Date(log.created_at).toLocaleTimeString()}</span>
              <span
                className={
                  log.level === 'ERROR' ? 'text-signal-red' : log.level === 'WARN' ? 'text-signal-amber' : 'text-ash-300'
                }
              >
                {log.level}
              </span>
              <span className="text-ash-300">{log.message}</span>
            </div>
          ))}
          {job.logs?.length === 0 && <div className="text-ash-700">No logs recorded.</div>}
        </div>
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel px-4 py-3">
      <div className="text-xs uppercase tracking-wider text-ash-500">{label}</div>
      <div className="mt-1 font-mono text-sm text-ash-100">{value}</div>
    </div>
  );
}
