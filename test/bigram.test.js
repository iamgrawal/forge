import test from 'node:test';
import assert from 'node:assert/strict';
import { bigram, network, generate } from '../src/predict/model.js';

test('Unicode characters, terminal rows and sampling boundaries', () => {
  const { tokens, probabilities } = bigram('🌍a🌍b');
  assert.deepEqual(tokens, ['🌍', 'a', 'b']);
  assert.deepEqual(probabilities[0], [0, .5, .5]);
  assert.equal(generate(tokens, probabilities, 0, 10, () => .5), '🌍b');
  assert.equal(generate(tokens, probabilities, 0, 3, () => 0), '🌍a🌍a');
});

test('reproduce the article and check normalized outputs', () => {
  const model = bigram('banana bandana banana');
  assert.deepEqual(model.probabilities[1], [0, 0, .75, .25, 0]);
  const net = network(model);
  for (let i = 0; i < 200; i++) net.step();
  assert.equal(net.history[0].toFixed(3), '1.650');
  assert.equal(net.history[200].toFixed(3), '0.364');
  assert.ok(net.probabilities[1][2] > .7);
  for (const row of net.probabilities) assert.ok(Math.abs(row.reduce((a,b) => a+b) - 1) < 1e-10);
});

test('walkthrough uses learned scores and responds to the changed middle word', () => {
  for (const [word, expected] of [['bandana', '75.0'], ['bandit', '82.7']]) {
    const model = bigram('banana ' + word + ' banana');
    const net = network(model);
    for (let i = 0; i < 200; i++) net.step();
    const [x, y] = net.embeddings[model.tokens.indexOf('a')];
    const scores = net.weights.map(([u, v]) => Math.exp(x * u + y * v));
    const chance = scores[model.tokens.indexOf('n')] / scores.reduce((a, b) => a + b);
    assert.equal((100 * chance).toFixed(1), expected);
  }
});
