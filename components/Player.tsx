'use client';

import { useEffect, useRef, useState } from 'react';
import { buildSrcdoc } from '@/lib/sandbox.ts';

export default function Player({ code }: { code: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [needsClick, setNeedsClick] = useState(true);

  useEffect(() => {
    if (ref.current) ref.current.srcdoc = buildSrcdoc(code);
  }, [code]);

  const focus = () => {
    setNeedsClick(false);
    ref.current?.focus();
    ref.current?.contentWindow?.postMessage({ __bot: true, type: 'focus' }, '*');
  };
  const restart = () => {
    if (ref.current) ref.current.srcdoc = buildSrcdoc(code);
    setNeedsClick(true);
  };

  return (
    <div>
      <div className="stage">
        <iframe ref={ref} sandbox="allow-scripts" title="Game" />
        {needsClick && <button className="clicktoplay" onClick={focus}>Click to play</button>}
      </div>
      <div className="row under"><button onClick={restart}>Reload game</button><span className="muted">Runs in a locked sandbox with no network access.</span></div>
    </div>
  );
}
