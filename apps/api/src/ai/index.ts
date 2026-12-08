import { env, isProduction } from '../config/env';
import { AiError } from '../lib/errors';
import { AnthropicProvider, DEFAULT_ANTHROPIC_MODEL } from './anthropic-provider';
import { MockProvider } from './mock-provider';
import { DEFAULT_OLLAMA_MODEL, OllamaProvider } from './ollama-provider';
import { DEFAULT_GEMINI_MODEL, DEFAULT_OPENAI_MODEL, OpenAiCompatibleProvider } from './openai-provider';
import type { AiProvider } from './types';

let override: AiProvider | null = null;
let cached: AiProvider | null | undefined;

function build(): AiProvider | null {
  switch (env.AI_PROVIDER) {
    case 'ollama':
      return new OllamaProvider();
    case 'gemini':
      return env.GEMINI_API_KEY
        ? new OpenAiCompatibleProvider(env.GEMINI_API_KEY, env.GEMINI_BASE_URL, env.AI_MODEL || DEFAULT_GEMINI_MODEL, 'gemini')
        : null;
    case 'anthropic':
      return env.ANTHROPIC_API_KEY ? new AnthropicProvider(env.ANTHROPIC_API_KEY) : null;
    case 'openai':
      return env.OPENAI_API_KEY ? new OpenAiCompatibleProvider(env.OPENAI_API_KEY) : null;
    case 'mock':
      if (isProduction && !env.AI_ALLOW_MOCK_IN_PRODUCTION) {
        console.error('[ai] AI_PROVIDER=mock is refused in production. Configure a real provider.');
        return null;
      }
      return new MockProvider();
    default:
      return null;
  }
}

/** Returns the configured provider or throws AI_NOT_CONFIGURED. */
export function getAi(): AiProvider {
  if (override) return override;
  if (cached === undefined) cached = build();
  if (!cached) {
    throw new AiError(
      'AI_NOT_CONFIGURED',
      'AI generation is not configured on this server. An administrator must set AI_PROVIDER and the matching API key.',
      503,
    );
  }
  return cached;
}

export function aiStatus() {
  const provider = override ?? (cached === undefined ? (cached = build()) : cached);
  const defaults: Record<string, string> = {
    ollama: DEFAULT_OLLAMA_MODEL,
    gemini: DEFAULT_GEMINI_MODEL,
    anthropic: DEFAULT_ANTHROPIC_MODEL,
    openai: DEFAULT_OPENAI_MODEL,
  };
  const configuredModel = env.AI_MODEL || defaults[env.AI_PROVIDER ?? ''] || 'none';
  if (!provider) {
    return { provider: env.AI_PROVIDER ?? 'none', model: configuredModel, mode: 'unconfigured' as const, configured: false };
  }
  return { provider: provider.name, model: provider.model, mode: provider.isMock ? ('mock' as const) : ('live' as const), configured: true };
}

/** Loads a local model ahead of the first request; a no-op for hosted providers. */
export async function warmUpAi(): Promise<void> {
  try {
    await getAi().warmUp?.();
  } catch {
    // Not configured: nothing to warm up.
  }
}

/** Test hook: replace the provider (e.g. with a scripted fake). Pass null to restore. */
export function setAiProviderForTests(provider: AiProvider | null) {
  override = provider;
}
