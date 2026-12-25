import test from 'node:test';
import assert from 'node:assert/strict';
import { predict, softmax } from '../src/transformer/model.js';
import model from '../src/transformer/weights.json' with { type: 'json' };

test('trained continuations, causal mask and normalized probabilities', () => {
  assert.equal(Object.values(model).flat(2).length, 672);
  for (let animal = 0; animal < 4; animal++) {
    const { probabilities, rows } = predict(model, [animal, 4, 5]);
    assert.ok(probabilities[6 + animal] > 0.7);
    assert.deepEqual(rows, predict(model, [animal, 4, 5, 10]).rows.slice(0, 3));
    assert.ok(rows[2].attention[0] > .9);
    for (const row of [probabilities, ...rows.map(r => r.attention)]) {
      assert.ok(Math.abs(row.reduce((a, b) => a + b) - 1) < 1e-10);
    }
  }
});

test('temperature changes confidence while preserving the favorite', () => {
  const { scores } = predict(model, [0, 4, 5]);
  const cold = softmax(scores, .4);
  const warm = softmax(scores, 1.9);
  assert.ok(cold[6] > warm[6]);
  assert.equal(Math.max(...warm), warm[6]);
  assert.deepEqual(softmax([9999, 9999]), [.5, .5]);
});
