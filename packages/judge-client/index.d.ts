export const SUPPORTED_LANGUAGES: readonly ['python', 'c', 'cpp', 'java', 'javascript', 'typescript', 'sql'];
export const EXTENDED_LANGUAGES: readonly ['csharp', 'go', 'rust', 'kotlin', 'ruby', 'php', 'swift', 'r', 'bash'];
export const ALL_LANGUAGES: readonly string[];
export const JUDGE_VERDICTS: readonly string[];

export interface JudgeTestCaseResult {
  index: number;
  testCaseId?: string;
  hidden: boolean;
  category?: string;
  passed: boolean;
  verdict: string;
  input?: unknown;
  expected?: unknown;
  actual?: unknown;
}

export interface JudgeSubmissionResult {
  id?: string;
  submissionId?: string;
  status: string;
  verdict?: string;
  passedCount: number;
  totalCount: number;
  executedCount?: number;
  progressPct?: number;
  totalEvaluationCases?: number;
  runtimeVersion?: string;
  publicPassed?: number;
  publicTotal?: number;
  hiddenPassed?: number;
  hiddenTotal?: number;
  runtimeMs?: number;
  memoryKb?: number | null;
  memoryMeasured?: boolean;
  retryOf?: string | null;
  idempotentReplay?: boolean;
  testResults?: JudgeTestCaseResult[];
  hiddenTestsConfidential?: boolean;
}

export function redactHiddenTestCases(result: JudgeSubmissionResult): JudgeSubmissionResult;
export function formatVerdictSummary(result: JudgeSubmissionResult): string;

export class SkillBridgeJudgeClient {
  constructor(options?: { baseUrl?: string; token?: string | null; fetchImpl?: typeof globalThis.fetch });
  getLanguages(): Promise<{ languages: Array<Record<string, unknown>> }>;
  listProblems(queryString?: string): Promise<Record<string, unknown>>;
  toggleBookmark(slug: string): Promise<{ slug: string; bookmarked: boolean }>;
  getDraft(slug: string, language: string): Promise<{ draft: Record<string, unknown> | null }>;
  saveDraft(payload: { slug: string; language: string; code: string }): Promise<{ draft: Record<string, unknown> }>;
  shareSubmission(submissionId: string): Promise<{ id: string; is_shared: boolean }>;
  listPublicSubmissions(options?: { slug?: string; language?: string }): Promise<{ submissions: Array<Record<string, unknown>> }>;
  runSample(payload: { slug: string; language: string; code: string; customInput?: string }): Promise<JudgeSubmissionResult>;
  submitSolution(payload: { slug: string; language: string; code: string; async?: boolean; idempotencyKey?: string }): Promise<JudgeSubmissionResult>;
  cancelSubmission(submissionId: string): Promise<{ submission: Record<string, unknown> }>;
  retrySubmission(submissionId: string, options?: { idempotencyKey?: string }): Promise<JudgeSubmissionResult>;
  getSubmissionStatus(submissionId: string): Promise<JudgeSubmissionResult>;
  getWorkerHealth(): Promise<Record<string, unknown>>;
}
