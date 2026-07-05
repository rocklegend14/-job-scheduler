import { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { logger } from '../utils/logger';

let wss: WebSocketServer | null = null;

export function initWebSocket(server: HttpServer) {
  wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (socket) => {
    socket.send(JSON.stringify({ type: 'connected' }));
    socket.on('error', (err) => logger.warn('WS socket error', { err: err.message }));
  });
  logger.info('WebSocket server attached at /ws');
}

/**
 * Broadcasts an event to every connected dashboard client. Deliberately
 * fire-and-forget and non-blocking — a slow/dead client should never be
 * able to back-pressure the worker or API into waiting on it. Clients
 * that don't support WS at all just keep polling the REST endpoints,
 * which return identical data, so this is a pure enhancement.
 */
export function broadcast(type: string, payload: unknown) {
  if (!wss) return;
  const message = JSON.stringify({ type, payload, ts: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(message);
  }
}
