import { train, decode } from '../bpe.js';
import { bigram } from '../predict/model.js';

const skills = {
  tokens: {
    examples: ['merge repeated pieces', 'compress these bytes', 'tokenize text', 'show token ids', 'find tokens'],
    run(text) {
      const { steps, vocabulary } = train(text);
      const { ids } = steps.at(-1);
      return {
        value: ids.length,
        answer: steps[0].ids.length + ' bytes → ' + ids.length + ' tokens',
        detail: 'The tokenizer merged repeated pairs. IDs in order are ' + ids.join(', '),
        verified: decode(ids, vocabulary) === text,
        check: 'Decoding all the IDs reproduced every character of the input.',
      };
    },
  },
  predict: {
    examples: ['predict the next letter', 'what comes after', 'guess a character', 'which letter follows', 'forecast'],
    run(text) {
      const { tokens, totals, probabilities } = bigram(text);
      const i = tokens.indexOf(Array.from(text).at(-1));
      if (!totals[i]) throw new RangeError('The last character never appeared earlier. Try ending with a repeated character.');
      const row = probabilities[i];
      const p = Math.max(...row);
      const winner = tokens[row.indexOf(p)];
      return {
        value: winner,
        answer: '“' + tokens[i] + '” → “' + winner + '” · ' + (100 * p).toFixed(1) + '%',
        detail: 'I counted what followed the last character on ' + totals[i] + ' earlier occasions. Ties use vocabulary order.',
        verified: Math.abs(row.reduce((sum, n) => sum + n) - 1) < 1e-10,
        check: 'The probabilities add up to 100%. The next character is still a guess.',
      };
    },
  },
  count: {
    examples: ['count characters', 'measure length', 'how long', 'how many letters', 'size in characters'],
    run(text) {
      const length = Array.from(text).length;
      return {
        value: length,
        answer: length + (length === 1 ? ' code point' : ' code points'),
        detail: 'I counted each Unicode code point once, including spaces. One visible symbol can contain several.',
        verified: text.match(/./gsu).length === length,
        check: 'An independent scan using a Unicode regular expression gave the same total.',
      };
    },
  },
};

export const commands = Object.keys(skills);
const words = text => text.toLowerCase().match(/[a-z]+/g) ?? [];

// Fit one word-frequency vector per skill from its example requests.
function vector(text) {
  const counts = new Map();
  for (const word of words(text)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return { counts, norm: Math.hypot(...counts.values()) };
}
const profiles = commands.map(name => vector(skills[name].examples.join(' ')));

function route(prompt) {
  if (prompt.startsWith('/')) {
    const name = prompt.slice(1).split(/\s/)[0];
    return commands.includes(name) ? { name, detail: 'An explicit command overrides the word matching model.' } : null;
  }
  const query = vector(prompt);
  const scores = profiles.map(profile => {
    let dot = 0;
    for (const [word, n] of query.counts) dot += n * (profile.counts.get(word) ?? 0);
    return dot / (query.norm * profile.norm || 1);
  });
  const best = Math.max(...scores);
  if (!best || scores.filter(n => n === best).length > 1) return null;
  return {
    name: commands[scores.indexOf(best)],
    detail: 'Word similarity scores, highest wins. ' + commands.map((c, i) => c + ' ' + scores[i].toFixed(2)).join(' · '),
  };
}

export function run(prompt, text, toolsAllowed = true) {
  const trace = [];
  function record(title, detail) {
    trace.push({ title, detail });
  }
  function stop(reason) {
    record('Stopped', reason);
    return { trace, calls: 0, passed: false };
  }
  if (typeof prompt !== 'string' || typeof text !== 'string' || !text || !prompt.trim() ||
      prompt.length > 100 || text.length > 128) return stop('Enter a request and a sample within the length limits.');
  record(prompt.trim(), 'The agent gets two inputs, a request and a separate text sample to work on.');
  const decision = route(prompt.trim());
  if (!decision) return stop('No clear skill matched. Try /tokens, /predict or /count.');
  const { name, detail } = decision;
  record('Choose /' + name, detail);
  if (!toolsAllowed) return stop('The permission hook blocked the tool before it could run. Enable tools to compare.');
  record('One call allowed', 'The permission hook checked your switch. Only the selected local tool may run.');
  let result;
  try {
    result = skills[name].run(text);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    record('Tool stopped', error.message);
    return { trace, name, calls: 1, passed: false };
  }
  record(result.answer, result.detail);
  record(result.verified ? 'Verified' : 'Check failed', result.verified ? result.check : 'The result failed its consistency check.');
  return { trace, name, calls: 1, passed: result.verified, value: result.value, answer: result.answer };
}

const tasks = [
  ['Compress repeated bytes', 'banana bandana banana', 'tokens', 7],
  ['Show tokens', 'abab', 'tokens', 2],
  ['Predict what follows', 'banana', 'predict', 'n'],
  ['Guess next', 'xyx', 'predict', 'y'],
  ['Count letters', 'hello', 'count', 5],
  ['Measure characters', 'A🌍', 'count', 2],
];

export function benchmark(allowed) {
  return tasks.map(([prompt, text, expected, value]) => {
    const result = run(prompt, text, allowed);
    const passed = result.passed && result.name === expected && result.value === value;
    return { prompt, text, expected, value, passed, actual: result.value, calls: result.calls };
  });
}
