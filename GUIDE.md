# Working with Forge

Run these commands from the Forge checkout with Node 22.12 or newer. The default workflows run locally. No npm installation is needed.

## Review a patch

```sh
git diff --cached | node cli.js agent /review -
```

From another repository, replace `node cli.js` with `node /absolute/path/to/forge/cli.js`. The dash reads the patch from standard input. The first step counts files and changed lines. The next checks added lines for conflict markers, debug output and trailing whitespace. A successful run means both steps completed. Inspect the findings before merging. File numbers follow the order of Git file headers. Use a conventional unified text patch up to 65,536 UTF-16 units. Binary changes and merge diffs are outside this check.

## Build a skill

```sh
node cli.js skill examples/size.json "banana bandana banana"
node cli.js agent /inspect "banana bandana banana"
```

The [size skill](examples/size.json) runs count and tokens on the same input. The result is 21 code points and seven learned token IDs. The built-in inspect skill also predicts a next character. The character model needs an earlier occurrence of the last character with a successor.

A skill file names a workflow and lists up to five distinct steps. Available names are `count`, `tokens`, `predict`, `diff` and `checks`. The first three use samples up to 128 UTF-16 units. The character model allows up to 32 distinct code points. Forge reads only the skill file you explicitly supply. JSON steps cannot execute shell commands.

## Inspect a run

```sh
node cli.js agent /inspect "banana bandana banana" --record
```

Copy the trace ID from standard error into these commands.

```sh
node cli.js replay TRACE_ID
node cli.js replay TRACE_ID --html > trace.html
```

Open the HTML file in a browser. Expand each event to see tool selection, verified output or a stop reason. The bars measure elapsed time between events. Replay reads the saved results without executing the tools. Trace files include tool outputs and any final model response. Treat them as private project data.

## Connect a model

The default endpoint is a loopback Chat Completions service. Set FORGE_MODEL to the name of a locally installed model capable of following JSON instructions. Start the service separately. For example, with an Ollama server and a model already installed, run the following.

```sh
FORGE_MODEL=your-local-model node cli.js ask "Count the code points, then report the answer" "A🌍"
```

For a hosted compatible service, set FORGE_BASE_URL to its HTTPS API root ending in /v1 and supply FORGE_API_KEY through the environment. Forge appends /chat/completions. Only configure a service you trust. The ask command sends the task, sample, allowed tool names, observations and any explicitly requested memory to that service. The bundled tiny GPT serves the separate complete command.

The provider returns a single JSON object per turn, either `{"tool":"count"}` or `{"answer":"2 code points"}`. Forge keeps the input fixed and accepts only known, permitted tools. Each tool may run once. The default budget is five calls and one final answer turn. Provider requests time out after 30 seconds each. Malformed JSON, repeated calls and oversized results stop the run. A model’s final text is unverified.

## Remember a project preference

```sh
node cli.js remember "Review patches with a short summary first"
node cli.js recall "review patches"
FORGE_MODEL=your-local-model node cli.js ask "Review this patch" - --memory < sample.diff
node cli.js forget "Review patches with a short summary first"
```

Memory is opt-in. The CLI stores notes and recorded runs under ~/.forge/ in a directory keyed by the absolute current working directory. Run commands from the same directory to use the same notes. Recall without a query lists all notes. With a query it selects up to three matching notes by word overlap. Use --memory for local retrieval or --semantic for an explicitly configured embedding service. Storage is local plaintext. Avoid secrets.

## Add JavaScript tools and hooks

```js
import { createAgent } from './src/index.js';

const execute = createAgent({
  registry: {
    lines: text => text.split('\n').length,
    summary: (text, previous) => ({ lines: previous[0].result, bytes: Buffer.byteLength(text) }),
  },
  workflows: { describe: ['lines', 'summary'] },
  before: ({ tool }) => ['lines', 'summary'].includes(tool),
  after: ({ result }) => result !== null,
  maxSteps: 2,
});

console.log(await execute('/describe', 'first\nsecond', { allow: ['lines', 'summary'] }));
```

Tool implementations are trusted JavaScript. They receive the input and a copy of previous results. The permission hook runs before a tool. The verification hook can reject a result before it enters the next turn. Returning false stops the workflow. A hook cannot undo side effects. Use read-only tools and narrow the allow list when connecting models.

## Expose Forge to an MCP client

Use the absolute path to cli.js in the client's stdio server configuration.

```json
{
  "mcpServers": {
    "forge": {
      "command": "node",
      "args": ["/absolute/path/to/forge/cli.js", "mcp"]
    }
  }
}
```

The local server supports MCP 2025-06-18 initialization, ping, tools/list and tools/call. Its six tools are inspect, review, team, tokens, predict and count. Each takes one text string. It exposes no filesystem, memory, shell or provider access. The server communicates over newline-delimited JSON on standard input and output.

## Measure a change

```sh
npm test
npm run bench
node cli.js bench --compare
```

The original six cases check one-call routing. Compare runs four fixed multi-step workflows with a tool budget of one and then five. Each workflow needs two or three calls, so the expected scores are 0/4 and 4/4. This tests enforcement of the budget and the expected outputs. Timing depends on the machine. These small fixtures cannot predict accuracy on unseen tasks.

## Review a repository

From the root of the repository you want to review, use the absolute path to Forge.

```sh
node /path/to/forge/cli.js review --staged --record
node /path/to/forge/cli.js review --check
git diff --no-ext-diff --no-textconv | node /path/to/forge/cli.js team -
```

The first run reads staged changes. The second reads tracked working changes and returns exit status 1 for flagged lines. The third accepts a patch directly. These commands leave the index and working files untouched. The optional [pre-commit example](examples/forge-pre-commit) uses FORGE_CLI to locate the trusted checkout. It is not installed automatically.

Each run starts three independent, bounded agents. The inventory agent measures changes. The reviewer flags added conflict markers, debug output and trailing whitespace. The coverage agent counts changed test filenames. A coordinator merges the reports and preserves successful results if another agent stops. The agents use deterministic tools. They do not establish that tests pass, and debug output can be intentional. Review findings before adopting a blocking hook.

Use `reviewTeam(patch, { allow: ['diff', 'checks'] })` to see the partial report when tests are denied. The JavaScript API also accepts before and after hooks and a custom agents object mapping specialist names to tool registries. Each registry is isolated. Async tasks can overlap within one JavaScript process.

## Connect a coding agent

From the Forge checkout choose the client you use. These commands persist client settings. Use a trusted absolute path.

```sh
codex mcp add forge -- node "$PWD/cli.js" mcp
claude mcp add --transport stdio --scope local forge -- node "$PWD/cli.js" mcp
```

Claude's local scope applies to the directory in which the command runs. To use it in another project run that command there with the absolute Forge path. See the [Codex MCP guide](https://developers.openai.com/codex/mcp) and [Claude Code MCP guide](https://code.claude.com/docs/en/mcp).

Use the [review skill](examples/forge-review/SKILL.md) as an instruction file for the client. Ask it to send the selected patch to the team tool and verify the findings against the surrounding code. The host client chooses which text to supply. The MCP server has no repository-reading tool.

## Route tasks and retrieve context

```sh
node cli.js route "which letter follows"
node cli.js auto "guess the next character" "banana"
node cli.js remember "Login requires a second factor"
node cli.js recall "authentication"
node cli.js context "tokenization"
```

Route prints candidate scores. Auto uses the best match and stops on weak evidence, close scores or recognized negation. Explicit slash commands override ranking. The offline ranker expands a small developer vocabulary, splits identifiers and weights terms by inverse document frequency. Similarity is a ranking signal, not a calibrated probability. Unknown language and word order can produce poor matches.

Context searches supported source and Markdown files in the Git index. It returns up to six ranked source lines with paths and line numbers. It skips very long lines, untracked files and unstaged edits. Narrow the search if Git returns more than 2 MiB. Use `ask --context` by placing the flag after the task and sample to send matches to the configured chat model. Source lines can contain confidential material. Inspect them locally before enabling this option.

## Semantic memory

```sh
FORGE_EMBED_MODEL=your-embedding-model node cli.js semantic "authentication"
```

The default embedding root is http://127.0.0.1:11434/v1. To use a trusted compatible service set FORGE_EMBED_URL and optionally FORGE_EMBED_KEY. Semantic sends the query and all project notes in one batch to /embeddings, validates the returned vectors and ranks by cosine similarity. The limit is 256 notes. The three best positive matches are returned. The explicit `ask --semantic` option sends those matches on to the chat model. The ordinary recall command never contacts a service. The test suite uses known fixture vectors to check ordering, similarity and validation.

## Observatory

```sh
node cli.js agent /inspect "banana bandana banana" --record
node cli.js observe > observatory.html
node cli.js observe --demo > demo.html
```

Open either HTML file directly. The first contains the latest 50 saved traces from this working directory, including their outputs. Keep it private. The second uses six built-in workloads. All timing values come from individual executions. The two deliberate failures test a one-call budget and a denied tool. Selecting a row stops automatic playback and exposes the event payload. Filter by completion state or replay a sequence without re-executing the tools.
