import Link from 'next/link';
import { notFound } from 'next/navigation';
import Player from '@/components/Player';
import { getGame } from '@/lib/store.ts';

export const dynamic = 'force-dynamic';

export default async function Play({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const game = await getGame(id);
  if (!game) notFound();
  const parent = game.parentId ? await getGame(game.parentId) : null;
  const { spec, playtest } = game;
  return (
    <div className="page play">
      <div className="playhead">
        <div>
          <h1>{spec.title}</h1>
          <p className="lede">{spec.tagline}</p>
        </div>
        <Link className="primary btn" href={`/?remix=${game.id}`}>Remix this game</Link>
      </div>
      <Player code={game.code} />
      <div className="keys">{spec.controls.map((c) => <kbd key={c.code}>{c.code.replace('Arrow', '').replace('Key', '')}: {c.action}</kbd>)}<kbd>Space: start</kbd></div>

      <div className="cols">
        <section>
          <h2>The prompt</h2>
          <blockquote>{game.prompt}</blockquote>
          {parent && <p className="muted">Remixed from <Link href={`/play/${parent.id}`}>{parent.spec.title}</Link>.</p>}
          {spec.originalityNote && <p className="muted">Designer note: {spec.originalityNote}</p>}
          <p className="muted">{spec.description} {spec.objective}</p>
          <p className="muted">Built {new Date(game.createdAt).toUTCString()} with {game.model}.</p>
        </section>
        <section>
          <h2>Playtest report</h2>
          <ul className="checks">
            {playtest.checks.map((k) => (
              <li key={k.id} className={k.ok ? 'ok' : 'fail'}><b>{k.ok ? 'PASS' : 'FAIL'}</b> {k.label}<span> - {k.detail}</span></li>
            ))}
          </ul>
          <p className="muted">The bot ran in the builder's browser for {(playtest.durationMs / 1000).toFixed(1)}s. It tests keyboard play only; touch controls are not bot-tested.</p>
        </section>
      </div>
      <section>
        <h2>How the agents built it</h2>
        <ol className="buildlog">
          {game.steps.map((s, i) => (
            <li key={i} className={s.ok ? 'ok' : 'fail'}><b>{s.kind}</b> {s.summary}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}
