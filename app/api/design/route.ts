import { NextResponse } from 'next/server';
import { screenPrompt } from '@/lib/guardrails.ts';
import { designGame } from '@/lib/agents.ts';
import { getGame, recentLessons } from '@/lib/store.ts';
import { fail, failFrom, rateLimited } from '@/lib/server.ts';
import { providers } from '@/lib/llm.ts';

export const maxDuration = 120;

// Step 1 of the loop: guardrail the prompt, recall memory, design the game.
export async function POST(req: Request) {
  if (rateLimited(req)) return fail(429, 'Too many requests from this address. Wait a few minutes.');
  const body = (await req.json().catch(() => ({}))) as { prompt?: unknown; parentId?: unknown };
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (providers().length === 0) {
    return fail(503, 'No AI model key is configured on this server, so the agents cannot run.', { noModel: true });
  }
  const verdict = await screenPrompt(prompt);
  if (!verdict.allow) return NextResponse.json({ ok: false, blocked: true, verdict, error: verdict.reason }, { status: 422 });

  let parent = null;
  if (typeof body.parentId === 'string' && body.parentId) {
    parent = await getGame(body.parentId);
    if (!parent) return fail(404, 'The game to remix was not found.');
  }
  try {
    const lessons = await recentLessons(8).catch(() => []);
    const { spec, model } = await designGame(prompt, parent ? { spec: parent.spec } : undefined);
    return NextResponse.json({ ok: true, verdict, spec, lessons, model, parentTitle: parent?.spec.title ?? null });
  } catch (err) {
    return failFrom(err);
  }
}
