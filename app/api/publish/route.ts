import { NextResponse } from 'next/server';
import { verifyCode, screenPromptRules } from '@/lib/guardrails.ts';
import { saveGame } from '@/lib/store.ts';
import { checkSig, fail, newId, rateLimited } from '@/lib/server.ts';
import type { BuildStep, GameSpec, PlaytestReport, PublishedGame } from '@/lib/types.ts';

export const maxDuration = 60;

// Publishing posts publicly, so it only happens on an explicit human confirmation,
// and only for code the harness itself produced, verified and playtested.
export async function POST(req: Request) {
  if (rateLimited(req, 15)) return fail(429, 'Too many requests from this address. Wait a few minutes.');
  const body = (await req.json().catch(() => ({}))) as {
    confirm?: unknown; prompt?: unknown; spec?: GameSpec; code?: unknown; sig?: unknown;
    playtest?: PlaytestReport; steps?: BuildStep[]; parentId?: unknown; model?: unknown;
  };
  if (body.confirm !== true) return fail(400, 'Publishing needs an explicit confirmation from a person.');
  if (!body.spec || typeof body.code !== 'string' || typeof body.prompt !== 'string') return fail(400, 'Missing game data.');
  if (!checkSig(body.code, body.sig)) return fail(403, 'Only code built and verified by the harness can be published.');
  const report = verifyCode(body.code);
  if (!report.ok) return fail(422, `Static verification failed: ${report.problems.join('; ')}.`);
  if (!body.playtest || body.playtest.passed !== true) return fail(422, 'Only games that passed the playtest can be published.');
  if (!screenPromptRules(body.prompt).allow) return fail(422, 'The prompt breaks the content rules.');

  const game: PublishedGame = {
    id: newId(),
    createdAt: new Date().toISOString(),
    prompt: body.prompt.slice(0, 600),
    spec: body.spec,
    code: body.code,
    parentId: typeof body.parentId === 'string' && /^[a-z0-9]{6,20}$/.test(body.parentId) ? body.parentId : null,
    playtest: body.playtest,
    steps: Array.isArray(body.steps) ? body.steps.slice(0, 40) : [],
    model: typeof body.model === 'string' ? body.model.slice(0, 80) : 'unknown',
  };
  try {
    await saveGame(game);
  } catch (err) {
    return fail(500, `Could not save the game: ${err instanceof Error ? err.message.slice(0, 200) : 'storage error'}`);
  }
  return NextResponse.json({ ok: true, id: game.id });
}
