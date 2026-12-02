import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'NOVA Forge: prompt your own fight into existence',
  description: 'An agent harness around one game, a 3D versus fighter: it designs, codes, playtests, fixes and publishes your match from a prompt.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/" className="brand"><span className="mark" />NOVA Forge</Link>
          <nav>
            <Link href="/">Build</Link>
            <Link href="/gallery">Gallery</Link>
            <Link href="/how">How it works</Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="foot">RTY Buildathon #2 · Track 01 · Team NOVA · every game here was written and playtested by the harness, and published by a person.</footer>
      </body>
    </html>
  );
}
