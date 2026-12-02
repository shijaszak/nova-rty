export const metadata = { title: 'How NOVA Forge works' };

export default function How() {
  return (
    <div className="page how">
      <h1>How the harness works</h1>
      <p className="lede">Agent = model + harness. The model writes text. Everything below is what turns that text into a game that provably runs.</p>

      <h2>The loop</h2>
      <ol>
        <li><b>Guardrail.</b> The prompt passes a rule layer and a model classifier. If the classifier cannot run, nothing is built.</li>
        <li><b>Memory.</b> Lessons from earlier failed playtests are recalled and handed to the programmer agent.</li>
        <li><b>Designer agent.</b> Writes a small spec for a 3D adventure or a 2D arcade game: mechanic, controls, objective, palette. It designs original games, even when asked for a known one.</li>
        <li><b>Programmer agent + static verifier.</b> Writes one HTML file. The verifier compiles it and rejects network calls, storage, external files and sandbox escapes, and sends the problems back until it passes (3 attempts at most).</li>
        <li><b>Playtest bot.</b> Runs the game in a locked sandbox in your browser, presses the declared keys for 8 seconds and checks nine things, from runtime errors to whether a clumsy player survives the opening.</li>
        <li><b>Debugger agent.</b> If the bot fails the game, its report goes to the debugger, which patches the code and writes a one-line lesson into memory. Then the bot plays again (3 rounds at most).</li>
        <li><b>A person publishes.</b> Only a game that passed can be published, and only after you confirm. Published games can be played and remixed by anyone.</li>
      </ol>

      <h2>What each part is</h2>
      <table>
        <tbody>
          <tr><th>Tools</th><td>An action engine kit for 3D games (animated cel-shaded fighters, enemies, energy effects, arenas, HUD). Static code verifier, sandboxed game runner, playtest bot (key presses, state reads, pixel sampling), lesson store, publish store.</td></tr>
          <tr><th>Memory</th><td>Lessons distilled from failed playtests, shared across all builds. Each published game keeps its prompt, spec, playtest report and build log. Remixes keep a link to their parent.</td></tr>
          <tr><th>Loops</th><td>Write, verify, rewrite. Then play, report, fix, play again. Both are bounded.</td></tr>
          <tr><th>Guardrails</th><td>Prompt screening, original-design rule, code verifier, no-network sandbox, signed code, human confirmation to publish, a stop button.</td></tr>
        </tbody>
      </table>

      <h2>What it does not do</h2>
      <ul>
        <li>The bot tests keyboard play. Touch controls are generated but not bot-tested.</li>
        <li>The bot checks that a game runs, responds and is fair at the start. It cannot tell whether a game is fun. That is your call before you publish.</li>
        <li>The playtest runs in the builder's browser, so a published report is that browser's result.</li>
        <li>If a game still fails after three rounds, it is labelled as failed and cannot be published.</li>
      </ul>
    </div>
  );
}
