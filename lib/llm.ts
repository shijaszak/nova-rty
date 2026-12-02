// Model access. The harness is provider-agnostic: any OpenAI-compatible chat endpoint works.
// Providers are tried in order, so a rate-limited free tier falls through to the next one.

export type Msg = { role: 'system' | 'user' | 'assistant'; content: string };

type Provider = { name: string; baseUrl: string; key: string; model: string };

export class NoModelError extends Error {
  constructor() {
    super('No model key is configured on the server.');
  }
}

export function providers(): Provider[] {
  const e = process.env;
  const list: Provider[] = [];
  if (e.LLM_API_KEY && e.LLM_BASE_URL && e.LLM_MODEL) {
    list.push({ name: 'custom', baseUrl: e.LLM_BASE_URL.replace(/\/$/, ''), key: e.LLM_API_KEY, model: e.LLM_MODEL });
  }
  if (e.GEMINI_API_KEY) {
    list.push({
      name: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      key: e.GEMINI_API_KEY,
      model: e.GEMINI_MODEL || 'gemini-2.5-flash',
    });
  }
  if (e.GROQ_API_KEY) {
    list.push({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      key: e.GROQ_API_KEY,
      model: e.GROQ_MODEL || 'llama-3.3-70b-versatile',
    });
  }
  return list;
}

export type ChatResult = { text: string; provider: string; model: string };

export async function chat(
  messages: Msg[],
  opts: { maxTokens?: number; temperature?: number; json?: boolean; timeoutMs?: number } = {},
): Promise<ChatResult> {
  const list = providers();
  if (list.length === 0) throw new NoModelError();
  const failures: string[] = [];
  for (const p of list) {
    try {
      const body: Record<string, unknown> = {
        model: p.model,
        messages,
        temperature: opts.temperature ?? 0.6,
        max_tokens: opts.maxTokens ?? 2000,
      };
      if (opts.json) body.response_format = { type: 'json_object' };
      const res = await fetch(`${p.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 110_000),
      });
      if (!res.ok) {
        const t = await res.text();
        failures.push(`${p.name} ${res.status}: ${t.slice(0, 200)}`);
        continue;
      }
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const text = data.choices?.[0]?.message?.content;
      if (!text) {
        failures.push(`${p.name}: empty response`);
        continue;
      }
      return { text, provider: p.name, model: p.model };
    } catch (err) {
      failures.push(`${p.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`All model providers failed. ${failures.join(' | ')}`);
}

export function parseJson<T>(text: string): T {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const a = cleaned.indexOf('{');
    const b = cleaned.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(cleaned.slice(a, b + 1)) as T;
    throw new Error('Model did not return valid JSON.');
  }
}
