/**
 * Handlers are looked up by job name. In a real deployment you'd load
 * these from the project's own codebase (workers import their business
 * logic and register it here at boot); this file ships a few reference
 * handlers so the system is runnable and demonstrable end-to-end
 * without any external setup.
 */
type Handler = (payload: unknown) => Promise<unknown>;

const registry = new Map<string, Handler>();

export function registerHandler(name: string, handler: Handler) {
  registry.set(name, handler);
}

export async function runHandler(name: string, payload: unknown): Promise<unknown> {
  const handler = registry.get(name) ?? registry.get('default');
  if (!handler) {
    throw new Error(`No handler registered for job "${name}" and no "default" handler configured`);
  }
  return handler(payload);
}

// --- Reference handlers -----------------------------------------------

registerHandler('send-email', async (payload) => {
  const { to } = payload as { to?: string };
  await delay(200 + Math.random() * 300);
  return { sent: true, to };
});

registerHandler('generate-report', async (payload) => {
  await delay(500 + Math.random() * 1000);
  return { reportId: `rep_${Date.now()}`, params: payload };
});

registerHandler('flaky-webhook', async () => {
  await delay(100);
  // ~35% failure rate — useful for demonstrating retry/backoff/DLQ
  // behavior in the dashboard without needing a real flaky dependency.
  if (Math.random() < 0.35) throw new Error('Upstream webhook returned 503');
  return { delivered: true };
});

registerHandler('default', async (payload) => {
  await delay(100);
  return { echoed: payload };
});

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
