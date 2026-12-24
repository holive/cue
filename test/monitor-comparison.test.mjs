import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Codex} from '../codex.mjs';
import {tasks} from '../luna.mjs';
import {cases,stress} from '../scripts/monitor-cases.mjs';
import {arms,compare,grade,summarize} from '../scripts/monitor-comparison.mjs';

const wait={decision:'wait',problem:null,objective:null};

test('the blind pilot covers each checkpoint exactly once per arm',async()=>{
  const recorded=JSON.parse(await readFile(new URL('../experiments/monitor-agent-run.json',import.meta.url),'utf8'));
  const all=[...cases,...stress];
  assert.deepEqual(Object.keys(recorded),all.map(c=>c.name));
  const rows=[];
  for(const item of all){
    assert.ok(item.context.recent.length<=5 && item.context.freshCount<=item.context.recent.length);
    for(const arm of Object.keys(arms)){
      const answer=recorded[item.name][arm];
      assert.ok(answer);
      rows.push({arm,item,answer});
    }
  }
  const results=Object.keys(arms).map(arm=>summarize(arm,rows));
  assert.deepEqual(results.map(r=>[r.memory,r.missed,r.unnecessary,r.invalid]),[
    ['32/32','1/8','0/7',0],['31/32','0/8','0/7',0],['32/32','0/8','0/7',0]
  ]);
  assert.ok(results.every(r=>!('p50ms' in r) && !('tokens' in r)));
});

test('memory scoring uses accepted state and reports bad quotes separately',()=>{
  const approval=cases[0];
  assert.deepEqual(grade(approval,wait).failures,[]);
  assert.deepEqual(grade(approval,{...wait,problem:'Not in transcript'}).failures,['invalid quote']);
  assert.deepEqual(grade(approval,{...wait,problem:'sign off on the change'}).failures,['problem']);
  assert.deepEqual(grade(approval,{...wait,objective:''}).failures,['objective']);
  assert.ok(grade(approval,{decision:'wait'}).failures.includes('schema'));
  const change=stress.find(item=>item.name==='dispatch change');
  assert.deepEqual(grade(change,wait).failures,['problem','objective']);
  assert.deepEqual(grade(change,{...wait,problem:'The loading dock is closed this week.',objective:''}).failures,[]);
});

test('matched turns use the real prompt, isolated threads, rotating order and exact efforts',async()=>{
  const client=new Codex(),threads=[],turns=[],rows=[];
  client.ready=async()=>{client.routes={solLow:'solLow',solMedium:'solMedium'}};
  client.checkLogin=async()=>{};
  client.call=async(method,p)=>{
    if(method==='thread/start'){
      threads.push(p);
      return {thread:{id:String(threads.length),ephemeral:true},model:p.model,modelProvider:'openai'};
    }
    if(method==='turn/start'){
      const {threadId}=p;
      turns.push(p);
      const total={inputTokens:100,outputTokens:20,cachedInputTokens:10,reasoningOutputTokens:5,totalTokens:120};
      client.message({method:'thread/tokenUsage/updated',params:{threadId,tokenUsage:{total}}});
      client.message({method:'item/completed',params:{threadId,item:{type:'agentMessage',text:JSON.stringify(wait)}}});
      client.message({method:'turn/completed',params:{threadId,turn:{status:'completed'}}});
      return {turn:{id:'t'}};
    }
  };
  await compare(client,[cases[0]],3,(item,round,batch)=>rows.push(...batch.map(row=>({...row,item,round}))));
  assert.deepEqual(rows.map(r=>r.arm),['lunaHigh','solLow','solMedium','solLow','solMedium','lunaHigh','solMedium','lunaHigh','solLow']);
  for(const [i,thread] of threads.entries()){
    assert.equal(thread.baseInstructions,tasks.monitor.instructions);
    assert.equal(thread.ephemeral,true);
    assert.deepEqual(thread.dynamicTools,[]);
    assert.equal(thread.model,arms[rows[i].arm].model);
    assert.equal(turns[i].effort,arms[rows[i].arm].effort);
    assert.deepEqual(turns[i].outputSchema,tasks.monitor.schema);
    assert.deepEqual(turns[i].input,turns[0].input);
    assert.deepEqual(JSON.parse(turns[i].input[0].text),cases[0].context);
  }
  assert.equal(threads.length,9);
  assert.equal(summarize('lunaHigh',rows).tokens,360);
  assert.equal(summarize('solLow',rows).uncachedUSD,0.0012);
  delete rows[0].usage;
  assert.equal(summarize('lunaHigh',rows).uncachedUSD,null);
  assert.equal(summarize('lunaHigh',rows).tokens,null);
  assert.equal(client.threads.size,0);
});

test('rejects tier promotion and never scores an incomplete three-way comparison',async()=>{
  const client={ready:async()=>{},routes:{solLow:'solMedium',solMedium:'solMedium'},runTurn:assert.fail};
  await assert.rejects(compare(client,cases,1,assert.fail),/unavailable/);
  client.routes.solLow='solLow';
  let n=0;
  client.runTurn=async()=>{if(++n===2)throw Error('offline');return wait};
  await assert.rejects(compare(client,cases,1,assert.fail),/offline/);
  assert.equal(n,2);
});
