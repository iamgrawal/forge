// Run node train.js > weights.json to reproduce the shipped weights.
import { words, predict, zeros, width, dot } from './model.js';

// Four animals, each with three examples of its own verb and one of "eat".
const data = words.slice(0, 4).flatMap((_, animal) =>
  [6 + animal, 6 + animal, 6 + animal, 10].map(verb => [animal, 4, 5, verb, 11]));
let seed = 87;
const matrix = (rows, cols = width) => Array.from({ length: rows }, () =>
  zeros(cols).map(() => ((seed = seed * 16807 % 2147483647) / 2147483647 - 0.5) * 0.6));
const model = {
  token: matrix(words.length), position: matrix(4),
  key: matrix(width), query: matrix(width), value: matrix(width),
  feed: matrix(2 * width), back: matrix(width, 2 * width), output: matrix(words.length),
};

function accumulate(row, x, scale = 1) {
  for (let i = 0; i < row.length; i++) row[i] += x[i] * scale;
}

for (let epoch = 0; epoch < 900; epoch++) {
  const grad = {};
  for (const [key, rows] of Object.entries(model)) grad[key] = rows.map(row => zeros(row.length));
  // For y = W x, propagate Wᵀ dy to x and add dy xᵀ to the weight gradient.
  function backward(key, x, dy) {
    const dx = zeros(x.length);
    dy.forEach((v, j) => {
      accumulate(grad[key][j], x, v);
      accumulate(dx, model[key][j], v);
    });
    return dx;
  }
  for (const sentence of data) {
    for (let i = 0; i < sentence.length - 1; i++) {
      const { rows, probabilities } = predict(model, sentence.slice(0, i + 1));
      const { x, state, residual, hidden, query, attention } = rows[i];
      probabilities[sentence[i + 1]] -= 1;
      const ds = backward('output', state, probabilities);
      const dh = backward('back', hidden, ds);
      accumulate(ds, backward('feed', residual, dh.map((v, k) => v * (1 - hidden[k] ** 2))));
      const dq = zeros(width);
      const da = rows.map(row => dot(ds, row.value));
      const average = dot(da, attention);
      rows.forEach((row, j) => {
        const dk = attention[j] * (da[j] - average) / Math.sqrt(width);
        accumulate(dq, row.key, dk);
        const dx = backward('key', row.x, query.map(v => v * dk));
        accumulate(dx, backward('value', row.x, ds.map(v => v * attention[j])));
        accumulate(grad.token[sentence[j]], dx);
        accumulate(grad.position[j], dx);
      });
      accumulate(ds, backward('query', x, dq));
      accumulate(grad.token[sentence[i]], ds);
      accumulate(grad.position[i], ds);
    }
  }
  for (const [key, rows] of Object.entries(model)) {
    rows.forEach((row, i) => accumulate(row, grad[key][i], -0.2 / (4 * data.length)));
  }
}
console.log(JSON.stringify(model, (_, v) => typeof v === 'number' ? +v.toFixed(7) : v));
