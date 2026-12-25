import test from 'node:test';
import assert from 'node:assert/strict';
import { Codex } from '../codex.mjs';
import { Session } from '../session.mjs';

function recordingClient(decisions=[]){
  const client=new Codex(),calls=[];
  client.ready=async()=>'gpt-6.3-astra';
  client.checkLogin=async()=>{};
  client.call=async(method,params)=>{
    calls.push({method,params});
    if(method==='thread/start')return {thread:{id:String(calls.length),ephemeral:true},model:params.model,modelProvider:'openai'};
    if(method==='turn/start'){
      const {threadId}=params;
      const choices=params.outputSchema.properties.decision?.enum;
      const decision=choices && (decisions.shift()??choices[0]);
      const item={type:'agentMessage',text:JSON.stringify(decision?(typeof decision==='string'?{decision}:decision):{facts:[],open:[],card:null})};
      client.message({method:'item/completed',params:{threadId,item}});
      client.message({method:'turn/completed',params:{threadId,turn:{status:'completed'}}});
      return {turn:{id:'test'}};
    }
  };
  return {client,calls,signal:new AbortController().signal};
}

test('Sol Low checks and Astra High unclassified answers use isolated turns',async()=>{
  const {client,calls,signal}=recordingClient();
  assert.equal(await client.decide('monitor',{},signal),'invite_solLow');
  await client.ask({control:{profile:'conversation'}},signal);
  await client.ask({control:{profile:'solo'}},signal);
  assert.equal(await client.decide('review',{},signal),'show');
  const threads=calls.filter(c=>c.method==='thread/start').map(c=>c.params);
  assert.deepEqual(threads.map(t=>t.model),['gpt-6.2-sol','gpt-6.3-astra','gpt-6.3-astra','gpt-6.2-sol']);
  for(const {baseInstructions} of threads.slice(1,3)){
    assert.match(baseInstructions,/English: follow ASD-STE100/);
    assert.match(baseInstructions,/20 words.*25 words/);
    assert.match(baseInstructions,/Brazilian Portuguese: use linguagem simples/);
    assert.match(baseInstructions,/Keep code identifiers.*exact/);
    assert.match(baseInstructions,/evidence as an exact substring/);
  }
  for(const i of [0,3])assert.doesNotMatch(threads[i].baseInstructions,/ASD-STE100/);
  assert.ok(threads.every(t=>t.ephemeral&&t.isolatedDynamicTools&&!t.dynamicTools.length));
  assert.deepEqual(calls.filter(c=>c.method==='turn/start').map(c=>c.params.effort),['low','high','high','low']);
  assert.equal(client.threads.size,0);
});

test('temporary review failure only retries the review and accounts separately for tokens',async t=>{
  let reviews=0,answers=0,finish;
  const done=new Promise(resolve=>{finish=resolve});
  const events=[];
  const engine={
    ready:async()=>'gpt-6.3-astra',routes:{solMedium:'solMedium'},
    decide:async(stage,context,signal,usage)=>{
      if(stage==='monitor'){usage(5);return 'invite_solMedium'}
      if(++reviews===1)throw Object.assign(Error(),{transient:true});
      usage(6);return 'show';
    },
    ask:async(context,signal,usage)=>{
      answers++;
      session.final('The release is scheduled for Monday.');
      usage(10);
      return {facts:[],open:[],card:{title:'Use two releases',body:'Preserve compatibility.',why:'Rollback requires the column.',say:'Keep the column.',evidence:'The old app reads the column.',alternatives:['Delay deployment','Restore a backup'],reference:0}};
    }
  };
  const session=new Session(event=>{
    events.push(event);
    if(event.type==='idle')finish();
  },{engine,delay:0,backoff:0});
  t.after(()=>session.end());
  session.receive({type:'start',input:'script',advice:true});
  session.final('The old app reads the column.');
  await done;
  assert.equal(answers,1);
  assert.equal(reviews,2);
  const timings=events.filter(e=>e.type==='timing');
  assert.deepEqual(timings.map(e=>e.stage),['queue','monitor','answer','review','review']);
  assert.ok(timings.every(e=>Number.isFinite(e.ms) && e.ms>=0));
  const status=events.find(e=>e.type==='status'&&e.model);
  assert.deepEqual([status.monitor,status.monitorEffort],['gpt-6.2-sol','low']);
  const reply=events.find(e=>e.type==='advice');
  assert.equal(reply.model,'gpt-6.2-sol');
  assert.equal(reply.effort,'medium');
  assert.deepEqual(events.filter(e=>e.type==='thinking').map(e=>e.effort),['low','medium','low','low']);
  assert.equal(events.filter(e=>e.type==='advice').length,1);
  assert.deepEqual(events.filter(e=>e.type==='usage').map(e=>[e.stage,e.tokens]),
    [['monitor',5],['answer',10],['review',6]]);
});

test('an unsupported CLI gets a version fix and keeps transcription active',async t=>{
  const events=[];
  const engine={ready:async()=>{throw Error('Unsupported protocol')}};
  const session=new Session(event=>events.push(event),{engine});
  t.after(()=>session.end());
  session.receive({type:'start',input:'script',advice:true});
  await new Promise(setImmediate);
  assert.match(events.find(e=>e.failed).text,/Unsupported Codex version/);
  session.final('Still here');
  assert.equal(events.at(-1).type,'final');
});

test('model inputs omit only empty fields and the exact last title without changing session state',async()=>{
  const {client,calls,signal}=recordingClient();
  const control={profile:'solo',mode:'Direct reply',direction:'',requested:false,holding:false};
  const lastReply={title:'Try again',body:'Retry once.',alternatives:['Wait','Retry'],why:'Timeout'};
  const memory={prior:['First','Try again'],facts:['Timed out'],open:[],lastReply};
  const recent=['Espera.','Agora pode continuar.'];
  const context={control,recent,memory,excerpts:['First note','Second note']};
  const original=structuredClone(context);
  await client.ask(context,signal);
  await client.decide('monitor',{control,recent,prior:memory.prior,lastReply,open:[],excerpts:[],freshCount:0},signal);
  await client.ask({...context,memory:{...memory,prior:['Try again','Different']}},signal);
  const [answer,monitor,different]=calls.filter(c=>c.method==='turn/start').map(c=>JSON.parse(c.params.input[0].text));
  const flags={profile:'solo',mode:'Direct reply',requested:false,holding:false};
  assert.deepEqual(answer,{control:flags,recent,memory:{prior:['First'],facts:memory.facts,lastReply},excerpts:context.excerpts});
  assert.deepEqual(monitor,{control:flags,recent,prior:['First'],lastReply,freshCount:0});
  assert.deepEqual(different.memory.prior,['Try again','Different']);
  assert.deepEqual(context,original);
});

const listed=(model,...efforts)=>({model,supportedReasoningEfforts:efforts.map(reasoningEffort=>({reasoningEffort}))});
const astra=process.env.CUE_CODEX_MODEL||'gpt-6.3-astra';
const sol=listed('gpt-6.2-sol','low','medium');

test('each monitor selects reply model and effort in one decision, including Solo follow-ups',async t=>{
  for(const profile of ['conversation','solo']){
    const direct=profile==='solo'?'respond':'invite';
    const {client,calls}=recordingClient(['invite_solLow',direct+'_astraMedium',direct+'_solMedium',direct+'_astraHigh','wait']);
    client.selectModel([sol,listed(astra,'medium','high')]);
    let finish;
    const attempts=[];
    const s=new Session(event=>{
      if(event.type==='thinking')attempts.push([event.stage,event.effort]);
      if(event.type==='idle')finish();
    },{engine:client,delay:0,interval:0});
    t.after(()=>s.end());
    s.receive({type:'start',input:'script',advice:true,profile});
    for(const line of ['What is a retry?','How do we reconcile conflicting writes?','Explique a segunda opção.','Prove correctness under arbitrary network partitions.','Okay.']){
      await new Promise(resolve=>{finish=resolve;s.final(line)});
    }
    await new Promise(resolve=>{finish=resolve;s.receive({type:'reply'})});
    const turns=calls.filter(c=>c.method==='turn/start').map(c=>c.params);
    assert.deepEqual(attempts,[
      ['monitor','low'],['answer','low'],
      ['monitor','low'],['answer','medium'],
      ['monitor','low'],['answer','medium'],
      ['monitor','low'],['answer','high'],
      ['monitor','low'],['answer','high'] // wait, then manual Reply now
    ]);
    assert.deepEqual(turns.map(p=>p.effort),attempts.map(([,level])=>level));
    assert.deepEqual(calls.filter(c=>c.method==='thread/start').map(c=>c.params.model),
      [sol.model,'gpt-6.2-sol',sol.model,astra,sol.model,'gpt-6.2-sol',sol.model,astra,sol.model,astra]);
    const routes=prefix=>['solLow','solMedium','astraMedium','astraHigh'].map(id=>prefix+'_'+id);
    assert.deepEqual(turns[0].outputSchema.properties.decision.enum,profile==='solo'
      ?[...routes('invite'),...routes('respond'),'wait','hold','dismiss']
      :[...routes('invite'),'wait']);
    assert.deepEqual(turns[0].outputSchema.required,profile==='solo'?['decision']:['decision','problem','objective']);
    assert.equal(JSON.parse(turns[1].input[0].text).freshCount,profile==='conversation'?1:undefined);
    assert.equal(JSON.parse(turns[5].input[0].text).control.requested,profile==='solo');
    assert.equal(JSON.parse(turns[9].input[0].text).control.requested,true);
    assert.ok(!Object.hasOwn(JSON.parse(turns[9].input[0].text),'freshCount'));
    assert.equal(await client.decide('review',{control:{profile}},new AbortController().signal),'show');
    const review=calls.filter(c=>c.method==='turn/start').at(-1).params;
    assert.equal(review.effort,'low');
    assert.deepEqual(review.outputSchema.properties.decision.enum,profile==='solo'?['show','drop','hold']:
      ['show','drop_answered','drop_contradicted','drop_obsolete','drop_off_topic','drop_misleading']);
  }
});

test('missing writer tiers promote to the closest supported higher tier, never Astra low',async()=>{
  const {client,calls,signal}=recordingClient();
  const lowOnly=listed(sol.model,'low');
  client.selectModel([lowOnly,listed(astra,'high','low','medium')]);
  await client.ask({},signal,undefined,'solLow');
  await client.ask({},signal,undefined,'solMedium');
  client.selectModel([lowOnly,listed(astra,'high','low')]);
  await client.ask({},signal,undefined,'solMedium');
  await client.ask({},signal,undefined,'astraMedium');
  assert.deepEqual(calls.filter(c=>c.method==='thread/start').map(c=>c.params.model),[sol.model,astra,astra,astra]);
  assert.deepEqual(calls.filter(c=>c.method==='turn/start').map(c=>c.params.effort),['low','medium','high','high']);
});

test('startup requires visible Sol Low and Astra High, with no silent monitor upgrade',()=>{
  const {client}=recordingClient();
  const primary=listed(astra,'high');
  assert.equal(client.selectModel([listed(sol.model,'low'),primary]),astra);
  assert.throws(()=>client.selectModel([sol,listed(astra,'low')]),/High effort unavailable/);
  for(const other of [listed('gpt-6-luna','high'),{...sol,hidden:true},listed(sol.model,'medium','high')])
    assert.throws(()=>client.selectModel([other,primary]),/Monitor unavailable/);
});

test('new Conversation speech updates the reply context without overriding the selected route on either attempt',async t=>{
  for(const newer of [false,true]){
    const attempts=[];
    let monitors=0,finish;
    const engine={
      ready:async()=>'fixture',routes:{solLow:'solLow'},
      decide:async()=>{
        monitors++;
        if(newer)s.final('What if both writes commit at the same time?');
        return 'invite_solLow';
      },
      ask:async(context,signal,usage,level)=>{
        attempts.push(level);
        assert.equal(context.recent.length,newer?2:1);
        if(attempts.length===1)throw Object.assign(Error(),{transient:true});
        return {facts:[],open:[],card:null};
      }
    };
    const s=new Session(e=>{if(e.type==='idle')finish()},{engine,delay:0,backoff:0});
    t.after(()=>s.end());
    s.receive({type:'start',input:'script',advice:true});
    await new Promise(resolve=>{finish=resolve;s.final('What is a retry?')});
    assert.equal(monitors,1);
    assert.deepEqual(attempts,['solLow','solLow']);
  }
});

test('usage takes the latest cumulative update once per thread',async()=>{
  const {client,signal}=recordingClient();
  const call=client.call, reports=[];
  client.call=async(method,params)=>{
    if(method==='turn/start'){
      for(const totalTokens of [25,120]){
        const total={totalTokens,inputTokens:100,cachedInputTokens:50,outputTokens:20,reasoningOutputTokens:10};
        client.message({method:'thread/tokenUsage/updated',params:{threadId:params.threadId,tokenUsage:{total}}});
      }
    }
    return call(method,params);
  };
  await client.ask({},signal,(tokens,details)=>reports.push([tokens,details.cachedInputTokens]));
  assert.deepEqual(reports,[[120,50]]);
});

test('cache share is weighted per model across efforts and excludes incomplete reports',async t=>{
  const reports=[];
  const s=new Session(e=>{if(e.type==='usage')reports.push(e)});
  t.after(()=>s.end());
  const updates=[
    [100,100],[900,0],[100],[0,0],[200,50],[100,0]
  ];
  const emit=usage=>{
    const [inputTokens,cachedInputTokens]=updates.shift();
    usage(inputTokens+20,{inputTokens,cachedInputTokens,outputTokens:20,reasoningOutputTokens:5});
  };
  s.engine={ask:async(_,signal,usage)=>emit(usage),decide:async(stage,_,signal,usage)=>emit(usage)};
  for(const tier of ['solLow','solMedium','solLow','astraMedium','astraHigh',undefined])
    await s.stage(new AbortController(),tier?'answer':'review',{},tier);
  assert.deepEqual(reports.map(e=>e.counts.share),[1,0.1,0.1,null,0.25,100/1100]);
  assert.deepEqual(reports[2].counts,{reports:3,complete:2,inputTokens:1000,cachedInputTokens:100,
    outputTokens:40,reasoningOutputTokens:10,share:0.1});
  assert.deepEqual([...s.usageByModel.keys()],[sol.model,astra]);
});

test('Conversation sends separate verified quotes without diagnostics and records a capability fallback',async t=>{
  const problem='Perdemos tempo.',objective='Precisamos reduzir os atrasos.';
  const {client,calls}=recordingClient([
    {decision:'wait',problem,objective},{decision:'invite_solMedium',problem:null,objective:['bad format']},'drop_contradicted'
  ]);
  client.selectModel([listed(sol.model,'low'),listed(astra,'high')]);
  let finish;
  const events=[];
  const s=new Session(e=>{
    events.push(e);
    if(e.type==='idle')finish();
  },{engine:client,delay:0,interval:0});
  t.after(()=>s.end());
  s.receive({type:'start',input:'script',advice:true});
  for(const line of [problem+' '+objective,'E o prazo?'])await new Promise(resolve=>{finish=resolve;s.final(line)});
  const turns=calls.filter(c=>c.method==='turn/start').map(c=>c.params);
  assert.equal(turns.length,3);
  assert.deepEqual(turns[0].outputSchema.properties.objective,{anyOf:[{type:'null'},{type:'string'}]});
  assert.deepEqual(turns[0].outputSchema.properties.problem,turns[0].outputSchema.properties.objective);
  for(const turn of turns.slice(1)){
    const context=JSON.parse(turn.input[0].text);
    assert.equal(context.problem,problem);
    assert.equal(context.tracking,undefined);
    assert.equal(context.objective,objective);
    assert.equal(context.memory?.facts,undefined);
  }
  const attempt=events.find(e=>e.type==='thinking'&&e.stage==='answer');
  assert.equal(attempt.selected,'solMedium');
  assert.equal(attempt.tier,'astraHigh');
  assert.equal(turns[2].effort,'high');
  assert.equal(await client.decide('review',{control:s.control},new AbortController().signal),'drop_contradicted');
});

test('each answer only permits references to excerpts sent in that turn',async()=>{
  const {client,calls,signal}=recordingClient();
  for(const profile of ['solo','conversation']){
    for(const count of [3,1,2,0]){
      const excerpts=Array.from({length:count},(_,i)=>'Note '+i);
      await client.ask({control:{profile},excerpts},signal);
      const {outputSchema,input}=calls.findLast(c=>c.method==='turn/start').params;
      const sent=JSON.parse(input[0].text).excerpts??[];
      assert.deepEqual(sent,excerpts);
      const reference=outputSchema.properties.card.anyOf[1].properties.reference;
      assert.deepEqual(reference,{type:'integer',enum:[0,...sent.map((_,i)=>i+1)]});
    }
  }
});
