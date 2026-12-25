import weights from './transformer/weights.json' with { type: 'json' };
import { words, predict } from './transformer/model.js';

export { run, commands, benchmark } from './agent/runtime.js';
export { train, decode, bytes } from './bpe.js';
export { bigram, network, generate } from './predict/model.js';
export { words, predict, softmax } from './transformer/model.js';

export function complete(prompt, temperature = 1) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new RangeError('Provide a prompt.');
  const ids = prompt.trim().toLowerCase().split(/\s+/).map(word => words.indexOf(word));
  if (ids.length > weights.position.length || ids.includes(-1)) {
    throw new RangeError('Use up to four space-separated tokens from ' + words.join(', '));
  }
  if (!Number.isFinite(temperature) || temperature <= 0) throw new RangeError('Temperature must be positive.');
  const { probabilities, rows } = predict(weights, ids, temperature);
  const next = words[probabilities.indexOf(Math.max(...probabilities))];
  return { next, probabilities: Object.fromEntries(words.map((word,i) => [word, probabilities[i]])), attention: rows.at(-1).attention };
}

export { createAgent, tools, skills } from './agent/workflows.js';
export { chatProvider } from './agent/provider.js';
export { routeSkill, retrieve, semanticRecall } from './agent/retrieval.js';
export { embeddingProvider } from './agent/provider.js';
export { reviewTeam } from './agent/team.js';
