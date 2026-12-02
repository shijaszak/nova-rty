import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { NoModelError } from './llm.ts';

function secret(): string {
  return (
    process.env.SIGNING_SECRET ||
    process.env.GEMINI_API_KEY ||
    process.env.GROQ_API_KEY ||
    process.env.LLM_API_KEY ||
    'local-dev-secret'
  );
}

/** Signature proving this exact code came out of the harness and passed static verification. */
export function signCode(code: string): string {
  return crypto.createHmac('sha256', secret()).update(code).digest('hex');
}

export function checkSig(code: string, sig: unknown): boolean {
  if (typeof sig !== 'string' || sig.length !== 64) return false;
  const want = signCode(code);
  return crypto.timingSafeEqual(Buffer.from(want), Buffer.from(sig));
}

// Small in-memory rate limit per server instance. Keeps one visitor from burning the model quota.
const hits = new Map<string, number[]>();
export function rateLimited(req: Request, max = 40, windowMs = 10 * 60_000): boolean {
  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  return list.length > max;
}

export function fail(status: number, error: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, error, ...extra }, { status });
}

export function failFrom(err: unknown) {
  if (err instanceof NoModelError) {
    return fail(503, 'No AI model key is configured on this server, so the agents cannot run.', { noModel: true });
  }
  const msg = err instanceof Error ? err.message : String(err);
  return fail(502, `The model call failed: ${msg.slice(0, 300)}`);
}

export function newId(): string {
  return crypto.randomBytes(6).toString('hex').slice(0, 10);
}
