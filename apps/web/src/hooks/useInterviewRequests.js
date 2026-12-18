import { useCallback, useEffect, useState } from 'react';
import { createInterviewRequests } from '../lib/interviewRequests.js';
import { useEventCallback } from './useEventCallback.js';

export function useInterviewRequests(onBusyChange) {
  const [requests] = useState(() => createInterviewRequests());
  const updateBusy = useEventCallback(onBusyChange);
  useEffect(() => () => requests.cancel(), [requests]);
  const runRequest = useCallback(options => {
    const ticket = requests.run({ ...options, onSettled: () => { updateBusy(false); options.onSettled?.(); } });
    if (ticket) updateBusy(true);
    return ticket?.promise;
  }, [requests, updateBusy]);
  const cancelRequests = useCallback(() => { requests.cancel(); updateBusy(false); }, [requests, updateBusy]);
  const isRequestPending = useCallback(() => requests.pending, [requests]);
  return { runRequest, cancelRequests, isRequestPending };
}
