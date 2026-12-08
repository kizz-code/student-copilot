import { env } from '../config/env';
import { AiError } from '../lib/errors';
import type { AiProvider, AiRequest } from './types';

export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
/** Free tier on Google AI Studio (rate-limited; free-tier prompts may be used by Google). */
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

/**
 * Any OpenAI-compatible Chat Completions endpoint: OpenAI, Groq, OpenRouter, Together,
 * a local Ollama server, or Google Gemini's OpenAI-compatibility endpoint.
 * Configure OPENAI_BASE_URL, OPENAI_API_KEY and AI_MODEL.
 */
export class OpenAiCompatibleProvider implements AiProvider {
  readonly isMock = false;
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = env.OPENAI_BASE_URL,
    model = env.AI_MODEL || DEFAULT_OPENAI_MODEL,
    readonly name = 'openai',
  ) {
    this.model = model;
  }

  async complete(request: AiRequest): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);
    try {
      // The timer stays armed until the body has been read and parsed.
      return await this.send(request, controller.signal);
    } catch (error) {
      if (error instanceof AiError) throw error;
      if ((error as Error).name === 'AbortError') {
        throw new AiError('AI_UNAVAILABLE', 'The AI service took too long to respond.', 504);
      }
      throw new AiError('AI_UNAVAILABLE', 'Could not reach the AI service. Check the network connection.', 503);
    } finally {
      clearTimeout(timer);
    }
  }

  private async send(request: AiRequest, signal: AbortSignal): Promise<string> {
    const response = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        max_tokens: Math.min(request.maxTokens ?? 16_000, 16_000),
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.prompt },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      console.error(`[ai] OpenAI-compatible error ${response.status}: ${body.slice(0, 500)}`);
      if (response.status === 401 || response.status === 403) {
        throw new AiError('AI_UNAVAILABLE', 'The AI service rejected the server credentials. An administrator needs to check the API key.', 503);
      }
      if (response.status === 429) {
        throw new AiError('AI_RATE_LIMITED', 'The AI service is busy right now (rate limited). Wait a minute before retrying.', 503);
      }
      throw new AiError('AI_UNAVAILABLE', 'The AI service is temporarily unavailable.', 503);
    }

    const body = await response.text();
    let json: { choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[] };
    try {
      json = JSON.parse(body);
    } catch {
      console.error(`[ai] OpenAI-compatible endpoint returned non-JSON: ${body.slice(0, 200)}`);
      throw new AiError('AI_INVALID_OUTPUT', 'The AI service sent back something that was not JSON.');
    }
    const choice = json.choices?.[0];
    if (choice?.message?.refusal) {
      throw new AiError('AI_REFUSED', 'The AI model declined this request. Rephrase your input and send it again.');
    }
    if (choice?.finish_reason === 'length') {
      throw new AiError('AI_INVALID_OUTPUT', 'The AI response was cut off before it finished. Try a smaller request.');
    }
    const text = choice?.message?.content ?? '';
    if (!text.trim()) throw new AiError('AI_INVALID_OUTPUT', 'The AI model returned an empty response.');
    return text;
  }
}
