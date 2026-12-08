import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { OllamaProvider } from '../../src/ai/ollama-provider';
import { OpenAiCompatibleProvider } from '../../src/ai/openai-provider';
import { generateStructured } from '../../src/ai/structured';
import { AiError } from '../../src/lib/errors';

afterEach(() => vi.unstubAllGlobals());

function stubFetch(response: unknown, status = 200) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: { body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return new Response(typeof response === 'string' ? response : JSON.stringify(response), { status });
    }),
  );
  return calls;
}

describe('Ollama provider (free, local)', () => {
  it('calls the native chat API with the JSON schema, context size and keep-alive', async () => {
    const calls = stubFetch({ message: { content: '{"ok":true}' }, done_reason: 'stop' });
    const ollama = new OllamaProvider('http://127.0.0.1:11434', 'qwen2.5:3b');
    const result = await generateStructured(ollama, { task: 'roadmap', system: 'sys', prompt: 'p' }, z.object({ ok: z.boolean() }));

    expect(result.value).toEqual({ ok: true });
    expect(calls[0].url).toBe('http://127.0.0.1:11434/api/chat');
    expect(calls[0].body).toMatchObject({ model: 'qwen2.5:3b', stream: false, keep_alive: expect.any(String) });
    expect(calls[0].body.format).toMatchObject({ type: 'object', properties: { ok: { type: 'boolean' } } });
    expect(calls[0].body.format).not.toHaveProperty('$schema');
    expect((calls[0].body.options as { num_ctx: number }).num_ctx).toBeGreaterThanOrEqual(8192);
    expect(calls[0].body).not.toHaveProperty('authorization');
  });

  it('says how to install a missing model', async () => {
    stubFetch({ error: 'model not found' }, 404);
    const ollama = new OllamaProvider('http://127.0.0.1:11434', 'qwen2.5:3b');
    await expect(ollama.complete({ task: 'roadmap', system: 's', prompt: 'p' })).rejects.toThrow(/ollama pull qwen2\.5:3b/);
  });

  it('says Ollama is not running when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    const ollama = new OllamaProvider('http://127.0.0.1:11434', 'qwen2.5:3b');
    const err = await ollama.complete({ task: 'roadmap', system: 's', prompt: 'p' }).catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).message).toMatch(/Ollama\) is not running/);
  });

  it('reports a cut-off response instead of passing on broken JSON', async () => {
    stubFetch({ message: { content: '{"ok":' }, done_reason: 'length' });
    const ollama = new OllamaProvider('http://127.0.0.1:11434', 'qwen2.5:3b');
    await expect(ollama.complete({ task: 'roadmap', system: 's', prompt: 'p' })).rejects.toThrow(/cut off/);
  });
});

describe('Gemini (free tier) through the OpenAI-compatible endpoint', () => {
  it('uses the Gemini base URL, key and name', async () => {
    const calls = stubFetch({ choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }] });
    const gemini = new OpenAiCompatibleProvider('test-key', 'https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-2.5-flash', 'gemini');
    expect(gemini.name).toBe('gemini');
    await gemini.complete({ task: 'roadmap', system: 's', prompt: 'p' });
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    expect(calls[0].body.model).toBe('gemini-2.5-flash');
  });
});
