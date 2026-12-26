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
        detail: 'The tokenizer gave repeated pieces a shared number. Here’s the same message in numbers. ' + ids.join(', '),
        verified: decode(ids, vocabulary) === text,
        check: 'I swapped each number back for its piece of text. Every letter and space came back in the right order.',
      };
    },
  },
  predict: {
    examples: ['predict the next letter', 'what comes after', 'guess a character', 'which letter follows', 'forecast'],
    run(text) {
      const { tokens, totals, probabilities } = bigram(text);
      const i = tokens.indexOf(Array.from(text).at(-1));
      if (!totals[i]) throw new RangeError('I haven’t seen anything follow that last character. Try “banana”. There are two earlier examples of what comes after “a”.');
      const row = probabilities[i];
      const p = Math.max(...row);
      const winner = tokens[row.indexOf(p)];
      return {
        value: winner,
        answer: '“' + tokens[i] + '” → “' + winner + '” · ' + (100 * p).toFixed(1) + '%',
        detail: 'The last character is “' + tokens[i] + '”. I found ' + totals[i] + (totals[i] === 1 ? ' earlier example' : ' earlier examples') + ' of what follows it. When two answers tie, I use the one I saw first.',
        verified: Math.abs(row.reduce((sum, n) => sum + n) - 1) < 1e-10,
        check: 'All the possible endings add up to 100%. That checks the arithmetic. We still don’t know which letter you’ll type next.',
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
        detail: 'I counted the individual symbols the computer stores, including spaces. Each is called a code point. Some emoji combine several of them.',
        verified: text.match(/./gsu).length === length,
        check: 'I counted the text a second way and got the same total.',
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
    return commands.includes(name) ? { name, detail: 'You named the tool directly, so there’s no need to guess which one you meant.' } : null;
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
    detail: 'I compared your words with examples for each tool. A higher score means the wording is a closer match. ' + commands.map((c, i) => c + ' ' + scores[i].toFixed(2)).join(' · '),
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
  record(prompt.trim(), 'The request tells me what to do. The sample gives me the text to work with. You can change either one.');
  const decision = route(prompt.trim());
  if (!decision) return stop('I couldn’t tell which tool you wanted. Try “count characters” or use /count.');
  const { name, detail } = decision;
  record('Choose /' + name, detail);
  if (!toolsAllowed) return stop('You switched tools off, so I stopped here. Switch them back on to see the next step.');
  record('Permission granted', 'You’ve allowed me to use one tool. I’ll run it once, on this device.');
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
