import { useCallback, useLayoutEffect, useRef } from 'react';

// Stable event identity with the latest committed state. Use for timers and
// subscriptions; state that should restart an effect still belongs in its deps.
export function useEventCallback(callback) {
  const callbackRef = useRef(callback);
  useLayoutEffect(() => { callbackRef.current = callback; }, [callback]);
  return useCallback((...args) => callbackRef.current(...args), []);
}
