#!/usr/bin/env node
import { run, benchmark, complete } from './src/index.js';

const [command, ...args] = process.argv.slice(2);
const usage = `Forge · local AI experiments

  forge run "Compress these repeated bytes" "banana bandana banana"
  forge run /predict banana
  forge run /count "A🌍"
  forge complete "cats like to" [temperature]
  forge bench`;

try {
  if (!command || command === '--help') {
    console.log(usage);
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
  if (!(error instanceof RangeError)) throw error;
  console.error(error.message);
  process.exitCode = 2;
}
