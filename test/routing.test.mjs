import test from 'node:test';
import assert from 'node:assert/strict';
import { Codex } from '../codex.mjs';
import { Session } from '../session.mjs';

function recordingClient(){
  const client=new Codex(),calls=[];
  client.ready=async()=>'gpt-6.3-astra';
  client.checkLogin=async()=>{};
  client.call=async(method,params)=>{
    calls.push({method,params});
    if(method==='thread/start')return {thread:{id:String(calls.length),ephemeral:true},model:params.model,modelProvider:'openai'};
    if(method==='turn/start'){
      const {threadId}=params;
      const decision=params.outputSchema.properties.decision?.enum[0];
      const item={type:'agentMessage',text:JSON.stringify(decision?{decision}:{card:null})};
      client.message({method:'item/completed',params:{threadId,item}});
      client.message({method:'turn/completed',params:{threadId,turn:{status:'completed'}}});
      return {turn:{id:'test'}};
    }
  };
  return {client,calls,signal:new AbortController().signal};
}

test('monitor, answer and review use isolated high-effort turns on the intended models',async()=>{
  const {client,calls,signal}=recordingClient();
  assert.equal(await client.decide('monitor',{},signal),'invite');
  await client.ask({control:{profile:'conversation'}},signal);
  await client.ask({control:{profile:'solo'}},signal);
  assert.equal(await client.decide('review',{},signal),'show');
  const threads=calls.filter(c=>c.method==='thread/start').map(c=>c.params);
  assert.deepEqual(threads.map(t=>t.model),['gpt-6-luna','gpt-6.3-astra','gpt-6.3-astra','gpt-6-luna']);
  for(const {baseInstructions} of threads.slice(1,3)){
    assert.match(baseInstructions,/English: follow ASD-STE100/);
    assert.match(baseInstructions,/20 words.*25 words/);
    assert.match(baseInstructions,/Brazilian Portuguese: use linguagem simples/);
    assert.match(baseInstructions,/Keep code identifiers.*exact/);
    assert.match(baseInstructions,/evidence as an exact substring/);
  }
  for(const i of [0,3])assert.doesNotMatch(threads[i].baseInstructions,/ASD-STE100/);
  assert.ok(threads.every(t=>t.ephemeral&&t.isolatedDynamicTools&&!t.dynamicTools.length));
  assert.deepEqual(calls.filter(c=>c.method==='turn/start').map(c=>c.params.effort),['high','high','high','high']);
  assert.equal(client.threads.size,0);
});

test('temporary review failure only retries Luna and accounts separately for tokens',async t=>{
  let reviews=0,answers=0,finish;
  const done=new Promise(resolve=>{finish=resolve});
  const events=[];
  const engine={
    ready:async()=>'gpt-6.3-astra',
    decide:async(stage,context,signal,usage)=>{
      if(stage==='monitor'){usage(5);return 'invite'}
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
