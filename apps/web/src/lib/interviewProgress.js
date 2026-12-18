export function initialInterviewProgress() {
  return { sessionId: null, currentQuestion: null, questionIndex: 0, startedAt: null,
    turnEvaluation: null, pendingTurn: null, evaluations: [], generationSource: '',
    feedbackPending: false, results: null, conversation: [], answerAttempt: null };
}

export function interviewProgressReducer(state, action) {
  switch (action.type) {
    case 'reset': return initialInterviewProgress();
    case 'started': return { ...initialInterviewProgress(), sessionId: action.payload.sessionId,
      currentQuestion: action.payload.question, questionIndex: action.payload.questionIndex || 0,
      startedAt: action.payload.startedAt, generationSource: action.payload.generationSource || '',
      conversation: [{ speaker: 'interviewer', text: action.payload.question.question }] };
    case 'restored': {
      const data = action.payload;
      const attempt = action.attempt?.input.sessionId === data.sessionId ? action.attempt : null;
      const responses = Array.isArray(data.responses) ? data.responses : [];
      const attemptedIndex = attempt ? responses.findIndex(row => row.question_id === attempt.input.questionId) : -1;
      const visibleResponses = attemptedIndex >= 0 ? responses.slice(0, attemptedIndex + 1) : responses;
      const conversation = visibleResponses.flatMap(row => [{ speaker: 'interviewer', text: row.question }, { speaker: 'student', text: row.response_text }]);
      if (!attempt && data.question && !responses.some(row => row.question_id === data.question.id)) conversation.push({ speaker: 'interviewer', text: data.question.question });
      return { ...initialInterviewProgress(), sessionId: data.sessionId,
        currentQuestion: attempt?.question || data.question, questionIndex: attempt?.questionIndex ?? data.questionIndex ?? 0,
        startedAt: data.startedAt, generationSource: data.generationSource || 'legacy', evaluations: responses,
        feedbackPending: !attempt && Number(data.questionsAttempted || 0) >= 5,
        conversation, answerAttempt: attempt, results: action.report || null };
    }
    case 'answerPending':
      if (action.attempt.input.sessionId !== state.sessionId || action.attempt.input.questionId !== state.currentQuestion?.id) return state;
      return { ...state, answerAttempt: state.answerAttempt || action.attempt };
    case 'answerSaved': {
      const { attempt, payload } = action;
      if (attempt.input.sessionId !== state.sessionId || attempt.input.questionId !== state.currentQuestion?.id) return state;
      const recorded = { question_id: attempt.input.questionId, question: attempt.question.question,
        response_text: attempt.input.answerText, evaluation: payload.evaluation };
      const alreadyShown = state.evaluations.some(row => row.question_id === recorded.question_id);
      return { ...state, turnEvaluation: payload.evaluation, pendingTurn: payload, answerAttempt: null,
        evaluations: [...state.evaluations.filter(row => row.question_id !== recorded.question_id), recorded],
        conversation: alreadyShown ? state.conversation : [...state.conversation, { speaker: 'student', text: recorded.response_text }] };
    }
    case 'advance': {
      if (!state.pendingTurn) return state;
      const next = state.pendingTurn;
      return { ...state, turnEvaluation: null, pendingTurn: null,
        ...(next.isComplete ? { feedbackPending: true } : {
          currentQuestion: next.question, questionIndex: next.questionIndex, generationSource: next.generationSource || 'legacy',
          conversation: [...state.conversation, { speaker: 'interviewer', text: next.question.question }]
        }) };
    }
    case 'finished': return action.sessionId === state.sessionId ? { ...state, results: action.report, answerAttempt: null, turnEvaluation: null, pendingTurn: null } : state;
    default: return state;
  }
}
