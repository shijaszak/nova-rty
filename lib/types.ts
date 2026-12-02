export const CONTROL_CODES = [
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyX',
] as const;
export type ControlCode = (typeof CONTROL_CODES)[number];

export type GameSpec = {
  title: string;
  tagline: string;
  genre: string;
  description: string;
  objective: string;
  loseCondition: string;
  controls: { code: ControlCode; action: string }[];
  entities: string[];
  palette: string[];
  originalityNote: string | null;
  dimension?: '2d' | '3d';
};

export type Check = { id: string; label: string; ok: boolean; detail: string };

export type PlaytestReport = {
  passed: boolean;
  checks: Check[];
  errors: string[];
  durationMs: number;
  finalState: unknown;
};

export type BuildStep = {
  kind: 'guardrail' | 'memory' | 'design' | 'code' | 'verify' | 'playtest' | 'fix' | 'publish';
  ok: boolean;
  summary: string;
  at: string;
};

export type Lesson = { text: string; at: string };

export type PublishedGame = {
  id: string;
  createdAt: string;
  prompt: string;
  spec: GameSpec;
  code: string;
  parentId: string | null;
  playtest: PlaytestReport;
  steps: BuildStep[];
  model: string;
};

export type GameMeta = {
  id: string;
  createdAt: string;
  title: string;
  tagline: string;
  genre: string;
  parentId: string | null;
  palette: string[];
  dimension?: '2d' | '3d';
};
