import { createInterface } from 'node:readline';
import { createAgent } from './agent/workflows.js';
import { reviewTeam } from './agent/team.js';
import pkg from '../package.json' with { type: 'json' };

const execute = createAgent();
const descriptions = {
  inspect: 'Count, tokenize and predict from a short text sample. Use 1–128 characters with a repeated final character.',
  team: 'Run independent patch inventory, review and test coverage specialists on a supplied unified diff.',
  review: 'Summarize a unified Git diff and flag added conflict markers, debug output and trailing whitespace.',
  tokens: 'Train a byte-pair tokenizer on a text sample.',
  predict: 'Guess the next character from an observed pair distribution.',
  count: 'Count Unicode code points.',
};
const list = Object.entries(descriptions).map(([name, description]) => ({
  name, description, inputSchema: { type: 'object', additionalProperties: false, required: ['text'],
    properties: { text: { type: 'string', minLength: 1, maxLength: ['review','team'].includes(name) ? 65536 : 128 } } },
}));

// One local stdio session. Expose only the built-in, side-effect-free skills.
export async function serve(input = process.stdin, output = process.stdout) {
  let initialized = false;
  const send = data => output.write(JSON.stringify({ jsonrpc: '2.0', ...data }) + '\n');
  for await (const line of createInterface({ input })) {
    let request;
    try { request = JSON.parse(line); }
    catch { send({ id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
    const { id, method, params } = request ?? {};
    const error = (code, message) => send({ id: id ?? null, error: { code, message } });
    if (request?.jsonrpc !== '2.0' || typeof method !== 'string') { error(-32600, 'Invalid request'); continue; }
    if (id === undefined) continue;
    const reply = result => send({ id, result });
    if (method === 'initialize') {
      initialized = true;
      reply({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'forge', version: pkg.version } });
    } else if (method === 'ping') reply({});
    else if (!initialized) error(-32002, 'Initialize first');
    else if (method === 'tools/list') reply({ tools: list });
    else if (method === 'tools/call') {
      const skill = list.find(item => item.name === params?.name);
      const args = params?.arguments;
      if (!skill || typeof args?.text !== 'string' || !args.text || Object.keys(args).length !== 1 ||
          args.text.length > skill.inputSchema.properties.text.maxLength) {
        error(-32602, 'Invalid tool or text'); continue;
      }
      const result = skill.name === 'team' ? await reviewTeam(args.text) : await execute(skill.name, args.text);
      reply({ isError: !result.ok, content: [{ type: 'text', text: JSON.stringify(result.answer) }] });
    } else error(-32601, 'Method not found');
  }
}
