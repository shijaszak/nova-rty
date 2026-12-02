'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { buildSrcdoc } from '@/lib/sandbox.ts';
import { failureText, runPlaytest } from '@/lib/playtest.ts';
import type { BuildStep, Check, GameSpec, Lesson, PlaytestReport, PublishedGame } from '@/lib/types.ts';

const MAX_ROUNDS = 3;

type Row = {
  id: string;
  kind: BuildStep['kind'];
  title: string;
  status: 'running' | 'ok' | 'fail';
  detail?: string;
  list?: string[];
  checks?: Check[];
};

type Phase = 'idle' | 'running' | 'passed' | 'failed' | 'blocked' | 'stopped';

const GENRES: { name: string; hint: string; prompt: string }[] = [
  { name: 'Endless runner', hint: 'jump and duck', prompt: 'An endless runner: a courier fox sprints across city rooftops at dusk, jumping gaps and ducking under laundry lines, with the pace slowly rising' },
  { name: 'Brick breaker', hint: 'paddle and ball', prompt: 'A brick breaker: bounce a glowing seed off a leaf paddle to clear rows of ice crystals, with a few crystals that drop helpful power-ups' },
  { name: 'Grow-as-you-eat', hint: 'snake style', prompt: 'A grow-as-you-eat game: a paper dragon winds around a lantern festival eating fireflies and getting longer, and must not bite its own tail or hit the walls' },
  { name: 'Space shooter', hint: 'dodge and fire', prompt: 'A space shooter: a small repair drone strafes left and right firing bolts at waves of drifting junk robots that speed up over time' },
  { name: 'Tap to fly', hint: 'one button', prompt: 'A one-button tap-to-fly game: a kite rises with each press and sinks when released, threading through gaps between monsoon clouds' },
  { name: 'Platformer', hint: 'run and jump', prompt: 'A single-screen platformer: a young mountaineer jumps between moving ledges to collect five flags while avoiding rolling snowballs' },
];

const ACTIONS: { name: string; hint: string; prompt: string }[] = [
  { name: 'Versus fighter', hint: 'one-on-one, 3 rounds', prompt: 'A 3D versus fighting game seen from the side: a spiky-haired karate fighter in a red gi with a fire aura faces a masked rival in midnight blue with a lightning aura, on a storm arena, best of three rounds with punches, kicks, blocks and a special move' },
  { name: 'Energy battle', hint: 'waves, then a boss', prompt: 'A 3D energy-battle action game: a spiky-haired martial artist in an orange suit with a golden aura fights waves of purple imps and brutes on a wasteland arena, firing blue energy blasts, then faces a towering horned titan' },
  { name: 'Boss duel', hint: 'one giant enemy', prompt: 'A 3D boss duel: a warrior with a crimson cape and a cyan aura fights one colossal storm titan under a purple sky, dodging ground slams and homing blasts and answering with punches and energy blasts' },
  { name: 'Monster hunt', hint: 'relics and creatures', prompt: 'A 3D monster hunt: a young fighter with a green aura crosses an emerald arena collecting five energy relics while flying wyrms and drones attack, then defeats the guardian brute to win' },
];

const ADVENTURES: { name: string; hint: string; prompt: string }[] = [
  { name: 'Lava arena', hint: 'survive the heat', prompt: 'A 3D energy-battle action game: a fighter with a ponytail and a white aura battles lava imps and drones on a volcanic arena, then defeats a magma titan' },
  { name: 'Space showdown', hint: 'fight among stars', prompt: 'A 3D energy-battle action game: a caped hero with a violet aura fights robotic drones and a serpent wyrm on a floating arena in space, then destroys the mothership guardian titan' },
  { name: 'Snow guardian', hint: 'icy boss fight', prompt: 'A 3D boss duel: a fighter with crested blue hair and an ice-blue aura faces a frost titan on a snowy arena, with brutes joining the fight at half health' },
];

const EXAMPLES = [
  'A lighthouse keeper catches falling stars in a lantern while dodging storm clouds',
  'A paper boat steers down a rainy street gutter, collecting leaves and avoiding drains',
  'A grandmother on a scooter delivers tiffin boxes through traffic before lunch gets cold',
];

async function postJson<T>(url: string, body: unknown, signal: AbortSignal): Promise<{ status: number; data: T }> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  let data: T;
  try {
    data = (await res.json()) as T;
  } catch {
    data = { ok: false, error: `The server returned an unreadable response (HTTP ${res.status}).` } as T;
  }
  return { status: res.status, data };
}

export default function Studio({ remixId }: { remixId: string | null }) {
  const [prompt, setPrompt] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [rows, setRows] = useState<Row[]>([]);
  const [spec, setSpec] = useState<GameSpec | null>(null);
  const [build, setBuild] = useState<{ code: string; sig: string; report: PlaytestReport; model: string } | null>(null);
  const [botLine, setBotLine] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [health, setHealth] = useState<{ modelReady: boolean; models: string[]; lessons: Lesson[] } | null>(null);
  const [parent, setParent] = useState<PublishedGame | null>(null);
  const [parentError, setParentError] = useState<string | null>(null);
  const [needsClick, setNeedsClick] = useState(false);
  const [turns, setTurns] = useState<string[]>([]);
  const [mode, setMode] = useState<'2d' | '3d'>('3d');

  const frameRef = useRef<HTMLIFrameElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const logRef = useRef<BuildStep[]>([]);

  useEffect(() => {
    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => setHealth(null));
  }, [published]);

  useEffect(() => {
    if (!remixId) return;
    fetch(`/api/games/${remixId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setParent(d.game);
          if (frameRef.current) frameRef.current.srcdoc = buildSrcdoc(d.game.code);
          setNeedsClick(true);
        } else setParentError(d.error || 'Game not found.');
      })
      .catch(() => setParentError('Could not load the game to remix.'));
  }, [remixId]);

  const upsert = useCallback((row: Row) => {
    setRows((prev) => {
      const i = prev.findIndex((r) => r.id === row.id);
      if (i === -1) return [...prev, row];
      const next = prev.slice();
      next[i] = { ...prev[i], ...row };
      return next;
    });
    if (row.status !== 'running') {
      logRef.current.push({ kind: row.kind, ok: row.status === 'ok', summary: `${row.title}${row.detail ? ` - ${row.detail}` : ''}`.slice(0, 400), at: new Date().toISOString() });
    }
  }, []);

  const stop = () => abortRef.current?.abort();

  const run = async () => {
    const text = prompt.trim();
    if (!text || phase === 'running') return;
    const ac = new AbortController();
    abortRef.current = ac;
    // If a build already passed in this session, this prompt is a change request on it.
    const base = build && spec ? { spec, code: build.code, sig: build.sig, report: build.report, model: build.model } : null;
    const restore = () => {
      if (!base) return;
      setSpec(base.spec);
      setBuild({ code: base.code, sig: base.sig, report: base.report, model: base.model });
      if (frameRef.current) frameRef.current.srcdoc = buildSrcdoc(base.code);
      setNeedsClick(true);
      upsert({ id: 'kept', kind: 'playtest', title: 'Kept your previous version', status: 'ok', detail: 'The change did not produce a working game, so the last version that passed is still loaded.' });
    };
    if (!base) logRef.current = [];
    setRows([]);
    if (!base) setSpec(null);
    setBuild(null);
    setPublished(null);
    setPublishError(null);
    setConfirming(false);
    setNeedsClick(false);
    setPhase('running');
    const parentId = parent?.id ?? null;

    try {
      // 1. Guardrail + memory + design
      upsert({ id: 'guard', kind: 'guardrail', title: 'Guardrail: screening the prompt', status: 'running' });
      type DesignRes = { ok: boolean; error?: string; blocked?: boolean; verdict?: { category: string; reason: string; layer: string }; spec?: GameSpec; lessons?: Lesson[]; model?: string };
      const d = await postJson<DesignRes>('/api/design', { prompt: text, parentId, mode, base: base ? { spec: base.spec, code: base.code, sig: base.sig } : undefined }, ac.signal);
      if (!d.data.ok || !d.data.spec) {
        if (d.data.blocked) {
          upsert({ id: 'guard', kind: 'guardrail', title: 'Guardrail: prompt blocked', status: 'fail', detail: `${d.data.verdict?.reason ?? d.data.error} (category: ${d.data.verdict?.category}, checked by: ${d.data.verdict?.layer})` });
          setPhase(base ? 'passed' : 'blocked'); restore();
        } else {
          upsert({ id: 'guard', kind: 'guardrail', title: 'Could not start', status: 'fail', detail: d.data.error });
          setPhase(base ? 'passed' : 'failed'); restore();
        }
        return;
      }
      const s = d.data.spec;
      upsert({ id: 'guard', kind: 'guardrail', title: 'Guardrail: prompt allowed', status: 'ok', detail: 'Passed the rule layer and the model classifier.' });
      const lessons = d.data.lessons ?? [];
      upsert({
        id: 'memory', kind: 'memory', status: 'ok',
        title: `Memory: ${lessons.length} lesson${lessons.length === 1 ? '' : 's'} recalled`,
        detail: lessons.length ? 'Learned from earlier builds that failed playtesting. Given to the programmer agent:' : 'No lessons stored yet. They are written when a playtest fails and gets fixed.',
        list: lessons.map((l) => l.text),
      });
      setSpec(s);
      upsert({
        id: 'design', kind: 'design', status: 'ok',
        title: `Designer: "${s.title}"`,
        detail: `${s.description} Controls: ${s.controls.map((c) => `${c.code} (${c.action})`).join(', ')}.${s.originalityNote ? ` Note: ${s.originalityNote}` : ''}`,
      });

      // 2. Code + static verification loop (server side)
      upsert({ id: 'code', kind: 'code', title: 'Programmer: writing the game, then static verification', status: 'running', detail: s.dimension === '3d' ? 'This is the slow step. A 3D action game usually takes 2 to 3 minutes.' : 'This is the slow step, usually 20 to 60 seconds.' });
      type CodeRes = { ok: boolean; error?: string; code?: string; sig?: string; notes?: string[]; attempts?: number; model?: string };
      const c = await postJson<CodeRes>('/api/code', { spec: s, parentId, base: base ? { code: base.code, sig: base.sig } : undefined }, ac.signal);
      if (!c.data.ok || !c.data.code || !c.data.sig) {
        upsert({ id: 'code', kind: 'code', title: 'Programmer: no runnable code', status: 'fail', detail: c.data.error, list: c.data.notes });
        setPhase(base ? 'passed' : 'failed'); restore();
        return;
      }
      let code = c.data.code;
      let sig = c.data.sig;
      const model = c.data.model ?? 'unknown';
      upsert({ id: 'code', kind: 'code', title: `Programmer: code verified in ${c.data.attempts} attempt${c.data.attempts === 1 ? '' : 's'}`, status: 'ok', detail: `Model: ${model}`, list: c.data.notes });

      // 3. Playtest -> fix loop (bot plays in this browser, inside the sandbox)
      for (let round = 1; round <= MAX_ROUNDS; round++) {
        const pid = `play${round}`;
        upsert({ id: pid, kind: 'playtest', title: `Playtest bot: round ${round}`, status: 'running', detail: 'The bot is playing the game on the right. Keep this tab in front.' });
        // Browsers pause animation in hidden tabs, which would fail a healthy game. Wait until the tab is visible.
        while (document.hidden) {
          setBotLine('Paused: bring this tab to the front so the bot can play');
          await new Promise((r) => setTimeout(r, 400));
          if (ac.signal.aborted) throw new DOMException('Stopped', 'AbortError');
        }
        setBotLine('Bot is playing');
        const report = await runPlaytest(frameRef.current!, buildSrcdoc(code), s, { signal: ac.signal, onProgress: setBotLine });
        setBotLine(null);
        const failed = report.checks.filter((k) => !k.ok);
        if (report.passed) {
          upsert({ id: pid, kind: 'playtest', title: `Playtest bot: round ${round} passed`, status: 'ok', detail: `All ${report.checks.length} checks passed in ${(report.durationMs / 1000).toFixed(1)}s.`, checks: report.checks });
          setBuild({ code, sig, report, model });
          if (frameRef.current) frameRef.current.srcdoc = buildSrcdoc(code);
          setNeedsClick(true);
          setTurns((t) => [...t, text]);
          setPrompt('');
          setPhase('passed');
          return;
        }
        upsert({ id: pid, kind: 'playtest', title: `Playtest bot: round ${round} failed`, status: 'fail', detail: `${failed.length} of ${report.checks.length} checks failed.`, checks: report.checks });
        if (round === MAX_ROUNDS) {
          upsert({ id: 'giveup', kind: 'playtest', title: 'Stopped: not verified', status: 'fail', detail: `The game still fails after ${MAX_ROUNDS} playtest rounds, so it is not marked as working and cannot be published. Try rewording the prompt.` });
          setPhase(base ? 'passed' : 'failed'); restore();
          return;
        }
        const fid = `fix${round}`;
        upsert({ id: fid, kind: 'fix', title: `Debugger: repairing from the bot's report`, status: 'running' });
        type FixRes = { ok: boolean; error?: string; code?: string; sig?: string; lesson?: string | null; lessonSaved?: boolean };
        const f = await postJson<FixRes>('/api/fix', { spec: s, code, sig, failure: failureText(report) }, ac.signal);
        if (!f.data.ok || !f.data.code || !f.data.sig) {
          upsert({ id: fid, kind: 'fix', title: 'Debugger: repair failed', status: 'fail', detail: f.data.error });
          setPhase(base ? 'passed' : 'failed'); restore();
          return;
        }
        code = f.data.code;
        sig = f.data.sig;
        upsert({
          id: fid, kind: 'fix', status: 'ok', title: 'Debugger: patched and re-verified',
          detail: f.data.lesson ? `Lesson ${f.data.lessonSaved ? 'saved to memory' : 'learned (could not be saved)'}: ${f.data.lesson}` : 'No reusable lesson was extracted.',
        });
      }
    } catch (err) {
      setBotLine(null);
      if (err instanceof DOMException && err.name === 'AbortError') {
        upsert({ id: 'stopped', kind: 'playtest', title: 'Stopped by you', status: 'fail', detail: 'The agents were halted. Nothing was published.' });
        setPhase(base ? 'passed' : 'stopped'); restore();
      } else {
        upsert({ id: 'crash', kind: 'code', title: 'Something went wrong', status: 'fail', detail: err instanceof Error ? err.message : String(err) });
        setPhase(base ? 'passed' : 'failed'); restore();
      }
    }
  };

  const publish = async () => {
    if (!build || !spec) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const res = await fetch('/api/publish', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirm: true, prompt: turns.join(' / Then: ').slice(0, 600), spec, code: build.code, sig: build.sig, playtest: build.report, steps: logRef.current, parentId: parent?.id ?? null, model: build.model }),
      });
      const data = await res.json();
      if (data.ok) setPublished(data.id);
      else setPublishError(data.error || 'Publishing failed.');
    } catch {
      setPublishError('Publishing failed: network error.');
    } finally {
      setPublishing(false);
      setConfirming(false);
    }
  };

  const focusGame = () => {
    setNeedsClick(false);
    frameRef.current?.focus();
    frameRef.current?.contentWindow?.postMessage({ __bot: true, type: 'focus' }, '*');
  };

  const running = phase === 'running';
  const editing = !running && phase === 'passed' && !!build;
  const startOver = () => {
    setBuild(null); setSpec(null); setRows([]); setTurns([]); setPublished(null); setPrompt(''); setPhase('idle'); setNeedsClick(false);
    logRef.current = [];
    if (frameRef.current) frameRef.current.srcdoc = '';
  };
  const hasGame = running || phase === 'passed' || !!parent || !!build || rows.some((r) => r.kind === 'playtest');

  return (
    <div className="studio">
      <section className="left">
        <h1>{editing && spec ? <>Keep shaping <em>{spec.title}</em></> : parent ? <>Remix <em>{parent.spec.title}</em></> : <>Prompt a game into existence</>}</h1>
        <p className="lede">
          {editing
            ? 'Your game passed. Keep chatting to change it: each request is redesigned, rewritten and playtested again. If a change breaks it, you keep the last working version.'
            : parent
            ? 'Say what should change. The agents redesign it, rewrite the code, playtest it again, and you publish it as a new game.'
            : 'Describe a game. A designer agent specs it, a programmer agent writes it, a bot playtests it in a sandbox, and a debugger agent fixes what the bot finds. You decide whether to publish.'}
        </p>
        {health && !health.modelReady && (
          <div className="banner warn">No AI model key is configured on this server, so the agents cannot run yet. Published games in the gallery still play.</div>
        )}
        {parentError && <div className="banner warn">{parentError}</div>}

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value.slice(0, 600))}
          placeholder={parent || editing ? 'For example: make it night time, add a shield pickup, and speed everything up' : 'For example: a paper boat steers down a rainy street gutter...'}
          rows={4}
          disabled={running}
          aria-label="Game prompt"
        />
        <div className="actions">
          {!running ? (
            <button className="primary" onClick={run} disabled={!prompt.trim()}>{editing ? 'Apply the change' : parent ? 'Build the remix' : 'Build the game'}</button>
          ) : (
            <button className="stop" onClick={stop}>Stop the agents</button>
          )}
          {editing && <button onClick={startOver}>Start a new game</button>}
          <span className="count">{prompt.length}/600</span>
        </div>
        {turns.length > 0 && (
          <ol className="turns">
            {turns.map((t, i) => <li key={i}><b>v{i + 1}</b> {t}</li>)}
          </ol>
        )}
        {!parent && !editing && rows.length === 0 && (
          <>
            <div className="modes" role="tablist">
              <button className={mode === '3d' ? 'on' : ''} onClick={() => setMode('3d')} disabled={running}>3D action</button>
              <button className={mode === '2d' ? 'on' : ''} onClick={() => setMode('2d')} disabled={running}>2D arcade</button>
            </div>
            <h2>{mode === '3d' ? 'Start from a popular 3D format' : 'Start from a popular genre'}</h2>
            <div className="genres">
              {(mode === '3d' ? [...ACTIONS, ...ADVENTURES] : GENRES).map((g) => (
                <button key={g.name} onClick={() => setPrompt(g.prompt)} disabled={running}><strong>{g.name}</strong><span>{g.hint}</span></button>
              ))}
            </div>
            {mode === '2d' && <h2>Or try an idea</h2>}
          </>
        )}
        {!parent && !editing && rows.length === 0 && mode === '2d' && (
          <div className="examples">
            {EXAMPLES.map((ex) => (
              <button key={ex} onClick={() => setPrompt(ex)} disabled={running}>{ex}</button>
            ))}
          </div>
        )}

        {rows.length > 0 && (
          <ol className="timeline" aria-live="polite">
            {rows.map((r) => (
              <li key={r.id} className={r.status}>
                <span className="dot" aria-hidden />
                <div>
                  <div className="rt">{r.title}</div>
                  {r.detail && <div className="rd">{r.detail}</div>}
                  {r.list && r.list.length > 0 && <ul className="rl">{r.list.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                  {r.checks && (
                    <ul className="checks">
                      {r.checks.map((k) => (
                        <li key={k.id} className={k.ok ? 'ok' : 'fail'} title={k.detail}>
                          <b>{k.ok ? 'PASS' : 'FAIL'}</b> {k.label}{!k.ok && <span> - {k.detail}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}

        {rows.length === 0 && health && health.lessons.length > 0 && (
          <details className="memory">
            <summary>Harness memory: {health.lessons.length} lessons learned from failed playtests</summary>
            <ul>{health.lessons.map((l, i) => <li key={i}>{l.text}</li>)}</ul>
          </details>
        )}
      </section>

      <section className="right">
        <div className={`stage ${hasGame ? '' : 'empty'}`}>
          <iframe ref={frameRef} sandbox="allow-scripts" title="Game sandbox" />
          {!hasGame && <div className="placeholder">Your game appears here.<br />You will watch the bot play it before you do.</div>}
          {botLine && <div className="botbadge"><span className="pulse" /> BOT PLAYTEST: {botLine}</div>}
          {needsClick && !running && <button className="clicktoplay" onClick={focusGame}>Click to play</button>}
        </div>

        {spec && (
          <div className="speccard">
            <div className="swatches">{spec.palette.map((c) => <i key={c} style={{ background: c }} />)}</div>
            <strong>{spec.title}</strong> <span className="muted">{spec.dimension === '3d' ? '3D · ' : ''}{spec.genre}</span>
            <div className="muted">{spec.tagline}</div>
            <div className="keys">{spec.controls.map((c) => <kbd key={c.code}>{c.code.replace('Arrow', '').replace('Key', '')}: {c.action}</kbd>)}<kbd>Space: start</kbd></div>
          </div>
        )}

        {phase === 'passed' && build && !published && (
          <div className="publish">
            {!confirming ? (
              <>
                <div>Passed all {build.report.checks.length} playtest checks. It is private until you publish it.</div>
                <button className="primary" onClick={() => setConfirming(true)}>Publish to the gallery</button>
              </>
            ) : (
              <>
                <div><strong>Publish publicly?</strong> Anyone with the link will be able to play and remix this game, and your prompt will be shown with it.</div>
                <div className="row">
                  <button className="primary" onClick={publish} disabled={publishing}>{publishing ? 'Publishing...' : 'Yes, publish'}</button>
                  <button onClick={() => setConfirming(false)} disabled={publishing}>Cancel</button>
                </div>
              </>
            )}
            {publishError && <div className="banner warn">{publishError}</div>}
          </div>
        )}
        {published && (
          <div className="publish done">
            <div>Published.</div>
            <Link className="primary btn" href={`/play/${published}`}>Open the public page</Link>
          </div>
        )}
      </section>
    </div>
  );
}
