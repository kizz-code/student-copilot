import Anthropic from '@anthropic-ai/sdk';
import { env } from '../config/env';
import { AiError } from '../lib/errors';
import type { AiProvider, AiRequest } from './types';

export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5';

/**
 * Claude via the official Anthropic SDK.
 * - Adaptive thinking is always on for Claude Opus 5.5; depth is controlled with output_config.effort.
 * - Server-side refusal fallbacks are enabled by default (ANTHROPIC_FALLBACKS=default) and can be turned off.
 * - Streaming + finalMessage() avoids HTTP timeouts on long JSON outputs.
 */
export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic';
  readonly isMock = false;
  readonly model: string;
  private client: Anthropic;

  constructor(apiKey: string, model = env.AI_MODEL || DEFAULT_ANTHROPIC_MODEL) {
    this.model = model;
    this.client = new Anthropic({ apiKey, timeout: env.AI_TIMEOUT_MS, maxRetries: 2 });
  }

  async complete(request: AiRequest): Promise<string> {
    const params = {
      model: this.model,
      max_tokens: request.maxTokens ?? 32_000,
      system: request.system,
      output_config: { effort: env.ANTHROPIC_EFFORT },
      messages: [{ role: 'user' as const, content: request.prompt }],
      ...(env.ANTHROPIC_FALLBACKS === 'default'
        ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
        : {}),
    };

    let message;
    try {
      // The fallbacks parameter is newer than some SDK type definitions, hence the cast.
      const stream = this.client.beta.messages.stream(params as unknown as Parameters<typeof this.client.beta.messages.stream>[0]);
      message = await stream.finalMessage();
    } catch (error) {
      throw mapAnthropicError(error);
    }

    if (message.stop_reason === 'refusal') {
      throw new AiError('AI_REFUSED', 'The AI model declined this request. Rephrase your input and send it again.');
    }
    if (message.stop_reason === 'max_tokens') {
      throw new AiError('AI_INVALID_OUTPUT', 'The AI response was cut off before it finished. Try a smaller request.');
    }
    const text = message.content
      .filter((block): block is Extract<typeof block, { type: 'text' }> => block.type === 'text')
      .map((block) => block.text)
      .join('');
    if (!text.trim()) throw new AiError('AI_INVALID_OUTPUT', 'The AI model returned an empty response.');
    return text;
  }
}

function mapAnthropicError(error: unknown): AiError {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    console.error('[ai] Anthropic authentication failed; check ANTHROPIC_API_KEY');
    return new AiError('AI_UNAVAILABLE', 'The AI service rejected the server credentials. An administrator needs to check the API key.', 503);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AiError('AI_RATE_LIMITED', 'The AI service is busy right now (rate limited). Wait a minute before retrying.', 503);
  }
  if (error instanceof Anthropic.BadRequestError) {
    console.error('[ai] Anthropic bad request:', error.message);
    return new AiError('AI_UNAVAILABLE', 'The AI service could not process this request. Adjusting your input may help.');
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new AiError('AI_UNAVAILABLE', 'The AI service took too long to respond.', 504);
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new AiError('AI_UNAVAILABLE', 'Could not reach the AI service. Check the network connection.', 503);
  }
  if (error instanceof Anthropic.APIError) {
    console.error(`[ai] Anthropic API error ${error.status}:`, error.message);
    return new AiError('AI_UNAVAILABLE', 'The AI service is temporarily unavailable.', 503);
  }
  console.error('[ai] unexpected Anthropic error:', error);
  return new AiError('AI_UNAVAILABLE', 'The AI service failed unexpectedly.');
}
