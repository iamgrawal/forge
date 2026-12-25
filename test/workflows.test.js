import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createAgent, chatProvider } from '@iamgrawal/forge';
import { compare } from '../src/agent/eval.js';

test('workflows obey permissions, hooks and step limits', async () => {
  const events = [];
  const run = createAgent({
    before: ({tool}) => { events.push(tool); return tool !== 'tokens'; },
    after: ({tool}) => { events.push('verified ' + tool); },
  });
  assert.equal((await run('/inspect', 'banana')).ok, false);
  assert.deepEqual(events, ['count', 'verified count', 'tokens']);
  assert.equal((await run('/count', 'abc', {allow:[]})).ok, false);
  assert.equal(events.length, 3);
  const failed = await createAgent({ after: () => false })('/count','ok');
  assert.equal(failed.ok, false);
  const rows = await compare();
  assert.equal(rows.length, 8);
  assert.ok(rows.every(row => row.passed === (row.maxSteps === 5)));
});

test('custom skills and model-selected calls share the same execution limits', async () => {
  const registry = { uppercase: value => value.toUpperCase() };
  const run = createAgent({registry, workflows: {format: ['uppercase']}});
  assert.deepEqual((await run('/format','hi')).answer, [{tool:'uppercase',result:'HI'}]);
  for (const tool of ['constructor', '__proto__', null, 'unknown']) {
    const blocked = await createAgent({provider: () => ({tool})})('pick','abc');
    assert.equal(blocked.ok, false);
  }
  const repeated = await createAgent({provider: () => ({tool:'count'})})('length','abc');
  assert.match(repeated.answer, /Repeated/);
  assert.equal(repeated.trace.filter(e => e.event === 'result').length, 1);
});

test('review tracks Git hunk line numbers and skips removed lines', async () => {
  const patch = 'diff --git a/a b/a\n@@ -3,2 +6,2 @@\n-console.log(1)\n context\n+debugger; \n';
  const result = await createAgent()('/review', patch);
  assert.deepEqual(result.answer[0].result, {files:1, added:1, removed:1});
  assert.deepEqual(result.answer[1].result, [
    {file:1,line:7,issue:'debug output'}, {file:1,line:7,issue:'trailing whitespace'},
  ]);
  assert.equal((await createAgent()('/review','plain text')).ok, false);
});

test('chat endpoint receives observations and rejects malformed model output', async t => {
  const requests = [];
  const actions = ['{"tool":"count"}','{"answer":"3 characters"}','oops'];
  const server = createServer(async (req,res) => {
    let data = '';
    for await (const chunk of req) data += chunk;
    requests.push([req.url, req.headers.authorization, JSON.parse(JSON.parse(data).messages[1].content)]);
    res.end(JSON.stringify({choices:[{message:{content: actions.shift()}}]}));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const provider = chatProvider({baseURL:'http://127.0.0.1:' + server.address().port + '/v1',model:'fixture',apiKey:'test'});
  const run = createAgent({provider});
  const result = await run('measure','abc');
  assert.equal(result.answer, '3 characters');
  assert.deepEqual(requests[0].slice(0,2), ['/v1/chat/completions','Bearer test']);
  assert.deepEqual(requests[1][2].observations,[{tool:'count',result:'3 code points'}]);
  assert.equal((await run('measure','abc')).ok, false);
  assert.throws(() => chatProvider({baseURL:'http://example.org', model:'fixture'}));
});

test('MCP stdio initialization, discovery, invocation and errors', () => {
  const messages = [
    {id:1, method:'initialize',params:{protocolVersion:'2025-06-18'}},
    {method:'notifications/initialized'},
    {id:2, method:'tools/list'},
    {id:3, method:'tools/call',params:{name:'count',arguments:{text:'hi'}}},
    {id:4, method:'tools/call',params:{name:'constructor',arguments:{text:'hi'}}},
  ];
  const input = messages.map(m => JSON.stringify({jsonrpc:'2.0',...m})).join('\n');
  const proc = spawnSync(process.execPath,['cli.js','mcp'],{input,encoding:'utf8'});
  assert.equal(proc.status,0);
  const [init,list,call,error] = proc.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.ok(init.result.capabilities.tools);
  assert.equal(list.result.tools.length,6);
  assert.match(call.result.content[0].text,/2 code points/);
  assert.equal(error.error.code,-32602);
});

test('CLI isolates memory by working directory and replays saved traces', t => {
  const home = mkdtempSync(join(tmpdir(), 'forge-test-'));
  t.after(() => rmSync(home, {recursive:true,force:true}));
  const cli = (...args) => spawnSync(process.execPath,[join(process.cwd(),'cli.js'),...args], {
    encoding:'utf8',env:{...process.env,HOME:home},cwd:home,
  });
  cli('remember','prefer small diffs');
  assert.deepEqual(JSON.parse(cli('recall','diffs').stdout),['prefer small diffs']);
  assert.deepEqual(JSON.parse(cli('recall','coffee').stdout),[]);
  const recorded = cli('agent','/count','hello','--record');
  const id = recorded.stderr.trim().split(' ').at(-1);
  assert.equal(cli('replay',id).stdout,recorded.stdout);
  assert.notEqual(cli('replay','../notes.json').status,0);
  assert.match(cli('replay',id,'--html').stdout,/Forge execution trace/);
  const html = cli('observe').stdout;
  const saved = JSON.parse(html.split('id="saved">')[1].split('</script>')[0]);
  assert.equal(saved.demo,false);
  assert.deepEqual(saved.runs,[{...JSON.parse(recorded.stdout),id}]);
  assert.ok(!html.includes('prefer small diffs'));
  assert.equal(cli('skill',join(process.cwd(),'examples/size.json'),'hello').status,0);
  assert.equal(cli('skill',join(process.cwd(),'package.json'),'hello').status,2);
  const other = spawnSync(process.execPath,['cli.js','recall'], {encoding:'utf8',env:{...process.env,HOME:home}});
  assert.deepEqual(JSON.parse(other.stdout),[]);
  cli('forget','prefer small diffs');
  assert.deepEqual(JSON.parse(cli('recall').stdout),[]);
});

test('offline trace viewer escapes untrusted model output', async () => {
  const {report} = await import('../src/report.js');
  const result = await createAgent({provider: () => ({answer:'<script>bad()</script>'})})('answer','text');
  const html = report(result);
  assert.ok(!html.includes('<script>'));
  assert.match(html,/&lt;script&gt;/);
});
