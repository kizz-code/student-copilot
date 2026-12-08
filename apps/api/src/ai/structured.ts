import { z, type ZodType } from 'zod';
import { env } from '../config/env';
import { AiError } from '../lib/errors';
import type { AiProvider, AiRequest } from './types';

// Tolerates code fences and stray prose around the JSON object.
export function extractJson(text: string): unknown {
  let candidate = text.trim();
  const fence = candidate.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) candidate = fence[1].trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start === -1 || end <= start) throw new Error('No JSON object found in the response');
    return JSON.parse(candidate.slice(start, end + 1));
  }
}

export function formatZodIssues(issues: { path: PropertyKey[]; message: string }[], max = 8): string[] {
  return issues.slice(0, max).map((i) => `${i.path.map(String).join('.') || '(root)'}: ${i.message}`);
}

export interface StructuredResult<T> {
  value: T;
  attempts: number;
  /** Soft-check issues that remained after the last allowed retry (caller decides how to handle). */
  remainingIssues: string[];
}

// Validate-and-retry loop for model output: see docs/ALGORITHMS.md#structured-output.
export async function generateStructured<T>(
  provider: AiProvider,
  request: AiRequest,
  schema: ZodType<T>,
  softCheck?: (value: T) => string[],
  retries = env.AI_VALIDATION_RETRIES,
): Promise<StructuredResult<T>> {
  let prompt = request.prompt;
  // Providers with constrained decoding (Ollama) get the exact response shape.
  const jsonSchema = request.jsonSchema ?? (z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>);
  let lastValid: T | undefined;
  let lastIssues: string[] = [];

  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    const raw = await provider.complete({ ...request, prompt, jsonSchema });
    let issues: string[];
    let parsedValue: T | undefined;
    try {
      const json = extractJson(raw);
      const parsed = schema.safeParse(json);
      if (parsed.success) {
        parsedValue = parsed.data;
        issues = softCheck ? softCheck(parsed.data) : [];
      } else {
        issues = formatZodIssues(parsed.error.issues);
      }
    } catch (error) {
      issues = [`The response was not valid JSON (${(error as Error).message}).`];
    }

    if (parsedValue !== undefined) {
      lastValid = parsedValue;
      if (issues.length === 0) return { value: parsedValue, attempts: attempt, remainingIssues: [] };
    }
    lastIssues = issues;
    console.warn(`[ai] ${request.task}: attempt ${attempt} failed validation: ${issues.slice(0, 3).join(' | ')}`);
    prompt =
      `${request.prompt}\n\n---\nYour previous response could not be accepted because:\n- ${issues.join('\n- ')}\n` +
      'Return ONLY a corrected JSON object that follows every rule above. Do not include any text outside the JSON.';
  }

  if (lastValid !== undefined) return { value: lastValid, attempts: retries + 1, remainingIssues: lastIssues };
  throw new AiError(
    'AI_INVALID_OUTPUT',
    'The AI service returned a response that did not pass validation.',
  );
}
