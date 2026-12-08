import request from 'supertest';
import { createApp } from '../src/create-app';
import type { AiProvider, AiRequest } from '../src/ai/types';
import { MockProvider } from '../src/ai/mock-provider';

export const app = createApp();

let counter = 0;
export function uniqueEmail(prefix = 'student') {
  counter++;
  return `${prefix}.${Date.now().toString(36)}.${counter}@example.com`;
}

export async function registeredAgent(name = 'Test Student') {
  const agent = request.agent(app);
  const email = uniqueEmail();
  const res = await agent.post('/api/auth/register').send({ name, email, password: 'Password123' });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, email, user: res.body.data.user as { id: string; email: string } };
}

/**
 * A scripted AI provider for tests: records every call and returns queued responses
 * (string, or a function of the request). Falls back to the mock provider when the queue is empty.
 */
export class ScriptedProvider implements AiProvider {
  readonly name = 'scripted-test';
  readonly model = 'scripted';
  readonly isMock = true;
  calls: AiRequest[] = [];
  private queue: (string | Error | ((req: AiRequest) => string | Promise<string>))[] = [];
  private fallback = new MockProvider();

  enqueue(...responses: (string | Error | ((req: AiRequest) => string | Promise<string>))[]) {
    this.queue.push(...responses);
    return this;
  }

  async complete(req: AiRequest): Promise<string> {
    this.calls.push(req);
    const next = this.queue.shift();
    if (next === undefined) return this.fallback.complete(req);
    if (next instanceof Error) throw next;
    return typeof next === 'function' ? next(req) : next;
  }
}

export const NOTES_TEXT = `Photosynthesis is the process by which green plants convert light energy into chemical energy stored in glucose.

The process takes place mainly in the chloroplasts of leaf cells. Chlorophyll is the green pigment that absorbs light, mostly in the blue and red wavelengths.

Photosynthesis has two stages. The light-dependent reactions occur in the thylakoid membranes and produce ATP and NADPH while releasing oxygen as a by-product.

The Calvin cycle takes place in the stroma. During the Calvin cycle, carbon dioxide is fixed into organic molecules using the ATP and NADPH from the light-dependent reactions.

The enzyme RuBisCO catalyses the first major step of carbon fixation in the Calvin cycle. Factors that affect the rate of photosynthesis include light intensity, carbon dioxide concentration and temperature.

Stomata are small pores on the leaf surface that allow carbon dioxide to enter the leaf and oxygen to leave. Guard cells control the opening and closing of stomata.

Cellular respiration is the reverse process, in which glucose is broken down to release energy in the mitochondria. Photosynthesis and respiration together cycle carbon through ecosystems.`;
