/**
 * A small animated ECG-style line. Used next to anything reporting live
 * status (worker rows, header connection dot) — the one deliberately
 * animated element in an otherwise still interface, chosen because the
 * domain itself is built on "heartbeats" (worker_heartbeats table).
 */
export function HeartbeatPulse({ alive = true }: { alive?: boolean }) {
  return (
    <svg width="40" height="16" viewBox="0 0 120 16" className="overflow-visible">
      <path
        d="M0 8 H30 L36 2 L42 14 L48 8 H120"
        fill="none"
        stroke={alive ? '#5EEAD4' : '#5B6272'}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={alive ? 'heartbeat-line' : ''}
        pathLength={240}
      />
    </svg>
  );
}
