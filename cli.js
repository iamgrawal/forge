#!/usr/bin/env node
import { run, benchmark, complete, createAgent, chatProvider, tools,
  reviewTeam, routeSkill, embeddingProvider, semanticRecall } from './src/index.js';
import { context, readPatch } from './src/repository.js';
import { readFileSync } from 'node:fs';
import { remember, recall, forget, replay, saveTrace, recentTraces } from './src/project.js';
import { report } from './src/report.js';
import { serve } from './src/mcp.js';
import { compare } from './src/agent/eval.js';

const [command, ...args] = process.argv.slice(2);
const usage = `Forge · local AI experiments

  forge run "Compress these repeated bytes" "banana bandana banana"
  forge run /predict banana
  forge run /count "A🌍"
  forge complete "cats like to" [temperature]
  forge agent /inspect "banana bandana banana" [--record]
  git diff | forge agent /review -
  forge auto "task" "text" [--record]
  forge route "task"
  forge context "query"
  forge review [--staged] [--check] [--record]
  forge team - [--record]
  forge semantic "query"
  forge ask "task" "text" [--memory | --semantic] [--context] [--record]
  forge remember "note" | recall [query] | forget "note"
  forge skill examples/size.json "text" [--record]
  forge replay TRACE_ID [--html]
  forge observe [--demo] > observatory.html
  forge mcp
  forge bench [--compare]`;

function printRun(result, flags) {
  console.log(JSON.stringify(result, null, 2));
  if (flags.includes('--record')) console.error('Trace ID ' + saveTrace(result));
  if (!result.ok) process.exitCode = 1;
}

async function semantic(query) {
  const embed = embeddingProvider({ model:process.env.FORGE_EMBED_MODEL,
    baseURL:process.env.FORGE_EMBED_URL, apiKey:process.env.FORGE_EMBED_KEY });
  return semanticRecall(query, recall(), embed);
}

try {
  if (!command || command === '--help') {
    console.log(usage);
  } else if (command === 'route' && args.length === 1) {
    const choice = routeSkill(args[0]);
    console.log(JSON.stringify(choice, null, 2));
    if (!choice.skill) process.exitCode = 1;
  } else if (command === 'context' && args.length === 1) {
    console.log(JSON.stringify(context(args[0]), null, 2));
  } else if (command === 'semantic' && args.length === 1) {
    console.log(JSON.stringify(await semantic(args[0]), null, 2));
  } else if (command === 'review' || command === 'team') {
    const fromGit = command === 'review';
    if (!fromGit && args.shift() !== '-') throw new RangeError('Use forge team - with a patch on stdin.');
    if (args.some(a => !['--record','--check'].includes(a) && !(fromGit && a === '--staged'))) {
      throw new RangeError('Unsupported review option.');
    }
    const patch = fromGit ? readPatch(args.includes('--staged')) : readFileSync(0, 'utf8');
    const result = await reviewTeam(patch);
    printRun(result, args);
    if (args.includes('--check') && result.answer.decision === 'inspect findings') process.exitCode = 1;
  } else if (command === 'mcp' && !args.length) {
    await serve();
  } else if (command === 'remember' && args.length === 1) {
    remember(args[0]);
  } else if (command === 'forget' && args.length === 1) {
    forget(args[0]);
  } else if (command === 'recall' && args.length <= 1) {
    console.log(JSON.stringify(recall(args[0]), null, 2));
  } else if (command === 'observe' && (!args.length || (args.length === 1 && args[0] === '--demo'))) {
    const { dashboard } = await import('./src/dashboard.js');
    const demo = args.length === 1;
    const runs = demo ? await (await import('./src/observatory/demo.js')).examples() : recentTraces();
    console.log(dashboard(runs,demo));
  } else if (command === 'replay' && (args.length === 1 || (args.length === 2 && args[1] === '--html'))) {
    const result = replay(args[0]);
    console.log(args[1] ? report(result) : JSON.stringify(result, null, 2));
  } else if (['agent', 'ask', 'skill', 'auto'].includes(command) && args.length >= 2) {
    const [task, sample, ...flags] = args;
    if (flags.some(flag => flag !== '--record' && !(command === 'ask' && ['--memory', '--semantic', '--context'].includes(flag)))) {
      throw new RangeError('Unsupported option.');
    }
    const provider = command === 'ask' ? chatProvider({
      model: process.env.FORGE_MODEL, baseURL: process.env.FORGE_BASE_URL, apiKey: process.env.FORGE_API_KEY,
    }) : undefined;
    let workflows;
    let request = task;
    if (command === 'skill') {
      const spec = JSON.parse(readFileSync(task, 'utf8'));
      if (typeof spec?.name !== 'string' || !/^[a-z][a-z0-9-]{0,49}$/.test(spec.name) ||
          !Array.isArray(spec.steps) || !spec.steps.length || spec.steps.length > 5 ||
          new Set(spec.steps).size !== spec.steps.length ||
          !spec.steps.every(step => typeof step === 'string' && Object.hasOwn(tools, step))) {
        throw new RangeError('Expected a skill name and 1–5 unique built-in steps.');
      }
      workflows = { [spec.name]: spec.steps };
      request = spec.name;
    }
    const route = command === 'auto' ? routeSkill(task) : null;
    if (route) {
      if (!route.skill) throw new RangeError('No confident route (' + route.reason + '). Choose an explicit skill.');
      request = route.skill;
    }
    const agent = createAgent({ provider, workflows });
    const text = sample === '-' ? readFileSync(0, 'utf8') : sample;
    if (flags.includes('--memory') && flags.includes('--semantic')) throw new RangeError('Choose a single memory mode.');
    const memory = flags.includes('--semantic') ? await semantic(task) : flags.includes('--memory') ? recall(task) : [];
    if (flags.includes('--context')) {
      for (const hit of context(task)) memory.push(hit.path + ':' + hit.line + ' ' + hit.code);
    }
    const result = await agent(request, text, { memory });
    if (route) result.trace.unshift({event:'route', ...route, atMs:0});
    printRun(result, flags);
  } else if (command === 'bench' && args.length === 1 && args[0] === '--compare') {
    const rows = await compare();
    console.table(rows);
    if (rows.some(r => r.passed !== (r.maxSteps > 1))) process.exitCode = 1;
  } else if (command === 'run' && args.length === 2) {
    const result = run(...args);
    for (const [i, event] of result.trace.entries()) console.log(i + 1, event.title, '\n ', event.detail);
    if (!result.passed) process.exitCode = 1;
  } else if (command === 'complete' && [1, 2].includes(args.length)) {
    const { next, probabilities, attention } = complete(args[0], Number(args[1] ?? 1));
    console.log(next, (100 * probabilities[next]).toFixed(1) + '%');
    console.log('Attention', attention.map(p => p.toFixed(3)).join(' '));
  } else if (command === 'bench' && !args.length) {
    const rows = benchmark(true);
    console.table(rows);
    const passed = rows.filter(row => row.passed).length;
    console.log(passed + '/' + rows.length + ' passed');
    if (passed !== rows.length) process.exitCode = 1;
  } else {
    console.error(usage);
    process.exitCode = 2;
  }
} catch (error) {
  if (!(error instanceof RangeError || error instanceof SyntaxError || error.code)) throw error;
  console.error(error.message);
  process.exitCode = 2;
}
