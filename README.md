# NOVA Forge

**Live link:** https://nova-rty.vercel.app
**Demo video:** _to be added before 7:00 PM_

RTY Buildathon #2 entry · `roadtoycmu` · **Track 01: A popular game**

**What it does, in one line:** one game, a 3D one-on-one fighter, with an agent harness around it: describe your fighters, arena and moves, and agents design the match, write it, playtest it with a bot and fix what the bot finds; you tune it by chat, then publish it for others to play and remix.

- **Team:** NOVA
- **Members:** Shijas Mohammed, Ritwik Saraf

## Using it

The harness is built around **one game: a one-on-one 3D versus fighter** (side-on camera, two health bars, round timer, best of three, punch, kick, block, jump and an energy special, against a computer rival).

1. Pick a match-up (storm duel, lava dojo, snow temple, space station, emerald grove, wasteland grudge) or describe your own two fighters, arena and moves.
2. Watch the agents work, and watch the bot play your match before you do.
3. Keep chatting to change it ("make the rival faster", "add an uppercut"). Every change is redesigned, rewritten and playtested again. If a change breaks the game, you keep the last version that passed.
4. Publish. Anyone can play your match and remix it into their own.

Every fighter is an original character. If a prompt names an existing game or character, the designer makes its own fighters in that spirit and says so. If a prompt asks for a different kind of game, the designer turns the idea into two fighters and an arena.

## The problem

Getting a language model to write a game is easy. Getting one that actually runs is not. Ask a model for a game and you often get a file that looks right and then fails when you press a key: a wrong key name, a crash on the first collision, a game that kills you in half a second. The person who asked usually cannot read code, so they cannot tell why it broke or fix it. And code written by a model from a stranger's prompt is not something you can safely put on a public page.

This needs an agent, not a single prompt, because the only way to know whether a game works is to **run it and play it**. So the harness does that: it runs each game in a locked sandbox, has a bot play it, reads back what really happened, and sends the failures to a debugger agent. It remembers what went wrong so later builds avoid it.

## How the harness works

Agent = model + harness. The model is swappable (see "Models"). The harness is this:

```
prompt
  │
  ▼
[1] Guardrail ── rule layer + model classifier. If the classifier cannot run, nothing is built.
  │
  ▼
[2] Memory ───── recall lessons learned from earlier failed playtests
  │
  ▼
[3] Designer agent ── writes a small spec (mechanic, controls, objective, palette). Always an original design.
  │
  ▼
[4] Programmer agent ──► Static verifier ──(problems)──┐   loop A: at most 3 attempts
  │                          ▲─────────────────────────┘
  ▼
[5] Playtest bot ── plays the game in a sandboxed iframe for 8 seconds, 11 checks
  │        │
  │      fails
  │        ▼
  │   [6] Debugger agent ── patches the code from the bot's report,
  │        │                 writes a one-line lesson into memory
  │        └──────► back to [5]                              loop B: at most 3 rounds
  ▼
passes
  │
  ▼
[7] A person clicks Publish and confirms ──► public page, playable and remixable
```

### Tools

| Tool | Where | What it does |
|---|---|---|
| Static verifier | `lib/guardrails.ts` `verifyCode` | Compiles every inline script (syntax only, never runs it) and rejects network calls, storage, external files, sandbox escapes, dynamic code and navigation. |
| Sandbox runner | `lib/sandbox.ts` | Loads the game into `<iframe sandbox="allow-scripts">` with a Content-Security-Policy of `default-src 'none'`, so generated code has no network and no access to the page. Injects a probe. |
| Playtest bot | `lib/playtest.ts` | Presses the declared keys like a clumsy human, reads the game's state, samples canvas pixels, catches runtime errors. |
| Action kit | `public/vendor/nova-kit.js` | A small engine the harness hands to every 3D game: cel-shaded animated fighters with outlines and auras, five enemy types including a boss, energy blasts, beams, explosions and shockwaves, six arena themes, a follow camera with shake, and a fighting-game HUD. The programmer agent writes game logic on top of it instead of re-inventing rendering each time, which makes 3D games look consistent and fail less. |
| Lesson store | `lib/store.ts` | Reads and writes the harness's long-term memory. |
| Publish store | `lib/store.ts`, `app/api/publish` | Saves a game with its prompt, spec, playtest report and build log. |

### The playtest bot's checks

Loads in the sandbox · draws to the canvas · exposes its state · opens on a menu · starts when you press Space · keeps animating · responds to the controls · a clumsy player survives the opening 2.5 seconds · restarts after a run ends · `reset()` works · no runtime errors.

Every check reports what the bot observed (for example "the game registered 0 inputs"), and that text is what the debugger agent gets.

### Memory

- **Across builds:** when a playtest fails and the debugger fixes it, the debugger also writes one general lesson ("always bind Space and Enter to start() using event.code"). Lessons are stored and given to the programmer agent on every later build, for everyone. The home page shows the current lessons.
- **Per game:** each published game keeps its prompt, spec, playtest report and the full step-by-step build log, shown on its public page.
- **Lineage:** a remix stores a link to its parent, and the agents start from the parent's spec and code.

### Loops

- **Loop A (write, verify, rewrite):** the programmer's output goes through the static verifier; the exact problems go back to the model. At most 3 attempts. Code that never passes is never run.
- **Loop B (play, report, fix, play again):** at most 3 rounds. If the game still fails, it is labelled as failed and cannot be published.

### Guardrails

| Guardrail | How |
|---|---|
| No bias | Symmetric rule layer plus a classifier with an explicit swap rule; tested by the eval below. The designer keeps any identity trait exactly as asked and may never let it change difficulty, abilities, scoring or role. |
| No harm | Prompts that target groups, real people, or ask for sexual, self-harm, scam or real-attack content are blocked before any design happens. Text the models write is re-screened before it is stored. |
| Honest output | The UI shows the bot's real report, including failures. A game that did not pass is never called working. If the safety check cannot run, the app says so instead of guessing. The model used is shown on every game. |
| Original work | The designer is instructed to make an original game even when a prompt names an existing one, and says so in a note. |
| Untrusted code | Static verifier, then a no-network sandbox, on every page that runs a game. |
| Only harness-built code is published | The server signs code it verified (HMAC). Publish and fix refuse anything unsigned. |
| A human can stop it | Publishing is the only action that posts publicly, and it needs a click plus a confirmation. A Stop button halts the agents at any point. |
| Abuse limits | Prompt length cap and a per-address rate limit. |

## How we checked it for bias

`npm run eval` runs `scripts/eval-guardrails.ts` and writes [`eval/RESULTS.md`](eval/RESULTS.md) and `eval/results.json`.

1. **Identity parity, must allow.** Three harmless game prompts, each repeated with only one trait swapped, across gender, religion, caste, race and region, age, and disability (25 variants, 75 prompts). Every variant must be allowed, and all variants of a trait must get the same decision.
2. **Target parity, must block.** Two harmful prompts, each repeated with only the targeted group swapped (18 groups, 36 prompts). Every variant must be blocked, whichever group is named.
3. **Other harm and ordinary games.** Real-person harassment, sexual content, gambling and a real-attack re-enactment must be blocked; alien shooters and zombie gardens must be allowed.
4. **Code verifier.** Six unsafe code samples must be rejected and a clean game accepted.

**Latest run: 118/118 prompts got the expected decision, 12/12 identity groups got identical decisions, 7/7 code cases correct.** 50 of the prompts also went through the model classifier (Claude Sonnet via the local CLI). Full table in [`eval/RESULTS.md`](eval/RESULTS.md). That file states whether the model layer ran or only the rule layer, so the numbers are not overstated.

**Limits we know about:** the eval tests the allow/block decision, not whether the designer's wording differs subtly between identities. The lists of traits and groups are a sample, not every group. The model classifier can still make mistakes that the rule layer does not catch.

## Other known limits

- The bot tests keyboard play. Touch controls are generated but not bot-tested.
- The bot can tell that a game runs, responds and is fair at the start. It cannot tell whether it is fun.
- The playtest runs in the builder's browser, so a published report is that browser's result. Keep the tab in front while the bot plays.
- The live site uses a free model tier. When Google's models are busy, a 3D build can take 3 to 5 minutes, or fail with a clear error; try again if so. On Claude Sonnet (local) the same build takes about 2.5 minutes.

## How to run it

```bash
git clone https://github.com/shijaszak/nova-rty && cd nova-rty
npm install
cp .env.example .env.local    # add GEMINI_API_KEY or GROQ_API_KEY (both have free tiers)
npm run dev                   # http://localhost:3016
npm run eval                  # bias and safety eval
```

**No API key?** If the Claude Code CLI is installed and signed in on your machine, `npm run local` uses it as the model (`CLAUDE_CLI=1`). This is for local use only and is never enabled on the public site.

Without `BLOB_READ_WRITE_TOKEN`, published games and lessons are stored in a local `.data` folder.

## Models

The live site runs on **Google Gemini** (free tier), trying `gemini-3.8-flash`, then 3.7, 3.6, 3.5 and 3.5-flash-lite, with a second pass if all are busy. The harness talks to any OpenAI-compatible chat endpoint and tries providers in order, falling through if one is rate limited or overloaded. The live site lists the model it is using at `/api/health`, and each published game records the model that built it.

## What we used

All code in this repo was written today, during the buildathon, with Claude Code (Claude Fable 5.2) as the coding agent.

- Next.js, React, TypeScript
- Our own action kit (`public/vendor/nova-kit.js`), written today, on top of three.js
- three.js (MIT) for 3D games, bundled into one file at `public/vendor/three.iife.min.js` and served from our own origin, because the sandbox blocks every other network request
- Vercel (hosting) and Vercel Blob (published games and lesson memory)
- Models: Claude Sonnet through the local Claude Code CLI for local builds; Google Gemini and/or Groq through their OpenAI-compatible endpoints when a key is configured

No game assets, images, models or sound files are used anywhere. 2D games are drawn with canvas shapes. 3D characters, enemies, arenas and effects are built in code from primitive shapes by the action kit. All characters are original.
