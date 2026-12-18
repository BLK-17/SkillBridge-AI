export const SUPPORTED_LANGUAGES: readonly ['python', 'c', 'cpp', 'java', 'javascript', 'typescript', 'sql'];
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
  memoryKb?: number;
  testResults?: JudgeTestCaseResult[];
  hiddenTestsConfidential?: boolean;
}

export function redactHiddenTestCases(result: JudgeSubmissionResult): JudgeSubmissionResult;
export function formatVerdictSummary(result: JudgeSubmissionResult): string;

export class SkillBridgeJudgeClient {
  constructor(options?: { baseUrl?: string; token?: string | null; fetchImpl?: typeof globalThis.fetch });
  getLanguages(): Promise<{ languages: Array<Record<string, unknown>> }>;
  runSample(payload: { slug: string; language: string; code: string; customInput?: string }): Promise<JudgeSubmissionResult>;
  submitSolution(payload: { slug: string; language: string; code: string; async?: boolean }): Promise<JudgeSubmissionResult>;
  getSubmissionStatus(submissionId: string): Promise<JudgeSubmissionResult>;
  getWorkerHealth(): Promise<Record<string, unknown>>;
}
