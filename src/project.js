import { mkdirSync, renameSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const id = createHash('sha256').update(realpathSync(process.cwd())).digest('hex');
const directory = join(homedir(), '.forge', id);
function read(name, fallback) {
  try {
    return JSON.parse(readFileSync(join(directory, name), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

function save(name, value) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temp = join(directory, randomUUID());
  writeFileSync(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
  renameSync(temp, join(directory, name));
}

export function remember(note) {
  if (!note?.trim() || note.length > 500) throw new RangeError('Supply a note of 1–500 characters.');
  const notes = read('notes.json', []);
  if (!notes.includes(note)) save('notes.json', [...notes, note]);
}

export function recall(query = '') {
  const notes = read('notes.json', []);
  if (!query) return notes;
  const terms = new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu));
  return notes.map(note => ({ note, score: note.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(t => terms.has(t)).length }))
    .filter(row => row.score).sort((a,b) => b.score - a.score).slice(0,3).map(row => row.note);
}

export function forget(note) {
  save('notes.json', recall().filter(item => item !== note));
}

export function saveTrace(result) {
  const file = randomUUID() + '.json';
  save(file, result);
  return file;
}

export function replay(name) {
  if (!/^[a-f0-9-]{36}\.json$/.test(name)) throw new RangeError('Supply a recorded trace ID.');
  const trace = read(name, null);
  if (!trace) throw new RangeError('Trace not found in this project.');
  return trace;
}
