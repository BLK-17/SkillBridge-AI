import { useReducer } from 'react';
import { initialInterviewProgress, interviewProgressReducer } from '../lib/interviewProgress.js';

export function useInterviewProgress() {
  return useReducer(interviewProgressReducer, undefined, initialInterviewProgress);
}
