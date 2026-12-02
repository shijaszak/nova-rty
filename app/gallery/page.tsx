import Link from 'next/link';
import { listGames } from '@/lib/store.ts';
import type { GameMeta } from '@/lib/types.ts';

export const dynamic = 'force-dynamic';

export default async function Gallery() {
  let games: GameMeta[] = [];
  let error: string | null = null;
  try {
    games = await listGames(30);
  } catch (err) {
    error = err instanceof Error ? err.message : 'storage error';
  }
  return (
    <div className="page">
      <h1>Gallery</h1>
      <p className="lede">Games people prompted into existence. Each one passed the playtest bot before a person published it. Play any of them, or remix it into something new.</p>
      {error && <div className="banner warn">Could not load the gallery: {error}</div>}
      {!error && games.length === 0 && <div className="banner">Nothing has been published yet. <Link href="/">Build the first game.</Link></div>}
      <div className="grid">
        {games.map((g) => (
          <Link key={g.id} href={`/play/${g.id}`} className="card">
            <div className="art" style={{ background: `linear-gradient(135deg, ${g.palette[0] ?? '#12172b'}, ${g.palette[1] ?? '#7cf7c9'} 140%)` }}>
              <span style={{ color: g.palette[2] ?? '#fff' }}>{g.title}</span>
            </div>
            <div className="meta">
              <strong>{g.title}</strong>
              <span className="muted">{g.tagline}</span>
              <span className="tags">{g.dimension === '3d' && <i>3D</i>}<i>{g.genre}</i>{g.parentId && <i>remix</i>}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
