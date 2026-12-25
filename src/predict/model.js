// A token here is one Unicode code point. Rows describe the current token.
export function bigram(text) {
  const chars = Array.from(text);
  const tokens = [...new Set(chars)];
  if (chars.length < 2 || text.length > 512 || tokens.length > 32) {
    throw new RangeError('Use at least two characters, up to 512 UTF-16 units and 32 distinct characters.');
  }
  const counts = tokens.map(() => tokens.map(() => 0));
  for (let i = 1; i < chars.length; i++) {
    counts[tokens.indexOf(chars[i - 1])][tokens.indexOf(chars[i])]++;
  }
  const totals = counts.map(row => row.reduce((a, b) => a + b));
  const probabilities = counts.map((row, i) => row.map(n => n / (totals[i] || 1)));
  return { tokens, counts, totals, probabilities, pairs: chars.length - 1 };
}

export function network({ tokens, counts, totals, pairs }) {
  // Deterministic initial weights make resets and comparisons reproducible.
  const vectors = offset => tokens.map((_, i) => [
    Math.sin(i * 3 + offset) * 0.3, Math.cos(i * 7 + offset) * 0.3,
  ]);
  const embeddings = vectors(1);
  const weights = vectors(2);
  function predict() {
    return embeddings.map(([x, y]) => {
      const logits = weights.map(([a, b]) => x * a + y * b);
      const max = Math.max(...logits);
      const values = logits.map(z => Math.exp(z - max));
      const sum = values.reduce((a, b) => a + b);
      return values.map(v => v / sum);
    });
  }
  let probabilities = predict();
  function loss() {
    let total = 0;
    counts.forEach((row, i) => row.forEach((n, j) => {
      if (n) total -= n * Math.log(probabilities[i][j]);
    }));
    return total / pairs;
  }
  const history = [loss()];
  function step() {
    const gradients = tokens.map(() => [0, 0]);
    for (let i = 0; i < tokens.length; i++) {
      const input = [0, 0];
      for (let j = 0; j < tokens.length; j++) {
        const error = (totals[i] * probabilities[i][j] - counts[i][j]) / pairs;
        for (let k = 0; k < 2; k++) {
          gradients[j][k] += error * embeddings[i][k];
          input[k] += error * weights[j][k];
        }
      }
      for (let k = 0; k < 2; k++) embeddings[i][k] -= input[k];
    }
    weights.forEach((row, j) => {
      for (let k = 0; k < 2; k++) row[k] -= gradients[j][k];
    });
    probabilities = predict();
    history.push(loss());
  }
  return { embeddings, weights, history, step, get probabilities() { return probabilities; } };
}

export function generate(tokens, probabilities, start, length, random = Math.random) {
  let result = tokens[start];
  for (let n = 0; n < length; n++) {
    let draw = random();
    start = probabilities[start].findIndex(p => (draw -= p) < 0);
    if (start === -1) break;
    result += tokens[start];
  }
  return result;
}
