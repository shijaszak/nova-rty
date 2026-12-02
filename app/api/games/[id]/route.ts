import { NextResponse } from 'next/server';
import { getGame } from '@/lib/store.ts';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const game = await getGame(id);
  if (!game) return NextResponse.json({ ok: false, error: 'Game not found.' }, { status: 404 });
  return NextResponse.json({ ok: true, game });
}
