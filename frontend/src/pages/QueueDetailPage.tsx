import { FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { Job, JobType, Paginated, Queue } from '../api/types';
import { usePolling } from '../hooks/usePolling';
import { StatusBadge } from '../components/StatusBadge';

const JOB_TYPES: JobType[] = ['IMMEDIATE', 'DELAYED', 'SCHEDULED', 'RECURRING', 'BATCH'];

export function QueueDetailPage() {
  const { projectId, queueId } = useParams();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showForm, setShowForm] = useState(false);

  const { data: queue, loading } = usePolling(() => api.get<Queue>(`/projects/${projectId}/queues/${queueId}`), 4000, [
    queueId,
  ]);

  const jobsQuery = new URLSearchParams({ pageSize: '25' });
  if (statusFilter) jobsQuery.set('status', statusFilter);
  if (typeFilter) jobsQuery.set('type', typeFilter);

  const { data: jobs } = usePolling(
    () => api.get<Paginated<Job>>(`/projects/${projectId}/queues/${queueId}/jobs?${jobsQuery.toString()}`),
    3000,
    [queueId, statusFilter, typeFilter],
  );

  async function togglePause() {
    if (!queue) return;
    await api.post(`/projects/${projectId}/queues/${queueId}/${queue.is_paused ? 'resume' : 'pause'}`);
  }

  if (loading || !queue) return <div className="px-8 py-6 text-sm text-ash-500">Loading…</div>;

  return (
    <div className="px-8 py-6">
      <div className="mb-6 flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-ash-100">{queue.name}</h1>
            {queue.is_paused ? (
              <span className="text-xs font-medium text-signal-amber">Paused</span>
            ) : (
              <span className="text-xs font-medium text-signal-green">Active</span>
            )}
          </div>
          <p className="mt-1 text-sm text-ash-500">
            Priority {queue.priority} · Concurrency {queue.concurrency_limit} · Retry{' '}
            {queue.retry_strategy ?? 'none'} ({queue.max_attempts ?? '—'} attempts)
          </p>
        </div>
        <div className="flex gap-2">
          <Link to={`/p/${projectId}/queues/${queueId}/dlq`} className="btn-ghost">
            Dead letter queue
          </Link>
          <button className="btn-ghost" onClick={togglePause}>
            {queue.is_paused ? 'Resume queue' : 'Pause queue'}
          </button>
          <button className="btn-primary" onClick={() => setShowForm((s) => !s)}>
            {showForm ? 'Cancel' : 'Submit job'}
          </button>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <MiniStat label="Queued" value={queue.total_queued ?? 0} accent="text-signal-sky" />
        <MiniStat label="Running" value={queue.total_running ?? 0} accent="text-signal-amber" />
        <MiniStat label="Completed" value={queue.total_completed ?? 0} accent="text-signal-green" />
        <MiniStat label="Failed" value={queue.total_failed ?? 0} accent="text-signal-red" />
        <MiniStat label="Dead" value={queue.total_dead ?? 0} accent="text-signal-red" />
      </div>

      {showForm && <SubmitJobForm projectId={projectId!} queueId={queueId!} onDone={() => setShowForm(false)} />}

      <div className="mb-3 flex gap-2">
        <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          {['SCHEDULED', 'QUEUED', 'CLAIMED', 'RUNNING', 'COMPLETED', 'FAILED', 'DEAD'].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select className="input" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">All types</option>
          {JOB_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-ink-600">
        <table className="w-full text-left text-sm">
          <thead className="bg-ink-800 text-xs uppercase tracking-wider text-ash-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Attempts</th>
              <th className="px-4 py-3">Next run</th>
              <th className="px-4 py-3">Created</th>
            </tr>
          </thead>
          <tbody>
            {jobs?.data.map((j) => (
              <tr
                key={j.id}
                onClick={() => navigate(`/p/${projectId}/queues/${queueId}/jobs/${j.id}`)}
                className="cursor-pointer border-t border-ink-600 bg-ink-900 hover:bg-ink-800"
              >
                <td className="px-4 py-3 font-medium text-ash-100">{j.name}</td>
                <td className="px-4 py-3 font-mono text-xs text-ash-300">{j.type}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={j.status} />
                </td>
                <td className="px-4 py-3 font-mono text-ash-300">
                  {j.attempt_count}/{j.max_attempts}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-ash-500">
                  {new Date(j.next_run_at).toLocaleString()}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-ash-500">
                  {new Date(j.created_at).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {jobs?.data.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-ash-700">No jobs match these filters.</div>
        )}
      </div>
    </div>
  );
}

function MiniStat({ label, value, accent }: { label: string; value: number; accent: string }) {
  return (
    <div className="panel px-4 py-3">
      <div className="text-xs uppercase tracking-wider text-ash-500">{label}</div>
      <div className={`mt-1 font-mono text-xl font-semibold ${accent}`}>{value}</div>
    </div>
  );
}

function SubmitJobForm({
  projectId,
  queueId,
  onDone,
}: {
  projectId: string;
  queueId: string;
  onDone: () => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<JobType>('IMMEDIATE');
  const [payload, setPayload] = useState('{}');
  const [delaySeconds, setDelaySeconds] = useState(60);
  const [scheduledAt, setScheduledAt] = useState('');
  const [cronExpression, setCronExpression] = useState('*/5 * * * *');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    let parsedPayload: Record<string, unknown>;
    try {
      parsedPayload = JSON.parse(payload || '{}');
    } catch {
      setError('Payload must be valid JSON');
      return;
    }

    setBusy(true);
    try {
      await api.post(`/projects/${projectId}/queues/${queueId}/jobs`, {
        name,
        type,
        payload: parsedPayload,
        ...(type === 'DELAYED' ? { delaySeconds } : {}),
        ...(type === 'SCHEDULED' ? { scheduledAt: new Date(scheduledAt).toISOString() } : {}),
        ...(type === 'RECURRING' ? { cronExpression } : {}),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit job');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="panel mb-6 grid grid-cols-2 gap-3 p-5 md:grid-cols-3">
      <label className="flex flex-col gap-1 text-xs text-ash-500">
        Job name (maps to a worker handler)
        <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="send-email" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ash-500">
        Type
        <select className="input" value={type} onChange={(e) => setType(e.target.value as JobType)}>
          {JOB_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>

      {type === 'DELAYED' && (
        <label className="flex flex-col gap-1 text-xs text-ash-500">
          Delay (seconds)
          <input
            type="number"
            className="input"
            value={delaySeconds}
            onChange={(e) => setDelaySeconds(Number(e.target.value))}
          />
        </label>
      )}
      {type === 'SCHEDULED' && (
        <label className="flex flex-col gap-1 text-xs text-ash-500">
          Run at
          <input
            type="datetime-local"
            className="input"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
          />
        </label>
      )}
      {type === 'RECURRING' && (
        <label className="flex flex-col gap-1 text-xs text-ash-500">
          Cron expression
          <input
            className="input font-mono"
            value={cronExpression}
            onChange={(e) => setCronExpression(e.target.value)}
          />
        </label>
      )}

      <label className="col-span-full flex flex-col gap-1 text-xs text-ash-500">
        Payload (JSON)
        <textarea
          className="input h-24 font-mono"
          value={payload}
          onChange={(e) => setPayload(e.target.value)}
        />
      </label>

      {error && <div className="col-span-full text-sm text-signal-red">{error}</div>}

      <div className="col-span-full flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button className="btn-primary" disabled={busy}>
          {busy ? 'Submitting…' : 'Submit job'}
        </button>
      </div>
    </form>
  );
}
