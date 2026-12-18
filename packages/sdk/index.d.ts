export interface SkillBridgeClientOptions {
  baseUrl?: string;
  token?: string | null;
  getToken?: () => string | null | undefined;
  timeoutMs?: number;
  fetchImpl?: typeof globalThis.fetch;
}

export class SkillBridgeApiError extends Error {
  status: number;
  code: string;
  details: unknown;
  constructor(message: string, opts?: { status?: number; code?: string; details?: unknown });
}

export class SkillBridgeClient {
  constructor(options?: SkillBridgeClientOptions);
  setToken(nextToken: string | null): void;
  request<T = Record<string, unknown>>(endpoint: string, options?: { method?: string; body?: unknown; headers?: Record<string, string> }): Promise<T>;
  health(): Promise<Record<string, unknown>>;
  login(email: string, password: string): Promise<{ token: string; user: Record<string, unknown> }>;
  verifyCertificate(code: string): Promise<Record<string, unknown>>;
  getAiHealth(): Promise<Record<string, unknown>>;
  routeAiPreview(payload: { taskType?: string; preferredProvider?: string }): Promise<Record<string, unknown>>;
  explainCode(payload: { code: string; language: string; problemTitle?: string; uiLanguage?: string }): Promise<Record<string, unknown>>;
  listCodingLanguages(): Promise<{ languages: Array<Record<string, unknown>> }>;
  listCodingProblems(): Promise<{ problems: Array<Record<string, unknown>> }>;
  getCodingProblem(slug: string): Promise<{ problem: Record<string, unknown> }>;
  runCode(payload: { slug: string; language: string; code: string; customInput?: string }): Promise<Record<string, unknown>>;
  submitCode(payload: { slug: string; language: string; code: string }): Promise<Record<string, unknown>>;
}
