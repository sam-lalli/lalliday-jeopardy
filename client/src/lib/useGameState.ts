import { useEffect, useState } from 'react';
import type { AdminState, PublicState } from '../../../shared/types';
import { socket } from './socket';

export function useConnected(): boolean {
  const [connected, setConnected] = useState(socket.connected);
  useEffect(() => {
    const up = () => setConnected(true);
    const down = () => setConnected(false);
    socket.on('connect', up);
    socket.on('disconnect', down);
    setConnected(socket.connected);
    return () => {
      socket.off('connect', up);
      socket.off('disconnect', down);
    };
  }, []);
  return connected;
}

export function useGameState(): PublicState | null {
  const [state, setState] = useState<PublicState | null>(null);
  useEffect(() => {
    socket.on('state', setState);
    return () => void socket.off('state', setState);
  }, []);
  return state;
}

export function useAdminState(): AdminState | null {
  const [state, setState] = useState<AdminState | null>(null);
  useEffect(() => {
    socket.on('admin:state', setState);
    return () => void socket.off('admin:state', setState);
  }, []);
  return state;
}
