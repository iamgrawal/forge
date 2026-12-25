import { createAgent } from '../agent/workflows.js';
import { reviewTeam } from '../agent/team.js';
import { routeSkill } from '../agent/retrieval.js';

const patch = 'diff --git a/src/cart.js b/src/cart.js\n--- a/src/cart.js\n+++ b/src/cart.js\n@@ -1 +1,2 @@\n-old()\n+console.log(item)\n+update(item)';

export async function examples() {
  const text = 'banana bandana banana';
  const route = routeSkill('predict the next letter');
  const routed = await createAgent()(route.skill, text);
  routed.trace.unshift({event:'route',...route,atMs:0});
  return Promise.all([
    reviewTeam(patch),
    createAgent()('inspect',text),
    createAgent({maxSteps:1})('inspect',text),
    reviewTeam(patch,{allow:['diff','tests']}),
    routed,
    createAgent()('review',patch.replace('console.log(item)','validate(item)')),
  ]);
}
