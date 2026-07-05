import { useParams } from 'react-router-dom';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { StatCard } from '../components/StatCard';
import { Overview as OverviewType } from '../api/types';

interface ThroughputPoint {
  bucket: string;
  completed: string;
  failed: string;
}

export function OverviewPage() {
  const { projectId } = useParams();

  const { data: overview } = usePolling(
    () => api.get<OverviewType>(`/metrics/projects/${projectId}/overview`),
    5000,
    [projectId],
  );
  const { data: throughput } = usePolling(
    () => api.get<{ data: ThroughputPoint[] }>(`/metrics/projects/${projectId}/throughput?minutes=60`),
    10000,
    [projectId],
  );

  const jobs = overview?.jobsByStatus ?? {};
  const chartData = (throughput?.data ?? []).map((d) => ({
    time: new Date(d.bucket).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    completed: Number(d.completed),
    failed: Number(d.failed),
  }));

  return (
    <div className="px-8 py-6">
      <h1 className="mb-6 text-lg font-semibold text-ash-100">System overview</h1>

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <StatCard label="Active queues" value={overview?.queues.active ?? '—'} />
        <StatCard label="Paused queues" value={overview?.queues.paused ?? '—'} accent="text-signal-amber" />
        <StatCard label="Running" value={jobs.RUNNING ?? 0} accent="text-signal-amber" />
        <StatCard label="Queued" value={jobs.QUEUED ?? 0} accent="text-signal-sky" />
        <StatCard label="Completed" value={jobs.COMPLETED ?? 0} accent="text-signal-green" />
        <StatCard label="Dead" value={jobs.DEAD ?? 0} accent="text-signal-red" />
      </div>

      <div className="panel p-5">
        <div className="mb-4 text-sm font-medium text-ash-300">Throughput — last 60 minutes</div>
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="completedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4ADE80" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#4ADE80" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="failedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FF6B6B" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#FF6B6B" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#212836" vertical={false} />
            <XAxis dataKey="time" stroke="#5B6272" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#5B6272" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip
              contentStyle={{ background: '#10151F', border: '1px solid #212836', borderRadius: 6, fontSize: 12 }}
              labelStyle={{ color: '#C3C9D6' }}
            />
            <Area type="monotone" dataKey="completed" stroke="#4ADE80" fill="url(#completedGrad)" strokeWidth={2} />
            <Area type="monotone" dataKey="failed" stroke="#FF6B6B" fill="url(#failedGrad)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
