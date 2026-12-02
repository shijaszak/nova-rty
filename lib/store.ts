// Memory and publishing. Vercel Blob in production, a local .data folder in development.
// Every record is written once and never overwritten, so there is nothing to corrupt.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { GameMeta, Lesson, PublishedGame } from './types.ts';

const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const DATA_DIR = path.join(process.cwd(), '.data');

// Newest-first ordering under a lexicographic listing.
const invTs = (ms: number) => String(9_999_999_999_999 - ms).padStart(13, '0');

async function writeRecord(key: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value);
  if (useBlob()) {
    const { put } = await import('@vercel/blob');
    await put(key, body, { access: 'public', addRandomSuffix: false, contentType: 'application/json' });
    return;
  }
  const file = path.join(DATA_DIR, key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body, 'utf8');
}

async function listRecords<T>(prefix: string, limit: number): Promise<T[]> {
  if (useBlob()) {
    const { list } = await import('@vercel/blob');
    const { blobs } = await list({ prefix, limit });
    const sorted = blobs.sort((a, b) => a.pathname.localeCompare(b.pathname)).slice(0, limit);
    const out = await Promise.all(
      sorted.map(async (b) => {
        try {
          const r = await fetch(b.url, { cache: 'no-store' });
          return r.ok ? ((await r.json()) as T) : null;
        } catch {
          return null;
        }
      }),
    );
    return out.filter((x): x is Awaited<T> => x !== null) as T[];
  }
  const dir = path.join(DATA_DIR, prefix);
  let names: string[] = [];
  try {
    names = (await fs.readdir(dir)).filter((n) => n.endsWith('.json')).sort().slice(0, limit);
  } catch {
    return [];
  }
  const out: T[] = [];
  for (const n of names) {
    try {
      out.push(JSON.parse(await fs.readFile(path.join(dir, n), 'utf8')) as T);
    } catch {
      /* skip unreadable record */
    }
  }
  return out;
}

export function storageKind(): 'blob' | 'local' {
  return useBlob() ? 'blob' : 'local';
}

export async function saveGame(game: PublishedGame): Promise<void> {
  const meta: GameMeta = {
    id: game.id,
    createdAt: game.createdAt,
    title: game.spec.title,
    tagline: game.spec.tagline,
    genre: game.spec.genre,
    parentId: game.parentId,
    palette: game.spec.palette,
  };
  await writeRecord(`games/${game.id}.json`, game);
  await writeRecord(`meta/${invTs(Date.parse(game.createdAt))}-${game.id}.json`, meta);
}

export async function getGame(id: string): Promise<PublishedGame | null> {
  if (!/^[a-z0-9]{6,20}$/.test(id)) return null;
  const found = await listRecords<PublishedGame>(`games/${id}.json`, 1).catch(() => []);
  if (useBlob()) return found[0] ?? null;
  try {
    return JSON.parse(await fs.readFile(path.join(DATA_DIR, 'games', `${id}.json`), 'utf8')) as PublishedGame;
  } catch {
    return null;
  }
}

export async function listGames(limit = 30): Promise<GameMeta[]> {
  return listRecords<GameMeta>('meta/', limit);
}

/** Harness memory: lessons distilled from playtest failures, fed to future coder prompts. */
export async function recentLessons(limit = 8): Promise<Lesson[]> {
  const all = await listRecords<Lesson>('lessons/', 40).catch(() => []);
  const seen = new Set<string>();
  const out: Lesson[] = [];
  for (const l of all) {
    const k = l.text.toLowerCase().replace(/[^a-z ]/g, '').slice(0, 60);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(l);
    if (out.length >= limit) break;
  }
  return out;
}

export async function addLesson(text: string): Promise<void> {
  const now = Date.now();
  const lesson: Lesson = { text, at: new Date(now).toISOString() };
  await writeRecord(`lessons/${invTs(now)}-${Math.random().toString(36).slice(2, 8)}.json`, lesson);
}
