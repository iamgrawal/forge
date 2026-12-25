import { createAgent } from './workflows.js';

const patch = 'diff --git a/a.js b/a.js\n@@ -1 +1,2 @@\n-old()\n+console.log(1)\n+newCode()';
const cases = [
  ['inspect', 'banana bandana banana', ['count','tokens','predict'], '7 tokens'],
  ['review', patch, ['diff','checks'], 'debug output'],
  ['review', patch.replace('console.log(1)', 'ok()'), ['diff','checks'], '"result":[]'],
  ['review', patch.replace('console.log(1)', '<<<<<<< ours'), ['diff','checks'], 'conflict marker'],
];
export async function compare() {
  const rows = [];
  for (const maxSteps of [1, 5]) {
    const agent = createAgent({ maxSteps });
    for (const [task, text, expected, marker] of cases) {
      const result = await agent(task, text);
      const tools = result.trace.filter(e => e.event === 'result').map(e => e.tool);
      const passed = result.ok && tools.join() === expected.join() && JSON.stringify(result.answer).includes(marker);
      rows.push({ task, maxSteps, calls: tools.length, passed, ms: +result.elapsedMs.toFixed(3) });
    }
  }
  return rows;
}
