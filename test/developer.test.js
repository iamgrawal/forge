import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { reviewTeam, routeSkill, retrieve, semanticRecall, embeddingProvider } from '../src/index.js';

const patch = 'diff --git a/test/demo.js b/test/demo.js\n--- a/test/demo.js\n+++ b/test/demo.js\n@@ -1 +1 @@\n-old()\n+debugger;';

test('three independent reviews preserve partial results when a hook denies permission', async () => {
  const result = await reviewTeam(patch);
  assert.equal(result.answer.decision, 'inspect findings');
  assert.equal(result.answer.reports.coverage.outputs.tests.tests, 1);
  assert.equal(result.trace.filter(e => e.event === 'result').length,3);
  assert.ok(result.trace.every((e,i) => !i || e.atMs >= result.trace[i-1].atMs));
  const denied = await reviewTeam(patch,{before: ({tool}) => tool !== 'checks'});
  assert.equal(denied.ok,false);
  assert.equal(denied.answer.reports.inventory.ok,true);
  assert.equal(denied.answer.reports.reviewer.ok,false);
  assert.equal(denied.answer.decision,'incomplete');
});

test('route by concepts, abstain on ambiguity, unknown commands and negation', () => {
  for (const [query, name] of [
    ['measure this message','count'], ['what follows this letter','predict'], ['compress repeated bytes','tokens'],
    ['review my PR','review'], ['analyze this text','inspect'], ['/count','count'], ['never count',null], ['count words',null],
    ['unrelated request',null], ['/madeup',null], ['count and predict',null],
  ]) assert.equal(routeSkill(query).skill,name,query);
});

test('retrieve relevant notes with fixed size, deduplication and vocabulary expansion', () => {
  const notes = ['A note about design', 'Login via SSO', 'Login via SSO', 'Authentication guideline that is too long'];
  assert.deepEqual(retrieve('auth', notes, {budget:16}).map(h=>h.text), ['Login via SSO']);
  assert.deepEqual(retrieve('zzz', notes), []);
});

test('real Git index, staged and unstaged diffs, CLI check exits and no file changes', t => {
  const cwd = mkdtempSync(join(tmpdir(),'forge-repo-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const git = (...args) => execFileSync('git',args,{cwd,encoding:'utf8'});
  const cli = (...args) => spawnSync(process.execPath,[join(process.cwd(),'cli.js'),...args],{cwd,encoding:'utf8'});
  git('init','-q');
  const file = join(cwd,'session.js');
  writeFileSync(file,'function loginUser() {}\n');
  git('add','session.js');
  writeFileSync(file,'debugger;\n');
  const before = git('status','--porcelain');
  assert.equal(cli('review','--staged','--check').status,0);
  assert.equal(cli('review','--check').status,1);
  const hit = JSON.parse(cli('context','authentication').stdout)[0];
  assert.equal(hit.line,1);
  assert.equal(hit.path,'session.js');
  assert.equal(hit.code,'function loginUser() {}');
  assert.equal(git('status','--porcelain'),before);
});

test('semantic recall validates embedding shape and provider ordering', async t => {
  const server = createServer(async(req,res)=>{
    let body = '';
    for await (const part of req) body += part;
    if (req.url !== '/v1/embeddings' || JSON.parse(body).input.length !== 3) return res.writeHead(400).end();
    res.end(JSON.stringify({data:[{index:2,embedding:[1,0]}, {index:0,embedding:[2,0]}, {index:1,embedding:[0,1]}]}));
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const embed = embeddingProvider({baseURL:'http://127.0.0.1:'+server.address().port+'/v1',model:'fixture'});
  assert.deepEqual(await semanticRecall('feline',['dog','cat'],embed),['cat']);
  await assert.rejects(semanticRecall('animal',['cat'],async()=>[[1,0],[0]]));
  await assert.rejects(semanticRecall('animal',['cat'],async()=>[[1,0],[NaN,0]]));
});

test('Observatory demo exercises both failures and completed work and safely embeds strings', async () => {
  const { examples } = await import('../src/observatory/demo.js');
  const { dashboard } = await import('../src/dashboard.js');
  const runs = await examples();
  assert.equal(runs.length,6);
  assert.equal(runs.filter(run=>run.ok).length,4);
  assert.equal(runs.flatMap(r=>r.trace).filter(e=>e.event==='result').length,12);
  runs[0].answer='</script><script>alert("injection")</script>';
  const html = dashboard(runs);
  assert.ok(!html.includes(runs[0].answer));
  const data = JSON.parse(html.split('id="saved">')[1].split('</script>')[0]);
  assert.deepEqual(data.runs,runs);
});

test('MCP team tool handles a patch without repository access', () => {
  const input = [{id:1,method:'initialize'}, {id:2,method:'tools/call',params:{name:'team',arguments:{text:patch}}}]
    .map(m => JSON.stringify({jsonrpc:'2.0',...m})).join('\n');
  const output = execFileSync(process.execPath,['cli.js','mcp'],{input,encoding:'utf8'});
  const report = JSON.parse(output.trim().split('\n')[1]).result;
  assert.equal(JSON.parse(report.content[0].text).decision,'inspect findings');
});

test('pre-commit example accepts clean changes and stops on debug statements', t => {
  const cwd = mkdtempSync(join(tmpdir(),'forge-hook-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const git = (...args) => execFileSync('git',args,{cwd});
  const hook = () => spawnSync('sh',[join(process.cwd(),'examples/forge-pre-commit')],{
    cwd,env:{...process.env,FORGE_CLI:join(process.cwd(),'cli.js')},
  }).status;
  git('init','-q');
  assert.equal(hook(),0);
  writeFileSync(join(cwd,'index.js'),'const answer = 42;\n');
  git('add','index.js');
  assert.equal(hook(),0);
  writeFileSync(join(cwd,'index.js'),'debugger;\n');
  git('add','index.js');
  assert.equal(hook(),1);
});
