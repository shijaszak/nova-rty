import { NextResponse } from 'next/server';
import { listGames } from '@/lib/store.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json({ ok: true, games: await listGames(30) });
  } catch (err) {
    return NextResponse.json({ ok: false, games: [], error: err instanceof Error ? err.message : 'storage error' }, { status: 500 });
  }
}
