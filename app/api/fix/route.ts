import { NextResponse } from 'next/server';
import { fixGame } from '@/lib/agents.ts';
import { addLesson, recentLessons } from '@/lib/store.ts';
import { checkSig, fail, failFrom, rateLimited, signCode } from '@/lib/server.ts';
import type { GameSpec } from '@/lib/types.ts';

export const maxDuration = 300;

// Step 4 (only on a failed playtest): repair the code from the bot's report and store the lesson in memory.
export async function POST(req: Request) {
  if (rateLimited(req)) return fail(429, 'Too many requests from this address. Wait a few minutes.');
  const body = (await req.json().catch(() => ({}))) as { spec?: GameSpec; code?: unknown; sig?: unknown; failure?: unknown };
  if (!body.spec || typeof body.code !== 'string' || typeof body.failure !== 'string') return fail(400, 'Missing spec, code or failure report.');
  if (!checkSig(body.code, body.sig)) return fail(403, 'This code was not produced by the harness, so it will not be repaired.');
  try {
    const lessons = await recentLessons(8).catch(() => []);
    const result = await fixGame(body.spec, body.code, body.failure.slice(0, 4000), lessons);
    if (!result.code || !result.report.ok) {
      return NextResponse.json({
        ok: false,
        error: `The repaired code failed static verification: ${result.report.problems.join('; ')}.`,
        report: result.report,
      }, { status: 422 });
    }
    let lessonSaved = false;
    if (result.lesson) {
      try {
        await addLesson(result.lesson);
        lessonSaved = true;
      } catch {
        lessonSaved = false;
      }
    }
    return NextResponse.json({
      ok: true,
      code: result.code,
      sig: signCode(result.code),
      report: result.report,
      lesson: result.lesson,
      lessonSaved,
      model: result.model,
    });
  } catch (err) {
    return failFrom(err);
  }
}
