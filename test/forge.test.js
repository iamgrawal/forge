import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { complete } from '@iamgrawal/forge';

test('the bundled model responds to context and rejects unsupported prompts', () => {
  assert.equal(complete('cats like to').next, 'purr');
  assert.equal(complete('dogs like to').next, 'bark');
  for (const prompt of ['', 'hello', 'cats like to eat .']) assert.throws(() => complete(prompt), RangeError);
  assert.throws(() => complete('cats', 0), RangeError);
});

test('CLI reports verified results and failures through its exit code', () => {
  const invoke = (...args) => spawnSync(process.execPath, ['cli.js', ...args], {encoding:'utf8'});
  assert.match(invoke('run', '/tokens', 'banana bandana banana').stdout, /7 tokens/);
  assert.equal(invoke('run', '/unknown', 'hi').status, 1);
  assert.equal(invoke('complete', 'invalid').status, 2);
  assert.match(invoke('bench').stdout, /6\/6 passed/);
});
