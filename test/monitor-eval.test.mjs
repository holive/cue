import test from 'node:test';
import assert from 'node:assert/strict';
import {cases} from '../evals/monitor-cases.mjs';
import {variants,prepare,score,measure,report} from '../evals/monitor-lab.mjs';
import {soloBaseline,soloTasks,monitorModel,monitorEffort} from '../luna.mjs';
import {Codex} from '../codex.mjs';
import {Session} from '../session.mjs';

test('paired Solo cases preserve the speech window, separate fresh segments and hide labels',()=>{
  assert.equal(cases.length,40);
  assert.equal(new Set(cases.map(c=>c.id+c.lang)).size,40);
  const original=structuredClone(soloBaseline);
  for(const sample of cases){
    const {context,id,lang,expected}=sample;
    assert.equal(cases.find(c=>c.id===id&&c.lang!==lang).expected,expected);
    const {recent,freshCount,control}=context;
    assert.ok(recent.length<=5&&freshCount>0&&freshCount<=recent.length);
    for(const v of variants){
      const {task,input}=prepare(v,context);
      for(const field of ['expected','id','lang','variant'])assert.ok(!(field in input));
      if(v==='A')assert.deepEqual(task,original);
      if(v==='B')assert.ok(task.instructions.startsWith(original.instructions));
      if(v==='A'||v==='B')assert.deepEqual(input,context);
      else{
        assert.deepEqual(input.newSpeech,recent.slice(-freshCount));
        assert.deepEqual(input.history,recent.slice(0,-freshCount));
        assert.ok(!('recent' in input));
      }
      const choices=original.schema.properties.decision.enum;
      assert.deepEqual(task.schema.properties.decision.enum,v==='D'&&control.holding
        ?choices.filter(x=>x==='hold'||x.startsWith('respond_')):choices);
    }
  }
  assert.deepEqual(soloBaseline,original);
});

test('gate predictions match real Session behavior with and without a previous hold',async()=>{
  for(const held of [true,false])for(const decision of soloTasks.monitor.schema.properties.decision.enum){
    let idle,generated=false,holding=false,first=true;
    const engine={ready:async()=>'fixture',decide:async()=>{
      if(!first)return decision;
      first=false;
      return held?'hold':'wait';
    },ask:async()=>{generated=true;return {facts:[],open:[],card:null}}};
    const s=new Session(e=>{
      if(e.type==='holding')holding=e.holding;
      if(e.type==='idle')idle();
    },{engine,interval:0,delay:0});
    try{
      s.receive({type:'start',input:'solo-peak',language:'en',advice:true});
      for(let i=0;i<2;i++)await new Promise(resolve=>{idle=resolve;s.receive({type:'next'})});
      const predicted=score('ask',held,decision);
      assert.equal(predicted.generated,generated);
      assert.equal(predicted.holding,holding);
    }finally{s.end()}
  }
});

test('all variants run through Codex monitor transport with no writer or extra call',async()=>{
  const client=new Codex();
  client.ready=async()=>'fixture';
  client.checkLogin=async()=>{};
  let calls=0,decision;
  client.call=async(method,p)=>{
    if(method==='thread/start'){
      assert.equal(p.model,monitorModel);
      return {thread:{id:'test',ephemeral:true},model:p.model,modelProvider:'openai'};
    }
    if(method!=='turn/start')return;
    calls++;
    assert.equal(p.effort,monitorEffort);
    assert.deepEqual(p.outputSchema.required,['decision']);
    const ctx=JSON.parse(p.input[0].text);
    assert.ok(ctx.recent||ctx.newSpeech);
    const threadId=p.threadId;
    client.message({method:'thread/tokenUsage/updated',params:{threadId,tokenUsage:{total:{totalTokens:42}}}});
    client.message({method:'item/completed',params:{threadId,item:{type:'agentMessage',text:JSON.stringify({decision})}}});
    client.message({method:'turn/completed',params:{threadId,turn:{status:'completed'}}});
    return {turn:{id:'turn'}};
  };
  const signal=new AbortController().signal;
  const rows=[];
  for(const sample of cases)for(const v of variants){
    decision=sample.expected==='ask'?'respond_solLow':sample.expected==='hold'?'hold':'wait';
    const row=await measure(client,v,sample,1,signal);
    assert.equal(row.tokens,42);
    assert.equal(row.stateError,false);
    rows.push(row);
  }
  assert.equal(calls,160);
  assert.match(report(rows),/40\/40\s+0\s+0/);
  decision='invite_solLow';
  await assert.rejects(measure(client,'D',cases[0],2,signal),/Invalid monitor decision/);
});

test('report distinguishes blocked invites, interruptions, unstable results and missing usage',()=>{
  const row=(expected,held,decision,round,id)=>({variant:'A',lang:'en',id,round,expected,decision,held,
    ...score(expected,held,decision),ms:100,tokens:null});
  const results=[row('ask',true,'invite_solMedium',1,'peak-8'),row('ask',true,'respond_solMedium',2,'peak-8'),
    row('hold',false,'respond_solLow',1,'pause'),row('quiet',false,'wait',1,'quiet')];
  const summary=report(results);
  assert.match(summary,/2\/4\s+1\s+1\s+1\s+2\s+1\/2\s+1\/1\s+100\s+100\s+-\s+\(0\/4\)/);
  assert.match(summary,/peak-8 ask invite_solMedium FN/);
  assert.match(summary,/pause hold respond_solLow FP/);
});

test('live Solo uses B plus classification only, leaving the original comparison intact',()=>{
  const a=prepare('A',cases[0].context).task;
  const b=prepare('B',cases[0].context).task;
  assert.doesNotMatch(a.instructions,/A direct question or request to you resumes/);
  assert.match(b.instructions,/A direct question or request to you resumes/);
  assert.equal(soloTasks.monitor.instructions,b.instructions+
    '\nClassify the request and estimate its difficulty without solving the underlying problem.');
  assert.deepEqual(soloTasks.monitor.schema,a.schema);
});
