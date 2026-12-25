// A small offline vocabulary for developer language. Preserve unknown identifiers.
const concepts = [
  'review inspect_patch patch diff changes changeset pull_request pr',
  'failure fail broken regression bug defect error crash',
  'test tests testing spec specs coverage assertions',
  'latency performance slow speed faster sluggish',
  'cache cached caching memoization',
  'database sql db storage persistence',
  'ui interface frontend layout design',
  'login authentication auth signin sign_in',
  'build compilation compile compiler',
  'documentation docs readme guide',
  'deploy deployment release ship publish',
  'tokens tokenizer tokenize token tokenization encode encoding compress compression bpe',
  'count measure size length many',
  'predict prediction forecast guess follows following next',
  'letter letters characters character codepoint codepoints',
  'inspect analyze analyse examine breakdown',
  'summary summarize brief concise short',
  'format formatting style lint linter',
  'payment payments billing invoice invoices',
];
const synonyms = new Map();
for (const group of concepts) {
  const [key, ...words] = group.split(' ');
  for (const word of words) synonyms.set(word, key);
}
const stop = new Set('a an and are can do for from how i in is it me my of on or please show that the these this to what with you'.split(' '));

export function terms(text) {
  const words = text.replaceAll('_',' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
    .replace(/pull request/g, 'pull_request').replace(/sign in/g, 'sign_in')
    .match(/[\p{L}\p{N}_]+/gu) ?? [];
  return [...new Set(words.filter(w => !stop.has(w)).map(w => synonyms.get(w) ?? w))];
}

// Sparse cosine with inverse document frequency. Keep original indices for citations.
export function rank(query, documents) {
  const docs = documents.map(terms);
  const target = terms(query);
  const freq = new Map();
  for (const doc of docs) for (const t of doc) freq.set(t, (freq.get(t) ?? 0) + 1);
  const weight = t => 1 + Math.log((1 + docs.length) / (1 + (freq.get(t) ?? 0)));
  const mass = list => list.reduce((sum,t) => sum + weight(t) ** 2, 0);
  const total = mass(target);
  return docs.map((doc,index) => {
    const matched = target.filter(t => doc.includes(t));
    return { index, matched, score: mass(matched) / (Math.sqrt(total * mass(doc)) || 1) };
  }).filter(row => row.score > 0).sort((a,b) => b.score - a.score);
}

export function retrieve(query, documents, { limit = 3, budget = 1500 } = {}) {
  const found = [];
  for (const hit of rank(query, documents)) {
    const text = documents[hit.index];
    if (found.length >= limit) break;
    if (text.length > budget || found.some(item => item.text === text)) continue;
    found.push({ ...hit, text });
    budget -= text.length;
  }
  return found;
}

const profiles = {
  review: 'review patch pull request changes diff',
  inspect: 'inspect text breakdown',
  count: 'count length characters',
  tokens: 'tokenize bytes repeated pieces',
  predict: 'predict next letter',
};

export function routeSkill(request, catalog = profiles) {
  if (typeof request !== 'string' || request.length > 500) throw new RangeError('Use a request of up to 500 characters.');
  const names = Object.keys(catalog);
  const input = request.trim();
  if (input.startsWith('/')) {
    const name = input.slice(1);
    return { skill: names.includes(name) ? name : null, reason: 'explicit', candidates: [] };
  }
  if (/\b(no|never|not|avoid|without|skip|don['’]t)\b/i.test(input)) {
    return { skill: null, reason: 'negative instruction', candidates: [] };
  }
  const candidates = rank(input, Object.values(catalog)).map(({ index, ...hit }) => ({ ...hit, skill: names[index] }));
  const [best, second] = candidates;
  if (!best || best.score < .22 || (second && best.score - second.score < .08)) {
    return { skill: null, reason: best ? 'ambiguous' : 'no match', candidates };
  }
  if (best.skill === 'count' && /\b(words?|lines?|bytes?|sentences?)\b/i.test(input)) {
    return { skill:null, reason:'unsupported counting unit', candidates };
  }
  return { skill: best.skill, reason: 'ranked', candidates };
}

export function searchPatterns(query) {
  const keys = new Set(terms(query));
  return [...new Set([...keys, ...[...synonyms].filter(([,key]) => keys.has(key)).map(([word]) => word)])];
}

export async function semanticRecall(query, notes, embed) {
  if (!notes.length) return [];
  if (!query.trim() || query.length > 500 || notes.length > 256) throw new RangeError('Use a short query and at most 256 notes.');
  const vectors = await embed([query, ...notes]);
  const dim = vectors[0]?.length;
  if (!dim || dim > 16384 || vectors.length !== notes.length+1) throw new RangeError('Invalid embedding dimensions.');
  const [target, ...rows] = vectors.map(vector => {
    if (!Array.isArray(vector) || vector.length !== dim || !vector.every(Number.isFinite)) throw new RangeError('Invalid embedding.');
    const norm = Math.hypot(...vector);
    if (!norm || !Number.isFinite(norm)) throw new RangeError('Invalid embedding norm.');
    return vector.map(n => n/norm);
  });
  return rows.map((row,i) => ({text:notes[i], score:row.reduce((sum,v,j) => sum + v*target[j],0)}))
    .filter(hit => hit.score > 0).sort((a,b) => b.score-a.score).slice(0,3).map(hit => hit.text);
}
