import test from 'node:test';
import assert from 'node:assert/strict';
import { run, benchmark } from '../src/agent/runtime.js';

test('the agent records and verifies an actual tokenizer run', () => {
  const result = run('Compress these repeated bytes', 'banana bandana banana');
  assert.equal(result.trace.length, 5);
  assert.equal(result.calls, 1);
  assert.equal(result.name, 'tokens');
  assert.equal(result.value, 7);
  assert.ok(result.passed);
  assert.equal(run('/predict', 'banana').value, 'n');
  assert.equal(run('/count', 'A🌍').value, 2);
});

test('unknown commands, unsupported requests and oversized or empty samples never reach a tool', () => {
  for (const [prompt, text] of [['/constructor', 'a'], ['/abc count', 'a'], ['xyz', 'a'], ['/count', ''], ['/count', 'x'.repeat(129)]]) {
    const result = run(prompt, text);
    assert.equal(result.calls, 0);
    assert.equal(result.passed, false);
  }
  const noEvidence = run('/predict', 'abc');
  assert.equal(noEvidence.calls, 1);
  assert.equal(noEvidence.passed, false);
});

test('six reference tasks run deterministically and all honor the permission hook', () => {
  const results = benchmark(true);
  assert.equal(results.length, 6);
  assert.deepEqual(results, benchmark(true));
  assert.ok(results.every(r => r.passed && r.calls === 1));
  assert.ok(benchmark(false).every(r => !r.passed && r.calls === 0));
});
