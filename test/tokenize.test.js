import test from 'node:test';
import assert from 'node:assert/strict';
import { train, decode } from '../src/bpe.js';

test('ties use first occurrence, overlapping matches merge once', () => {
  assert.deepEqual(train('ababacac').steps[1].ids, [256, 256, 97, 99, 97, 99]);
  assert.deepEqual(train('aaa').steps[1].ids, [256, 97]);
  assert.equal(train('abc').steps.length, 1);
});

test('all intermediate encodings round-trip', () => {
  for (const text of ['', 'banana bandana banana', '\uFEFFनमस्ते 🌍🌍\n', 'a'.repeat(512)]) {
    const { steps, vocabulary } = train(text);
    for (const { ids } of steps) assert.equal(decode(ids, vocabulary), text);
  }
});
