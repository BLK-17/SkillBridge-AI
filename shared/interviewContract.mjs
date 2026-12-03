// Shared by the API and browser. Keep this module free of platform dependencies.
/** @typedef {'ai'|'fallback'|'recorded'} InterviewGenerationSource */
/** @typedef {{targetRole:string, interviewType:string, difficulty:string, duration:string, experienceLevel:string, experienceContext:string}} InterviewSetup */
/** @typedef {{sessionId:string, answerText:string, questionId?:string|null}} InterviewAnswer */
/** @typedef {{status:400, code:string, message:string}} InterviewValidationError */
/** @template T @typedef {{success:true,data:T}|{success:false,error:InterviewValidationError}} InterviewParseResult */
/** @typedef {{id:string,question:string,category?:string,phase?:string,difficulty?:string,index?:number}} InterviewQuestion */
/** @typedef {{sessionId:string,question:InterviewQuestion,questionIndex:number,totalQuestions:number,progress:number,status:'in_progress',generationSource:InterviewGenerationSource,startedAt?:string}} InterviewStartResponse */
/** @typedef {{sessionId:string,question:InterviewQuestion|null,questionIndex:number,totalQuestions:number,progress:number,status:'in_progress'|'ready_for_evaluation',generationSource:InterviewGenerationSource,isComplete:boolean,answerSaved:true,alreadySaved?:boolean,evaluation:Record<string,unknown>}} InterviewAnswerResponse */
/** @typedef {{overallScore:number,aiGenerated:boolean,generationSource:InterviewGenerationSource,feedbackSummary:string,strengths:string[],weakAreas:string[],technicalSkillsToImprove:string[],communicationObservations:string,problemSolvingObservations:string,roleReadiness:string,recommendedPractice:string[],responses?:unknown[],[key:string]:unknown}} InterviewReport */

export const INTERVIEW_TYPES = Object.freeze(['Technical', 'HR', 'Behavioral', 'Project-based', 'System Design', 'Mixed']);
export const INTERVIEW_DIFFICULTIES = Object.freeze(['Easy', 'Medium', 'Hard']);
export const INTERVIEW_DURATIONS = Object.freeze(['15 min', '30 min', '45 min']);
export const INTERVIEW_EXPERIENCE_LEVELS = Object.freeze(['Student', 'Entry-level', 'Experienced']);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** @param {unknown} value @returns {value is Record<string,unknown>} */
export function isInterviewObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
        && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
/** @param {unknown} value @returns {value is string} */
export function isInterviewId(value) { return typeof value === 'string' && uuidPattern.test(value); }
/** @param {string} code @param {string} message @returns {{success:false,error:InterviewValidationError}} */
function invalid(code, message) { return { success: false, error: { status: 400, code, message } }; }
/** @param {unknown} body @returns {InterviewParseResult<InterviewSetup>} */
export function parseInterviewSetup(body) {
    const fields = ['targetRole', 'interviewType', 'difficulty', 'duration', 'experienceLevel', 'experienceContext'];
    if (!isInterviewObject(body) || fields.some(field => body[field] !== undefined && typeof body[field] !== 'string')) {
        return invalid('INVALID_INTERVIEW_INPUT', 'Interview settings must be a JSON object with text values.');
    }
    // The field checks above make these casts safe, without coercing objects or numbers.
    const targetRole = /** @type {string|undefined} */ (body.targetRole ?? undefined)?.trim() ?? '';
    const interviewType = /** @type {string|undefined} */ (body.interviewType ?? undefined)?.trim() ?? '';
    const difficulty = /** @type {string} */ (body.difficulty ?? 'Medium').trim();
    const duration = /** @type {string} */ (body.duration ?? '30 min').trim();
    const experienceLevel = /** @type {string} */ (body.experienceLevel ?? 'Student').trim();
    const experienceContext = /** @type {string} */ (body.experienceContext ?? '').trim();
    if (!INTERVIEW_EXPERIENCE_LEVELS.includes(experienceLevel) || experienceContext.length > 2000 || targetRole.length > 200) return invalid('INVALID_INTERVIEW_CONTEXT', 'Use a supported experience level, role up to 200 characters and context up to 2000 characters.');
    if (!targetRole) return invalid('TARGET_ROLE_REQUIRED', 'Target role is required');
    if (!INTERVIEW_TYPES.includes(interviewType)) return invalid('INVALID_INTERVIEW_TYPE', 'Unsupported interview type');
    if (!INTERVIEW_DIFFICULTIES.includes(difficulty)) return invalid('INVALID_INTERVIEW_DIFFICULTY', 'Unsupported interview difficulty');
    if (!INTERVIEW_DURATIONS.includes(duration)) return invalid('INVALID_INTERVIEW_DURATION', 'Unsupported interview duration');
    return { success: true, data: { targetRole, interviewType, difficulty, duration, experienceLevel, experienceContext } };
}
/** @param {unknown} body @returns {InterviewParseResult<InterviewAnswer>} */
export function parseInterviewAnswer(body) {
    if (!isInterviewObject(body) || ['sessionId', 'answerText'].some(field => body[field] !== undefined && typeof body[field] !== 'string')) return invalid('INVALID_ANSWER', 'Session and answer must be text values in a JSON object.');
    const sessionId = /** @type {string} */ (body.sessionId ?? '').trim();
    const answerText = /** @type {string} */ (body.answerText ?? '').trim();
    if (!sessionId || !answerText) return invalid('ANSWER_REQUIRED', 'Session and answer are required');
    if (answerText.length > 12000 || !isInterviewId(sessionId)) return invalid('INVALID_ANSWER', 'Invalid session or answer exceeds 12000 characters');
    const questionId = body.questionId;
    if (questionId != null && !isInterviewId(questionId)) return invalid('INVALID_QUESTION', 'Invalid question identifier');
    return { success: true, data: { sessionId, answerText, ...(questionId === undefined ? {} : { questionId: /** @type {string|null} */ (questionId) }) } };
}
/** @param {unknown} body @returns {InterviewParseResult<{sessionId:string}>} */
export function parseInterviewSessionId(body) {
    if (!isInterviewObject(body) || typeof body.sessionId !== 'string') return invalid('INVALID_SESSION', 'Invalid interview session.');
    const sessionId = body.sessionId.trim();
    return isInterviewId(sessionId) ? { success: true, data: { sessionId } } : invalid('INVALID_SESSION', 'Invalid interview session.');
}
/** @param {unknown} value @returns {value is InterviewQuestion} */
export function isInterviewQuestion(value) {
    return isInterviewObject(value) && isInterviewId(value.id) && typeof value.question === 'string' && Boolean(value.question.trim())
        && ['category', 'phase', 'difficulty'].every(field => value[field] === undefined || typeof value[field] === 'string')
        && (value.index === undefined || Number.isInteger(value.index) && Number(value.index) >= 0);
}
/** @param {unknown} value @returns {value is InterviewGenerationSource} */
function isGenerationSource(value) { return value === 'ai' || value === 'fallback' || value === 'recorded'; }
/** @param {unknown} value @returns {value is string[]} */
function isTextList(value) { return Array.isArray(value) && value.every(item => typeof item === 'string'); }
/** @param {unknown} value @returns {value is number} */
function isPercentage(value) { return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100; }
/** @param {Record<string,unknown>} value */
function hasProgress(value) { return isInterviewId(value.sessionId) && Number.isInteger(value.questionIndex) && Number(value.questionIndex) >= 0 && Number.isInteger(value.totalQuestions) && Number(value.totalQuestions) > 0 && Number(value.questionIndex) <= Number(value.totalQuestions) && isPercentage(value.progress) && isGenerationSource(value.generationSource); }
/** @param {unknown} value @returns {value is InterviewStartResponse} */
export function isInterviewStartResponse(value) {
    return isInterviewObject(value) && hasProgress(value) && isInterviewQuestion(value.question) && value.status === 'in_progress'
        && value.questionIndex === 0 && (value.startedAt === undefined || typeof value.startedAt === 'string');
}
/** @param {unknown} value @returns {value is InterviewAnswerResponse} */
export function isInterviewAnswerResponse(value) {
    return isInterviewObject(value) && hasProgress(value) && typeof value.isComplete === 'boolean'
        && (value.isComplete ? value.question === null && value.status === 'ready_for_evaluation' && value.questionIndex === value.totalQuestions : isInterviewQuestion(value.question) && value.status === 'in_progress' && Number(value.questionIndex) < Number(value.totalQuestions))
        && value.answerSaved === true && isInterviewObject(value.evaluation)
        && (value.alreadySaved === undefined || typeof value.alreadySaved === 'boolean');
}
/** @param {unknown} value @returns {value is InterviewReport} */
export function isInterviewReport(value) {
    return isInterviewObject(value) && isPercentage(value.overallScore) && typeof value.aiGenerated === 'boolean' && isGenerationSource(value.generationSource)
        && value.aiGenerated === (value.generationSource === 'ai') && typeof value.feedbackSummary === 'string' && Boolean(value.feedbackSummary.trim())
        && ['strengths', 'weakAreas', 'technicalSkillsToImprove', 'recommendedPractice'].every(field => isTextList(value[field]))
        && ['communicationObservations', 'problemSolvingObservations', 'roleReadiness'].every(field => typeof value[field] === 'string')
        && (value.responses === undefined || Array.isArray(value.responses));
}
/** @param {unknown} value @returns {InterviewStartResponse} */
export function assertInterviewStartResponse(value) { if (!isInterviewStartResponse(value)) throw new TypeError('The server returned an invalid interview start response.'); return value; }
/** @param {unknown} value @returns {InterviewAnswerResponse} */
export function assertInterviewAnswerResponse(value) { if (!isInterviewAnswerResponse(value)) throw new TypeError('The server returned an invalid interview answer response.'); return value; }
/** @param {unknown} value @returns {InterviewReport} */
export function assertInterviewReportResponse(value) { if (!isInterviewReport(value)) throw new TypeError('The server returned an invalid interview report.'); return value; }
