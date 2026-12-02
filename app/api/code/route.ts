import { NextResponse } from 'next/server';
import { codeGame } from '@/lib/agents.ts';
import { getGame, recentLessons } from '@/lib/store.ts';
import { checkSig, fail, failFrom, rateLimited, signCode } from '@/lib/server.ts';
import type { GameSpec } from '@/lib/types.ts';

export const maxDuration = 300;

// Step 2: write the code, static-verify it, and rewrite until the verifier passes (max 3 attempts).
export async function POST(req: Request) {
  if (rateLimited(req)) return fail(429, 'Too many requests from this address. Wait a few minutes.');
  const body = (await req.json().catch(() => ({}))) as { spec?: GameSpec; parentId?: unknown; base?: { code?: unknown; sig?: unknown } };
  if (!body.spec || typeof body.spec.title !== 'string' || !Array.isArray(body.spec.controls)) return fail(400, 'Missing game spec.');
  try {
    let parentCode: string | undefined;
    if (body.base && typeof body.base.code === 'string') {
      if (!checkSig(body.base.code, body.base.sig)) return fail(403, 'The game to edit was not produced by the harness.');
      parentCode = body.base.code;
    } else if (typeof body.parentId === 'string' && body.parentId) {
      const parent = await getGame(body.parentId);
      if (!parent) return fail(404, 'The game to remix was not found.');
      parentCode = parent.code;
    }
    const lessons = await recentLessons(8).catch(() => []);
    const result = await codeGame(body.spec, lessons, parentCode);
    if (!result.code || !result.report.ok) {
      return NextResponse.json({
        ok: false,
        error: `The code never passed static verification after ${result.attempts} attempts, so it was not run.`,
        notes: result.notes,
        report: result.report,
      }, { status: 422 });
    }
    return NextResponse.json({
      ok: true,
      code: result.code,
      sig: signCode(result.code),
      report: result.report,
      attempts: result.attempts,
      notes: result.notes,
      model: result.model,
    });
  } catch (err) {
    return failFrom(err);
  }
}
