import test from 'node:test';
import assert from 'node:assert/strict';
import { Codex } from '../codex.mjs';
import { Session } from '../session.mjs';
import { latencyReport } from '../public/latency.js';

test('automatic Solo trace follows isolated Codex turns, with and without text chunks',async t=>{
  const engine=new Codex();
  engine.ready=async()=>'fixture';
  engine.checkLogin=async()=>{};
  engine.routes={solMedium:'solMedium'};
  let threads=0;
  engine.call=async(method,params)=>{
    if(method==='thread/start')return {thread:{id:'secret-id-'+(++threads),ephemeral:true},model:params.model,modelProvider:'openai'};
    if(method!=='turn/start')return;
    const {threadId}=params;
    const emit=(method,data)=>engine.message({method,params:{threadId,...data}});
    const monitor=!!params.outputSchema.properties.decision;
    const context=JSON.parse(params.input[0].text);
    assert.doesNotMatch(params.input[0].text,/trace|threadMs|plannedMs/);
    setImmediate(()=>{
      emit('item/agentMessage/delta',{delta:''});
      if(!monitor){
        emit('item/agentMessage/delta',{delta:'secret-chunk'});
        const job=engine.threads.get(threadId);
        const first=job.timing.firstMs;
        emit('item/agentMessage/delta',{delta:'second'});
        assert.equal(job.timing.firstMs,first);
      }
      const result=monitor?{decision:'respond_solMedium'}:
        {facts:[],open:[],card:{title:'Private title',body:'Private text',why:'Private explanation',
          evidence:context.recent.at(-1).slice(0,25),alternatives:['First','Second'],reference:0}};
      emit('item/completed',{item:{type:'agentMessage',text:JSON.stringify(result)}});
      emit('thread/tokenUsage/updated',{tokenUsage:{total:{totalTokens:30,inputTokens:20,
        cachedInputTokens:10,outputTokens:10,reasoningOutputTokens:2,other:'secret-token'}}});
      emit('turn/completed',{turn:{status:'completed'}});
    });
    return {turn:{id:'secret-turn'}};
  };
  let resolve;
  const promise=new Promise(done=>resolve=done);
  const events=[];
  const s=new Session(e=>{events.push(e);if(e.type==='idle')resolve()},{engine,delay:0});
  t.after(()=>s.end());
  s.receive({type:'start',input:'solo-cutover',advice:true});
  s.receive({type:'next'});
  await promise;
  assert.equal(threads,2);
  const {trace}=events.find(e=>e.type==='advice');
  assert.equal(trace.line,1);
  assert.ok(trace.queueMs>=trace.readyWaitMs && trace.validationMs>=0);
  const [check,answer]=trace.calls;
  assert.deepEqual([check.stage,check.model,check.effort],['monitor','gpt-6.2-sol','low']);
  assert.deepEqual([answer.stage,answer.effort],['answer','medium']);
  assert.equal(check.firstMs,undefined);
  assert.equal(answer.model,'gpt-6.2-sol');
  assert.ok(answer.firstMs>=answer.ackMs && answer.messageMs>=answer.firstMs);
  for(const call of trace.calls){
    assert.ok(call.turnMs>=call.messageMs && call.ms>=call.turnMs);
    assert.ok(call.threadMs>=0 && call.loginMs>=0 && call.readyMs>=0);
    assert.equal(call.reasoningOutputTokens,2);
    assert.equal(call.cachedInputTokens,10);
  }
  assert.doesNotMatch(JSON.stringify(trace),/Private|secret|manager|catalog/);
});

test('a retry belongs to its original line, and live checks have no replay trace',async t=>{
  let tries=0;
  const engine={ready:async()=>'fixture',decide:async()=>{
    if(!tries++)throw Object.assign(Error(),{transient:true});
    return 'wait';
  }};
  for(const input of ['solo-peak','live']){
    const events=[];
    let finish;
    const done=new Promise(resolve=>finish=resolve);
    const s=new Session(e=>{events.push(e);if(e.type==='idle')finish()},
      {engine,delay:0,backoff:1,recognize:async()=>''});
    t.after(()=>s.end());
    s.receive({type:'start',input,language:'en',advice:true});
    s.final('Check the numbers.');
    await done;
    const {trace}=events.find(e=>e.type==='wait');
    if(input==='live')assert.equal(trace,undefined);
    else{
      assert.equal(trace.calls.length,2);
      assert.ok(trace.calls[0].retryWaitMs>0);
      assert.equal(trace.calls[1].retryWaitMs,undefined);
    }
  }
});

test('report isolates answered questions and never adds overlapping offsets or unobserved chunks',()=>{
  const turns=['hold','ask','open','ask','ask'];
  const traces=['wait','advice','advice','rejected','advice'].map((outcome,i)=>({
    line:i+1,outcome,totalMs:[7000,5000,20000,50000,9000][i],queueMs:1800,uiMs:2,
    gate:'debounce',validationMs:1,workMs:3198,text:'secret',
    calls:[{stage:'monitor',model:'sol',effort:'low',ms:1000,messageMs:980},
      {stage:'answer',model:'sol',effort:'medium',ms:2000,readyMs:1,loginMs:9,threadMs:90,
        ackMs:10,firstMs:800,messageMs:1800,turnMs:1890,raw:'secret'}]
  }));
  const {rows,text}=latencyReport('Example',turns,traces);
  assert.deepEqual(rows.slice(0,2),[['Answered questions','2 · mean 7.00 s'],['Slowest answer','Line 5 · 9.00 s']]);
  assert.match(text,/Monitor 1.00 s/);
  assert.match(text,/Until full text 0.98 s/);
  assert.match(text,/Setup 0.10 s\n↳ Until first text 0.80 s\n↳ First to full text 1.00 s/);
  assert.match(text,/4 ask rejected 50000/);
  assert.doesNotMatch(text,/secret|NaN/);
  assert.deepEqual(latencyReport('Example',turns,traces.slice(0,1)).rows,[]);
});
