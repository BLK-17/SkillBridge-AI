import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { createInterviewLive, initialInterviewLiveState } from '../lib/interviewLive.js';

export function useInterviewLive({ sessionId, active }) {
  const selection = useMemo(() => ({ sessionId, active }), [sessionId, active]);
  const [packet, setPacket] = useState(() => ({ selection: null, ...initialInterviewLiveState() }));
  const controllerRef = useRef(null);
  useEffect(() => {
    if (!selection.active || !selection.sessionId) return undefined;
    const controller = createInterviewLive({ sessionId: selection.sessionId, request: api,
      online: globalThis.navigator?.onLine !== false,
      onChange: state => setPacket({ selection, ...state }) });
    controllerRef.current = controller;
    const online = () => controller.setOnline(true), offline = () => controller.setOnline(false);
    globalThis.addEventListener?.('online', online);
    globalThis.addEventListener?.('offline', offline);
    controller.start();
    return () => {
      controller.stop();
      if (controllerRef.current === controller) controllerRef.current = null;
      globalThis.removeEventListener?.('online', online);
      globalThis.removeEventListener?.('offline', offline);
    };
  }, [selection]);
  const refresh = useCallback(() => controllerRef.current?.refresh(), []);
  return { ...(active && packet.selection === selection ? packet : initialInterviewLiveState()), refresh };
}
