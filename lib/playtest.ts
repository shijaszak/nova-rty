// The playtest bot. It actually plays the generated game inside the sandbox:
// boots it, starts a run, mashes the declared controls, watches state and pixels,
// and reports what really happened. Its report is what drives the fix loop.

import type { Check, GameSpec, PlaytestReport } from './types.ts';

const KEYS: Record<string, { key: string; keyCode: number }> = {
  ArrowLeft: { key: 'ArrowLeft', keyCode: 37 },
  ArrowUp: { key: 'ArrowUp', keyCode: 38 },
  ArrowRight: { key: 'ArrowRight', keyCode: 39 },
  ArrowDown: { key: 'ArrowDown', keyCode: 40 },
  Space: { key: ' ', keyCode: 32 },
  Enter: { key: 'Enter', keyCode: 13 },
  KeyW: { key: 'w', keyCode: 87 },
  KeyA: { key: 'a', keyCode: 65 },
  KeyS: { key: 's', keyCode: 83 },
  KeyD: { key: 'd', keyCode: 68 },
  KeyZ: { key: 'z', keyCode: 90 },
  KeyX: { key: 'x', keyCode: 88 },
};

type Tick = {
  frames: number;
  canvas: { colors: number; hash: number; w: number; h: number } | null;
  state: { status?: unknown; score?: unknown; inputs?: unknown; __error?: string } | null;
};

const STATUSES = ['menu', 'playing', 'won', 'lost'];
const MIN_SURVIVE_MS = 2500;
const PLAY_MS = 8000;

export async function runPlaytest(
  iframe: HTMLIFrameElement,
  srcdoc: string,
  spec: GameSpec,
  opts: { signal?: AbortSignal; onProgress?: (msg: string) => void } = {},
): Promise<PlaytestReport> {
  const t0 = performance.now();
  const errors: string[] = [];
  const pending = new Map<number, (t: Tick) => void>();
  let ready: (() => void) | null = null;
  let pollId = 0;
  const say = (m: string) => opts.onProgress?.(m);

  const onMessage = (e: MessageEvent) => {
    if (e.source !== iframe.contentWindow) return;
    const m = e.data;
    if (!m || !m.__probe) return;
    if (m.type === 'ready') ready?.();
    else if (m.type === 'error') {
      const line = m.line ? ` (line ${m.line})` : '';
      const text = `${String(m.message).slice(0, 300)}${line}`;
      if (errors.length < 8 && !errors.includes(text)) errors.push(text);
    } else if (m.type === 'tick') {
      pending.get(m.id)?.(m as Tick);
      pending.delete(m.id);
    }
  };
  window.addEventListener('message', onMessage);

  const sleep = (ms: number) =>
    new Promise<void>((res, rej) => {
      if (opts.signal?.aborted) return rej(new DOMException('Stopped', 'AbortError'));
      const id = setTimeout(res, ms);
      opts.signal?.addEventListener('abort', () => { clearTimeout(id); rej(new DOMException('Stopped', 'AbortError')); }, { once: true });
    });
  const post = (m: Record<string, unknown>) => iframe.contentWindow?.postMessage({ __bot: true, ...m }, '*');
  const poll = () =>
    new Promise<Tick | null>((res) => {
      const id = ++pollId;
      const timer = setTimeout(() => { pending.delete(id); res(null); }, 1200);
      pending.set(id, (t) => { clearTimeout(timer); res(t); });
      post({ type: 'poll', id });
    });
  const key = (code: string, down: boolean) => post({ type: 'key', down, code, ...KEYS[code] });
  const tap = async (code: string, ms = 90) => { key(code, true); await sleep(ms); key(code, false); };
  const status = (t: Tick | null) => (t?.state && typeof t.state.status === 'string' ? t.state.status : null);

  const checks: Check[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string) => checks.push({ id, label, ok, detail });
  let last: Tick | null = null;

  try {
    // 1. Boot
    say('Booting the game in the sandbox');
    const loaded = new Promise<boolean>((res) => {
      ready = () => res(true);
      setTimeout(() => res(false), 6000);
    });
    iframe.srcdoc = srcdoc;
    const didLoad = await loaded;
    await sleep(900);
    const boot = await poll();
    last = boot;
    add('boots', 'Loads in the sandbox', didLoad && boot !== null, didLoad && boot ? 'Page loaded and the probe answered.' : 'The page never finished loading or stopped responding.');
    if (!boot) throw new Error('boot');

    add('renders', 'Draws to the canvas', !!boot.canvas && boot.canvas.colors >= 2,
      boot.canvas ? `${boot.canvas.colors} distinct colours sampled on a ${boot.canvas.w}x${boot.canvas.h} canvas.` : 'No readable 2D canvas was found.');

    const st = boot.state;
    const contractOk = !!st && !st.__error && STATUSES.includes(String(st.status)) && typeof st.score === 'number' && Number.isFinite(st.score) && typeof st.inputs === 'number';
    add('contract', 'Exposes its state (window.__game)', contractOk,
      contractOk ? `getState() returned ${JSON.stringify(st)}.` : `getState() returned ${JSON.stringify(st)}; expected {status, score, inputs}.`);
    add('menu', 'Opens on a menu', status(boot) === 'menu', `Status at boot was "${status(boot)}".`);

    // 2. Start
    say('Pressing Space to start');
    await tap('Space');
    await sleep(350);
    let t = await poll();
    let startedBy = 'Space';
    if (status(t) !== 'playing') {
      post({ type: 'call', fn: 'start' });
      await sleep(350);
      t = await poll();
      startedBy = '__game.start()';
    }
    last = t ?? last;
    const started = status(t) === 'playing';
    add('starts', 'Starts when you press Space', started && startedBy === 'Space',
      started ? (startedBy === 'Space' ? 'Space moved the game from menu to playing.' : 'Space did nothing; only the start() function worked.') : `Could not start a run. Status stayed "${status(t)}".`);

    // 3. Play: mash the declared controls like a clumsy human.
    const codes = spec.controls.map((c) => c.code).filter((c) => KEYS[c]);
    const framesAtStart = t?.frames ?? 0;
    const hashes = new Set<number>();
    const scores = new Set<number>();
    let maxInputs = 0;
    let firstEndMs: number | null = null;
    let endStatus: string | null = null;
    let restartTried = false;
    let restartOk = false;
    let lostPolls = 0;
    let runStart = performance.now();
    const playStart = performance.now();
    let held: string | null = null;
    let nextPoll = 0;
    say(`Playing for ${PLAY_MS / 1000}s with ${codes.join(', ')}`);
    while (started && performance.now() - playStart < PLAY_MS) {
      if (held) { key(held, false); held = null; }
      if (codes.length && Math.random() < 0.8) {
        held = codes[Math.floor(Math.random() * codes.length)];
        key(held, true);
      }
      await sleep(70 + Math.random() * 180);
      if (performance.now() >= nextPoll) {
        nextPoll = performance.now() + 220;
        const p = await poll();
        if (!p) continue;
        last = p;
        if (p.canvas) hashes.add(p.canvas.hash);
        if (p.state && typeof p.state.score === 'number') scores.add(p.state.score);
        if (p.state && typeof p.state.inputs === 'number') maxInputs = Math.max(maxInputs, p.state.inputs);
        const s = status(p);
        if (s === 'lost' || s === 'won') {
          lostPolls++;
          if (firstEndMs === null) { firstEndMs = performance.now() - runStart; endStatus = s; }
          if (held) { key(held, false); held = null; }
          await sleep(500);
          restartTried = true;
          await tap('Space');
          await sleep(350);
          const again = await poll();
          if (status(again) === 'playing') { restartOk = true; runStart = performance.now(); }
          else { post({ type: 'call', fn: 'start' }); await sleep(200); runStart = performance.now(); }
        }
      }
    }
    if (held) key(held, false);
    const endTick = (await poll()) ?? last;
    last = endTick;
    const frames = (endTick?.frames ?? 0) - framesAtStart;

    add('animates', 'Keeps animating', frames > 60 && hashes.size >= 3,
      `${frames} frames in ${(PLAY_MS / 1000).toFixed(0)}s of play, ${hashes.size} different screen states seen.`);
    add('input', 'Responds to the controls', maxInputs >= 3,
      `The bot pressed ${codes.join(', ') || 'nothing'}; the game registered ${maxInputs} inputs.`);
    const fair = firstEndMs === null || firstEndMs >= MIN_SURVIVE_MS;
    add('fair', 'A clumsy player survives the opening', fair,
      firstEndMs === null ? `Random key-mashing survived the full ${PLAY_MS / 1000}s.` : `First run ended ("${endStatus}") after ${(firstEndMs / 1000).toFixed(1)}s of random play (minimum ${MIN_SURVIVE_MS / 1000}s).`);
    if (restartTried) {
      add('restart', 'Restarts after a run ends', restartOk, restartOk ? 'Space started a new run from the end screen.' : 'Space did not start a new run from the end screen.');
    }

    // 4. Reset
    post({ type: 'call', fn: 'reset' });
    await sleep(300);
    const r = await poll();
    last = r ?? last;
    const resetOk = status(r) === 'menu' && r?.state?.score === 0;
    add('reset', 'reset() returns to the menu', resetOk, `After reset(): ${JSON.stringify(r?.state ?? null)}.`);
    void lostPolls;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      window.removeEventListener('message', onMessage);
      throw err;
    }
  }

  await new Promise((r) => setTimeout(r, 150));
  add('errors', 'No runtime errors', errors.length === 0, errors.length ? errors.join(' | ') : 'No JavaScript errors were thrown during the session.');
  window.removeEventListener('message', onMessage);
  return {
    passed: checks.every((c) => c.ok),
    checks,
    errors,
    durationMs: Math.round(performance.now() - t0),
    finalState: last?.state ?? null,
  };
}

/** Plain-text failure report for the fixer agent. Only what the bot actually observed. */
export function failureText(report: PlaytestReport): string {
  const failed = report.checks.filter((c) => !c.ok).map((c) => `- ${c.label}: ${c.detail}`);
  const passed = report.checks.filter((c) => c.ok).map((c) => c.label);
  return `${failed.join('\n')}\n\nChecks that passed (do not break them): ${passed.join(', ') || 'none'}.\nFinal state seen by the bot: ${JSON.stringify(report.finalState)}`;
}
