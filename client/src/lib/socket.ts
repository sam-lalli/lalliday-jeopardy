import { io } from 'socket.io-client';

export const socket = io({ transports: ['websocket', 'polling'] });

export function send<T = { ok: boolean; reason?: string }>(event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve) => {
    socket.timeout(5000).emit(event, payload, (err: unknown, res: T) =>
      resolve(err ? ({ ok: false, reason: 'timeout' } as T) : res),
    );
  });
}
