// Model access. The harness is provider-agnostic: any OpenAI-compatible chat endpoint works.
// Providers are tried in order, so a rate-limited free tier falls through to the next one.

export type Msg = { role: 'system' | 'user' | 'assistant'; content: string };

import { spawn } from 'node:child_process';
import os from 'node:os';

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
    // Free-tier models are often overloaded, so several are listed and tried in order.
    const models = (e.GEMINI_MODEL || 'gemini-3.8-flash,gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite').split(',').map((m) => m.trim()).filter(Boolean);
    for (const model of models) {
      list.push({ name: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', key: e.GEMINI_API_KEY, model });
    }
  }
  if (e.GROQ_API_KEY) {
    list.push({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      key: e.GROQ_API_KEY,
      model: e.GROQ_MODEL || 'llama-3.3-70b-versatile',
    });
  }
  // Local only: use the Claude Code CLI installed on this machine as the model. No API key involved.
  // Never set on a public server.
  if (e.CLAUDE_CLI === '1') {
    list.push({ name: 'claude-code-cli', baseUrl: 'cli', key: '', model: e.CLAUDE_CLI_MODEL || 'sonnet' });
  }
  return list;
}

function runClaudeCli(messages: Msg[], model: string, timeoutMs: number): Promise<string> {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const rest = messages.filter((m) => m.role !== 'system');
  const input = rest.length === 1 ? rest[0].content : rest.map((m) => `[${m.role.toUpperCase()}]\n${m.content}`).join('\n\n');
  return new Promise((resolve, reject) => {
    const child = spawn(
      'claude',
      ['-p', '--system-prompt', system, '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence', '--model', model, '--output-format', 'text'],
      { cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('claude cli timed out')); }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e2) => { clearTimeout(timer); reject(e2); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && out.trim()) resolve(out.trim());
      else reject(new Error(`claude cli exited ${code}: ${err.slice(0, 200)}`));
    });
    child.stdin.end(input);
  });
}

export type ChatResult = { text: string; provider: string; model: string };

export async function chat(
  messages: Msg[],
  opts: { maxTokens?: number; temperature?: number; json?: boolean; timeoutMs?: number } = {},
): Promise<ChatResult> {
  const list = providers();
  if (list.length === 0) throw new NoModelError();
  const failures: string[] = [];
  // Two passes over the provider list: free tiers often answer on a second try after a 503.
  const attempts = [...list, ...list.filter((x) => x.baseUrl !== 'cli')];
  for (let n = 0; n < attempts.length; n++) {
    const p = attempts[n];
    if (n === list.length) await new Promise((r) => setTimeout(r, 2500));
    try {
      if (p.baseUrl === 'cli') {
        const text = await runClaudeCli(messages, p.model, opts.timeoutMs ?? 240_000);
        return { text, provider: p.name, model: p.model };
      }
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
        failures.push(`${p.name}/${p.model} ${res.status}: ${t.replace(/\s+/g, ' ').slice(0, 120)}`);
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
