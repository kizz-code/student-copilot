export type AiTask = 'roadmap' | 'project-ideas' | 'quiz' | 'grade-short-answers';

export interface AiRequest {
  task: AiTask;
  system: string;
  prompt: string;
  /** Upper bound on generated tokens for this call. */
  maxTokens?: number;
  /** JSON Schema of the expected response; providers that support constrained output use it. */
  jsonSchema?: Record<string, unknown>;
  /** Only read by the mock provider, which builds deterministic output from it. */
  mockContext?: unknown;
}

export interface AiProvider {
  /** e.g. "ollama", "gemini", "anthropic", "openai", "mock" */
  readonly name: string;
  readonly model: string;
  readonly isMock: boolean;
  complete(request: AiRequest): Promise<string>;
  /** Optional: load the model ahead of the first request (local providers). */
  warmUp?(): Promise<void>;
}
