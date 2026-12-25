import { spawnSync } from 'node:child_process';
import { retrieve, searchPatterns } from './agent/retrieval.js';

function git(args, maxBuffer, noMatches = false) {
  const proc = spawnSync('git', ['--no-pager','-c','core.fsmonitor=false', ...args], {
    encoding:'utf8', timeout:10000, maxBuffer, stdio:['ignore','pipe','pipe'],
  });
  if (proc.error?.code === 'ENOBUFS') throw new RangeError('Git output too large. Narrow the changes or search.');
  if (proc.error) throw proc.error;
  if (noMatches && proc.status === 1 && !proc.stderr) return '';
  if (proc.status !== 0) throw new RangeError('Git failed. Run this command in a readable Git repository.');
  return proc.stdout;
}

export function readPatch(staged = false) {
  const patch = git(['diff','--no-ext-diff','--no-textconv','--no-color','--ignore-submodules=all',
    '--no-renames', ...(staged ? ['--cached'] : []), '--'], 65536);
  if (!patch.trim()) throw new RangeError('No tracked changes in the selected diff.');
  return patch;
}

export function context(query) {
  if (!query || query.length > 250) throw new RangeError('Use a query up to 250 characters.');
  const patterns = searchPatterns(query).filter(t => t.length >= 2);
  if (!patterns.length) return [];
  const paths = ['*.js','*.mjs','*.jsx','*.ts','*.tsx','*.py','*.go','*.rs','*.java','*.rb','*.md','*.css','*.swift'];
  const lines = git(['grep','--cached','--no-color','-I','-n','-z','-i','-F','-m','8',
    ...patterns.flatMap(t => ['-e',t]), '--', ...paths], 2 ** 21, true);
  const snippets = [];
  for (const match of lines.matchAll(/([^\0]+)\0(\d+)\0([^\n]*)\n/g)) {
    const [,path,line,code] = match;
    if (code.length <= 400 && !/(^|\/)(node_modules|vendor|dist)\//.test(path)) {
      snippets.push({path, line:Number(line), code});
    }
  }
  return retrieve(query, snippets.map(s => s.code), {limit:6, budget:1600})
    .map(({index,score}) => ({...snippets[index],score}));
}
