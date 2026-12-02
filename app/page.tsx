import Studio from '@/components/Studio';

export default async function Home({ searchParams }: { searchParams: Promise<{ remix?: string }> }) {
  const { remix } = await searchParams;
  const remixId = typeof remix === 'string' && /^[a-z0-9]{6,20}$/.test(remix) ? remix : null;
  return <Studio remixId={remixId} key={remixId ?? 'new'} />;
}
