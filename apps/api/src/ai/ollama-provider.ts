import { env } from '../config/env';
import { AiError } from '../lib/errors';
import type { AiProvider, AiRequest } from './types';

export const DEFAULT_OLLAMA_MODEL = 'qwen2.5:3b';

/**
 * A local Ollama server (free, no API key). Uses Ollama's native /api/chat rather than its
 * OpenAI-compatible endpoint because only the native API lets us:
 * - pass the response JSON Schema as `format`, so small models produce the exact shape;
 * - raise the context window (`num_ctx`); the default is too small for a full roadmap;
 * - keep the model loaded between requests (`keep_alive`), avoiding a cold load each time.
 */
export class OllamaProvider implements AiProvider {
  readonly name = 'ollama';
  readonly isMock = false;
  readonly model: string;

  constructor(
    private readonly baseUrl = env.OLLAMA_BASE_URL,
    model = env.AI_MODEL || DEFAULT_OLLAMA_MODEL,
  ) {
    this.model = model;
  }

  async complete(request: AiRequest): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.OLLAMA_TIMEOUT_MS);
    try {
      return await this.send(request, controller.signal);
    } catch (error) {
      if (error instanceof AiError) throw error;
      if ((error as Error).name === 'AbortError') {
        throw new AiError('AI_UNAVAILABLE', 'The local AI model took too long to respond. Try a shorter plan or retry.', 504);
      }
      throw new AiError('AI_UNAVAILABLE', 'The local AI service (Ollama) is not running. Start Ollama and try again.', 503);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Loads the model into memory in the background so the first student request is not a cold start. */
  async warmUp(): Promise<void> {
    try {
      const res = await fetch(this.url('/api/chat'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: this.model, messages: [], keep_alive: env.OLLAMA_KEEP_ALIVE }),
        signal: AbortSignal.timeout(env.OLLAMA_TIMEOUT_MS),
      });
      if (res.ok) console.log(`[ai] Ollama model ${this.model} loaded`);
      else console.warn(`[ai] Ollama could not load ${this.model} (HTTP ${res.status}). Run: ollama pull ${this.model}`);
    } catch {
      console.warn(`[ai] Ollama is not reachable at ${this.baseUrl}. Start Ollama to enable AI features.`);
    }
  }

  private url(path: string) {
    return `${this.baseUrl.replace(/\/$/, '')}${path}`;
  }

  private async send(request: AiRequest, signal: AbortSignal): Promise<string> {
    const schema: Record<string, unknown> | undefined = request.jsonSchema ? { ...request.jsonSchema } : undefined;
    if (schema) delete schema.$schema;
    const response = await fetch(this.url('/api/chat'), {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        keep_alive: env.OLLAMA_KEEP_ALIVE,
        format: schema ?? 'json',
        options: {
          num_ctx: env.OLLAMA_NUM_CTX,
          num_predict: Math.min(request.maxTokens ?? 6_000, env.OLLAMA_NUM_CTX),
          temperature: 0.3,
        },
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.prompt },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      console.error(`[ai] Ollama error ${response.status}: ${body.slice(0, 500)}`);
      if (response.status === 404) {
        throw new AiError('AI_UNAVAILABLE', `The local model "${this.model}" is not installed. An administrator needs to run: ollama pull ${this.model}`, 503);
      }
      throw new AiError('AI_UNAVAILABLE', 'The local AI service (Ollama) returned an error.', 503);
    }

    let json: { message?: { content?: string }; done_reason?: string };
    try {
      json = (await response.json()) as typeof json;
    } catch {
      throw new AiError('AI_INVALID_OUTPUT', 'The local AI service sent back something that was not JSON.');
    }
    if (json.done_reason === 'length') {
      throw new AiError('AI_INVALID_OUTPUT', 'The AI response was cut off before it finished. Try a shorter plan.');
    }
    const text = json.message?.content ?? '';
    if (!text.trim()) throw new AiError('AI_INVALID_OUTPUT', 'The AI model returned an empty response.');
    return text;
  }
}
