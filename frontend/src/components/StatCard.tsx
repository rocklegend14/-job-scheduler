export function StatCard({
  label,
  value,
  accent = 'text-ash-100',
  sub,
}: {
  label: string;
  value: string | number;
  accent?: string;
  sub?: string;
}) {
  return (
    <div className="rounded-lg border border-ink-600 bg-ink-800 p-4 shadow-panel">
      <div className="text-xs uppercase tracking-wider text-ash-500">{label}</div>
      <div className={`mt-1.5 font-mono text-2xl font-semibold ${accent}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-ash-700">{sub}</div>}
    </div>
  );
}
