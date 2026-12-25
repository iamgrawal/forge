const encoder = new TextEncoder();
export const bytes = text => Array.from(encoder.encode(text));

export function decode(ids, vocabulary) {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(
    Uint8Array.from(ids.flatMap(id => vocabulary[id]))
  );
}

export function train(text, limit = 32) {
  const vocabulary = Array.from({ length: 256 }, (_, i) => [i]);
  const steps = [{ ids: bytes(text) }];
  for (let round = 0; round < limit; round++) {
    const current = steps.at(-1).ids;
    const pairs = new Map();
    for (let i = 1; i < current.length; i++) {
      const left = current[i - 1], right = current[i];
      const key = left + ',' + right;
      if (!pairs.has(key)) pairs.set(key, { left, right, count: 0 });
      pairs.get(key).count++;
    }
    // Map order breaks frequency ties by first occurrence.
    let best;
    for (const pair of pairs.values()) {
      if (pair.count > (best?.count ?? 1)) best = pair;
    }
    if (!best) break;
    const { left, right } = best;
    const token = vocabulary.length;
    vocabulary.push([...vocabulary[left], ...vocabulary[right]]);
    const ids = [];
    for (let i = 0; i < current.length; i++) {
      if (current[i] === left && current[i + 1] === right) {
        ids.push(token);
        i++;
      } else ids.push(current[i]);
    }
    steps.push({ ...best, token, ids });
  }
  return { vocabulary, steps };
}
