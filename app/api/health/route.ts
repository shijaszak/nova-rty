import { NextResponse } from 'next/server';
import { providers } from '@/lib/llm.ts';
import { storageKind, recentLessons } from '@/lib/store.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const p = providers();
  const lessons = await recentLessons(8).catch(() => []);
  return NextResponse.json({
    modelReady: p.length > 0,
    models: p.map((x) => `${x.name}/${x.model}`),
    storage: storageKind(),
    lessons,
  });
}
