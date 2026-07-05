const STYLES: Record<string, string> = {
  SCHEDULED: 'bg-ink-600 text-ash-300',
  QUEUED: 'bg-ink-600 text-signal-sky',
  CLAIMED: 'bg-signal-sky/10 text-signal-sky',
  RUNNING: 'bg-signal-amber/10 text-signal-amber',
  COMPLETED: 'bg-signal-green/10 text-signal-green',
  SUCCEEDED: 'bg-signal-green/10 text-signal-green',
  FAILED: 'bg-signal-red/10 text-signal-red',
  DEAD: 'bg-signal-red/15 text-signal-red',
  ONLINE: 'bg-signal-green/10 text-signal-green',
  IDLE: 'bg-ink-600 text-ash-300',
  DRAINING: 'bg-signal-amber/10 text-signal-amber',
  OFFLINE: 'bg-ink-600 text-ash-700',
};

export function StatusBadge({ status }: { status: string }) {
  const cls = STYLES[status] ?? 'bg-ink-600 text-ash-300';
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-mono font-medium tracking-wide ${cls}`}>
      {status}
    </span>
  );
}
