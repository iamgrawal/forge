import { commands, run } from './runtime.js';

function changes(text) {
  const added = [];
  let files = 0, removed = 0, remaining = 0, old = 0, line = 0;
  for (const row of text.split(/\r?\n/)) {
    if (row.startsWith('diff --git ')) files++;
    const header = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(row);
    if (header) {
      old = Number(header[1] ?? 1);
      line = Number(header[2]);
      remaining = Number(header[3] ?? 1);
    } else if (row.startsWith('+') && remaining) {
      added.push({ file: files || 1, line: line++, code: row.slice(1) });
      remaining--;
    } else if (row.startsWith('-') && old) {
      removed++;
      old--;
    } else if (row.startsWith(' ') && remaining && old) {
      line++;
      remaining--;
      old--;
    }
  }
  if (!added.length && !removed) throw new RangeError('Provide a unified text diff with changed lines.');
  return { files: files || 1, added, removed };
}

export const tools = {
  ...Object.fromEntries(commands.map(name => [name, text => {
    const result = run('/' + name, text);
    if (!result.passed) throw new RangeError(result.trace.at(-1).detail);
    return result.answer;
  }])),
  diff(text) {
    const { files, added, removed } = changes(text);
    return { files, added: added.length, removed };
  },
  checks(text) {
    return changes(text).added.flatMap(({ file, line, code }) => {
      const findings = [];
      if (/^(<<<<<<< |=======\s*$|>>>>>>> )/.test(code)) findings.push('conflict marker');
      if (/\bdebugger\s*;|\bconsole\.log\s*\(/.test(code)) findings.push('debug output');
      if (/[ \t]$/.test(code)) findings.push('trailing whitespace');
      return findings.map(issue => ({ file, line, issue }));
    });
  },
};

export const skills = {
  inspect: ['count', 'tokens', 'predict'],
  review: ['diff', 'checks'],
  ...Object.fromEntries(commands.map(name => [name, [name]])),
};

// A provider can choose an allowed tool by name. Inputs stay under caller control.
export function createAgent({ registry = tools, workflows = skills, provider, before, after, maxSteps = 5 } = {}) {
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 16) throw new RangeError('Use 1–16 steps.');
  return async function execute(task, text, { allow = Object.keys(registry), memory = [] } = {}) {
    if (typeof task !== 'string' || !task.trim() || task.length > 500 ||
        typeof text !== 'string' || !text || text.length > 65536) {
      throw new RangeError('Provide a task (1–500 characters) and input (1–65536 characters).');
    }
    const trace = [];
    const observations = [];
    const started = performance.now();
    const finish = (ok, answer) => ({ ok, answer, trace, elapsedMs: performance.now() - started });
    const record = (event, data) => trace.push({ event, ...data, atMs: performance.now() - started });
    if (!Array.isArray(allow) || !allow.every(t => typeof t === 'string')) throw new RangeError('Supply a list of allowed tool names.');
    const permitted = Object.keys(registry).filter(name => allow.includes(name));
    const name = task.trim().replace(/^\//, '');
    const plan = Object.hasOwn(workflows, name) ? workflows[name] : null;
    if (!plan && !provider) return finish(false, 'Unknown skill. Choose /' + Object.keys(workflows).join(', /'));
    record('start', { skill: plan ? name : 'provider', allowed: permitted });
    try {
      for (let step = 0; step <= maxSteps; step++) {
        if (plan && step === plan.length) return finish(true, observations);
        const action = plan ? { tool: plan[step] } : await provider({
          task, text, memory, tools: permitted.slice(), observations: structuredClone(observations),
        });
        if (!action || typeof action !== 'object' || Object.keys(action).length !== 1) throw new Error('Invalid provider action.');
        if (!plan && typeof action?.answer === 'string' && action.answer.trim() && !Object.hasOwn(action, 'tool')) {
          record('answer', {});
          return finish(true, action.answer);
        }
        const tool = action?.tool;
        if (step === maxSteps) throw new Error('Step budget exhausted.');
        if (typeof tool !== 'string' || !permitted.includes(tool)) throw new Error('Tool not permitted.');
        if (observations.some(o => o.tool === tool)) throw new Error('Repeated tool call stopped.');
        record('select', { tool });
        if (before && await before({ task, tool, text }) === false) throw new Error('Permission hook denied ' + tool);
        const result = await registry[tool](text, structuredClone(observations));
        const encoded = JSON.stringify(result);
        if (!encoded || encoded.length > 8192) throw new Error('Tool output is missing or exceeds the context limit.');
        if (after && await after({ tool, result }) === false) throw new Error('Verification failed for ' + tool);
        observations.push({ tool, result });
        record('result', { tool, result });
      }
    } catch (error) {
      record('stop', { reason: error.message });
      return finish(false, error.message);
    }
  };
}
