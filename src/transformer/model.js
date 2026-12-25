// One decoder block. Each token can read its own position and earlier ones.
export const words = ['cats', 'dogs', 'birds', 'fish', 'like', 'to', 'purr', 'bark', 'fly', 'swim', 'eat', '.'];
export const width = 8;
export const zeros = n => Array(n).fill(0);
export const dot = (x, y) => x.reduce((s, v, i) => s + v * y[i], 0);
const add = (x, y) => x.map((v, i) => v + y[i]);
const multiply = (rows, x) => rows.map(row => dot(row, x));

export function softmax(scores, temperature = 1) {
  const max = Math.max(...scores);
  const exps = scores.map(s => Math.exp((s - max) / temperature));
  const sum = exps.reduce((a, b) => a + b);
  return exps.map(x => x / sum);
}

export function forward(model, ids) {
  const vectors = ids.map((id, i) => add(model.token[id], model.position[i]));
  const keys = vectors.map(x => multiply(model.key, x));
  const values = vectors.map(x => multiply(model.value, x));
  return vectors.map((x, i) => {
    const query = multiply(model.query, x);
    const attention = softmax(keys.slice(0, i + 1).map(k => dot(query, k) / Math.sqrt(width)));
    const mix = zeros(width);
    attention.forEach((p, j) => values[j].forEach((v, k) => { mix[k] += p * v; }));
    const residual = add(x, mix);
    const hidden = multiply(model.feed, residual).map(Math.tanh);
    const state = add(residual, multiply(model.back, hidden));
    return { x, key: keys[i], value: values[i], query, attention, residual, hidden, state };
  });
}

export function predict(model, ids, temperature = 1) {
  const rows = forward(model, ids);
  const scores = multiply(model.output, rows.at(-1).state);
  return { rows, scores, probabilities: softmax(scores, temperature) };
}
