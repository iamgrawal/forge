import { createAgent, tools } from './workflows.js';

function testChanges(patch) {
  const paths = patch.split('\n').filter(line => line.startsWith('+++ b/')).map(line => line.slice(6).trim());
  const tests = paths.filter(path => /(^|\/)(__tests__|tests?|spec)\/|[._-](test|spec)\.|(^|\/)test_/i.test(path));
  return { changed: paths.length, tests: tests.length, note: tests.length
    ? 'Test files changed. Run the relevant suite.' : 'No changed test file detected. Check whether coverage needs updating.' };
}

// Specialists have separate tool registries. The coordinator sees only their results.
const specialists = {
  inventory: { diff:tools.diff },
  reviewer: { checks:tools.checks },
  coverage: { tests:testChanges },
};

export async function reviewTeam(patch, { allow = ['diff','checks','tests'], before, after, agents = specialists } = {}) {
  if (typeof patch !== 'string' || !patch.trim() || patch.length > 65536) throw new RangeError('Provide a patch up to 65536 characters.');
  if (!Array.isArray(allow) || !allow.every(t => typeof t === 'string')) throw new RangeError('Specify a list of allowed tools.');
  const entries = Object.entries(agents);
  if (entries.length < 1 || entries.length > 8) throw new RangeError('Supply 1–8 specialists.');
  const start = performance.now();
  const trace = [{event:'start', skill:'team', agents:Object.keys(agents), atMs:0}];
  const results = await Promise.all(entries.map(async ([agent,registry]) => {
    const steps = Object.keys(registry);
    const run = createAgent({registry, workflows:{[agent]:steps}, before, after, maxSteps:steps.length});
    const offset = performance.now() - start;
    const result = await run(agent,patch,{allow:steps.filter(tool => allow.includes(tool))});
    for (const item of result.trace) trace.push({...item,agent,atMs:item.atMs+offset});
    return [agent,result.ok ? { ok:true, outputs:Object.fromEntries(result.answer.map(o => [o.tool,o.result])) }
      : {ok:false, error:result.answer}];
  }));
  trace.sort((a,b) => a.atMs-b.atMs);
  const reports = Object.fromEntries(results);
  const ok = results.every(([,r]) => r.ok);
  const findings = reports.reviewer?.outputs?.checks?.length;
  const decision = !ok ? 'incomplete' : findings ? 'inspect findings' : 'checks completed';
  trace.push({event:'decision',agent:'coordinator',decision,atMs:performance.now()-start});
  return { ok, answer:{decision,reports},trace,elapsedMs:performance.now()-start };
}
