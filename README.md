# Forge

A small, dependency-free JavaScript toolkit for studying how a model predicts a word and how an agent picks a tool. Run it locally, inspect every calculation, or [watch the experiments in CodeLab](https://iamgrawal.netlify.app/codelab/).

## Forge 0.3

[Open Observatory](https://iamgrawal.netlify.app/codelab/observatory/) · [Run a review](GUIDE.md#review-a-repository) · [Use Forge with a coding agent](GUIDE.md#connect-a-coding-agent)

Inspect real Git changes with three local specialists. Look up source lines, retrieve relevant project notes and route plain-language requests to a skill. Export up to 50 recorded runs as one interactive HTML file.

```sh
node cli.js auto "compress repeated bytes" "banana bandana banana" --record
node cli.js context "tokenization"
node cli.js observe > observatory.html
```

Open observatory.html locally. The [public dashboard](https://iamgrawal.netlify.app/codelab/observatory/) runs six fixed examples in the browser. Your local records stay on your machine.

## Core tools

[Developer guide](GUIDE.md) · [Workflow engine](src/agent/workflows.js) · [Example skill](examples/size.json) · [MCP server](src/mcp.js)

Run a skill locally, inspect each tool result, or connect a Chat Completions model to select tools. The developer CLI adds multi-step execution, verification hooks, optional memory and offline HTML traces.

## Run locally

Use Node.js 22.12 or newer. No install, API key or external model download is needed after cloning.

```sh
git clone https://github.com/iamgrawal/forge.git
cd forge
node cli.js agent /inspect "banana bandana banana"
node cli.js run "Compress these repeated bytes" "banana bandana banana"
node cli.js complete "cats like to"
node cli.js complete "dogs like to"
npm test
npm run bench
```

The agent command combines counting, tokenization and prediction. The run command demonstrates the original single-call agent. It matches the request to a skill, checks permission, calls the tokenizer and verifies that decoding its seven IDs restores the original 21 bytes. Use `/tokens`, `/count` or `/predict` in place of the request to select a skill directly.

The completion commands use a separate trained transformer. After “cats like to”, the top word is “purr” at about 74%. The three attention values correspond to the three input words. Swap “cats” for “dogs” and “bark” takes the lead.

## Use the JavaScript API

From the checkout, run `node --input-type=module` with the following input.

```js
import { run, complete, benchmark, bigram, network } from './src/index.js';

console.log(run('/predict', 'banana').trace);
console.log(run('/count', 'hello', false)); // Block before the tool runs.
console.log(complete('birds like to', 0.7));
console.table(benchmark(true));

const net = network(bigram('banana bandana banana'));
for (let i = 0; i < 200; i++) net.step();
console.log(net.history[0], net.history.at(-1)); // About 1.650 and 0.364
```

## Read the implementation

| Experiment | Source | Interactive lesson |
| --- | --- | --- |
| Byte-pair encoding | [Merge history and decoding](src/bpe.js) | [Tokenizer](https://iamgrawal.netlify.app/codelab/#experiment) |
| Character prediction | [Counts, embeddings and gradient descent](src/predict/model.js) | [Train a network](https://iamgrawal.netlify.app/codelab/predict/) |
| Tiny GPT | [Forward pass](src/transformer/model.js), [training](src/transformer/train.js), [WebGPU projection](src/transformer/gpu.js) | [Attention and sampling](https://iamgrawal.netlify.app/codelab/transformer/) |
| Agent | [Routing, hooks, traces and benchmark](src/agent/runtime.js) | [Watch a run](https://iamgrawal.netlify.app/codelab/agent/) |

## Reproduce the checkpoint

```sh
npm run --silent train > /tmp/forge-weights.json
cmp /tmp/forge-weights.json src/transformer/weights.json
```

The seeded trainer uses 16 animal sentences, a 12-token vocabulary, four positions and 672 parameters. It trains for 900 epochs. The CLI reports a single next-token prediction. The browser can offload the output projection to WebGPU and compare it with CPU scores.

## Scope and provenance

The original CodeLab agent uses cosine similarity over example word counts. It makes at most one local tool call and has no shell or file tools. The six benchmark fixtures check routing and answer correctness on known inputs. They do not estimate open-ended task performance.

The original implementations came from [CodeLab](https://github.com/iamgrawal/portfolio/tree/a1df41d/site/codelab). Forge maintains the computational modules. The portfolio hosts the animations, articles and Netlify endpoints and pins the files it uses to a reviewed Forge commit.
