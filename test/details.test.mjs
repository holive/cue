import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {Session} from '../session.mjs';
import {Codex} from '../codex.mjs';
import {validate,validateDetail,instructions,soloInstructions,replySchema} from '../advice.mjs';

const question='Can we promise delivery Friday?';
const risk='The clone still sends live email.';
const note='Friday delivery requires signed approval.';
const details={say:'When can approval arrive?',why:'Approval gates delivery.',
  alternatives:['Give a conditional date','Wait for approval before committing']};
const reply=(evidence,title=evidence,reference=0)=>({facts:[evidence],open:[],card:{
  title,body:'Check the dependency before committing.',evidence,reference
}});
const defer=()=>{
  let resolve;
  const promise=new Promise(r=>{resolve=r});
  return {resolve,promise};
};

function fixture(t,overrides={},start={profile:'conversation',input:'script'}){
  const events=[],calls=[],bus=new EventEmitter();
  const engine={
    ready:async()=>'fixture',routes:{solLow:'solMedium'},
    decide:async stage=>stage==='monitor'?'invite_solLow':'show',
    ask:async context=>reply(context.recent.at(-1)),
    detail:async()=>details,...overrides
  };
  const handler=engine.detail;
  engine.detail=(context,signal,usage,tier)=>{
    calls.push({context,signal,tier});
    return handler(context,signal,usage,tier);
  };
  const session=new Session(msg=>{events.push(msg);bus.emit(msg.type,msg)},{delay:0,interval:0,engine,recognize:async()=>''});
  t.after(()=>session.end());
  session.receive({type:'start',advice:true,...start});
  const of=type=>events.filter(e=>e.type===type);
  const turn=async text=>{
    const idle=once(bus,'idle');
    if(text===undefined)session.receive({type:'next'});
    else session.final(text);
    await idle;
    return of('advice').at(-1)?.detailId;
  };
  const expand=detailId=>session.receive({type:'detail',detailId});
  return {session,calls,of,turn,expand,bus};
}

test('automatic Conversation keeps its first-view and detail prompts, preserving both full writers',async()=>{
  const client=new Codex();
  client.infer=(task,context,signal,usage,tier,prompt)=>prompt;
  const context={excerpts:[note]};
  const first=client.ask(context,null,null,'solLow',true);
  const schema=first.schema.properties.card.anyOf[1];
  assert.deepEqual(schema.required,['title','body','evidence','reference']);
  assert.deepEqual(schema.properties.reference.enum,[0,1]);
  assert.match(first.instructions,/never from excerpts/);
  assert.match(first.instructions,/Keep stated owners/);
  assert.doesNotMatch(first.instructions,/alternatives|in why|Include say/);
  assert.match(first.instructions,/8–25 words/);
  const detail=client.detail({});
  assert.deepEqual(detail.schema.required,['why','say','alternatives']);
  assert.match(detail.instructions,/Never volunteer the user/);
  for(const prompt of [instructions,soloInstructions])assert.match(prompt,/Give two distinct alternatives/);
  assert.ok(replySchema(false).properties.card.anyOf[1].required.includes('say'));
});

test('Solo prompts keep requested content in the answer and omit Conversation wording',()=>{
  const client=new Codex({decisionChecks:true});
  client.infer=(task,context,signal,usage,tier,prompt)=>prompt;
  const context={control:{profile:'solo',requested:true},excerpts:[note]};
  const first=client.ask(context,null,null,'solMedium',true);
  assert.deepEqual(first.schema.properties.card.anyOf[1].required,['title','body','evidence','reference']);
  assert.match(first.instructions,/Solo thinking partner/);
  assert.match(first.instructions,/explanation, ordered alternatives, code or exact wording in body/);
  assert.match(first.instructions,/memory.lastReply.body/);
  assert.match(first.instructions,/never from excerpts/);
  assert.doesNotMatch(first.instructions,/8–25 words|Give two distinct alternatives|Include say/);
  const extra=client.detail(context);
  assert.deepEqual(extra.schema.required,['why','alternatives']);
  assert.match(extra.instructions,/Brazilian Portuguese/);
  assert.doesNotMatch(extra.instructions,/in say/);
  assert.throws(()=>validateDetail({why:details.why,alternatives:details.alternatives}));
  assert.throws(()=>validateDetail({...details,alternatives:['same','same']},true));
});

const microphone={input:'live',language:'auto'};
test('spoken Solo requests resume from hold and keep ordered answers before and after expansion',async t=>{
  const decisions=['hold','invite_solLow','respond_solLow','respond_solLow','respond_solLow'];
  const answers=[],monitors=[];
  const title='Duas opções',body='1. Verifique os registros. 2. Compare os IDs.';
  const {turn,of,expand,calls,session,bus}=fixture(t,{
    decide:async(stage,c)=>{monitors.push(c);return decisions.shift()},
    ask:async(c,signal,usage,tier,primary)=>{
      answers.push({c,tier,primary});
      const result=reply(c.recent.at(-1),title);
      result.card.body=body;
      if(!primary)Object.assign(result.card,details);
      return result;
    }
  },microphone);
  await turn('Espera, deixa eu terminar.');
  await turn('O pedido foi duplicado.');
  assert.equal(answers.length,0);
  await turn('Pronto. Dê duas opções.');
  assert.deepEqual(of('holding').map(m=>m.holding),[true,false]);
  assert.deepEqual(of('advice')[0].card,{title,body,evidence:'Pronto. Dê duas opções.',note:undefined});
  const id=await turn('Explique a segunda opção.');
  assert.equal(calls.length,0);
  assert.deepEqual(answers[1].c.memory.lastReply,{title,body});
  await expand(id);
  await expand(id);
  assert.equal(calls.length,1);
  assert.equal(calls[0].tier,'solMedium');
  assert.deepEqual(calls[0].context.control,{profile:'solo'});
  const {why,alternatives}=details;
  assert.deepEqual(of('detail').at(-1).detail,{why,alternatives});
  await turn('Go deeper into the second alternative.');
  assert.deepEqual(monitors.at(-1).lastReply,{title,body,why,alternatives});
  assert.deepEqual(answers[2].c.memory.lastReply,monitors.at(-1).lastReply);
  assert.ok(answers.every(a=>a.primary && a.c.control.requested));
  assert.equal(of('advice').length,3);
  const idle=once(bus,'idle');
  session.receive({type:'reply'});
  await idle;
  assert.equal(monitors.length,5);
  assert.equal(answers.at(-1).primary,false);
  assert.equal(answers.at(-1).tier,'astraHigh');
  assert.equal(of('advice').at(-1).detailId,undefined);
  assert.deepEqual(of('advice').at(-1).card.alternatives,alternatives);
  assert.ok(of('advice').every(m=>!('say' in m.card)));
});

test('late Solo details cannot replace a same-title reply or revive a dismissed hypothesis',async t=>{
  const old=defer(),current=defer(),decisions=['invite_solLow','respond_solLow','dismiss'];
  const {session,turn,expand,of}=fixture(t,{
    decide:async()=>decisions.shift(),
    ask:async c=>reply(c.recent.at(-1),'Same title'),
    detail:async c=>c.recent.length===1?old.promise:current.promise
  },microphone);
  const a=expand(await turn(question));
  const id=await turn(risk);
  old.resolve(details);
  await a;
  assert.deepEqual(session.memory.lastReply,{title:'Same title',body:'Check the dependency before committing.'});
  const b=expand(id);
  await turn('Forget that hypothesis.');
  current.resolve(details);
  await b;
  assert.equal(session.memory.lastReply,undefined);
  assert.equal(session.memory.dismissed.reply,'Same title');
  assert.equal(of('detail').filter(m=>m.status==='ready').length,2);
  assert.equal(of('advice').length,2);
});

test('scripted Solo details use the original speech and leave decision traces unchanged',async t=>{
  let retries=0;
  const {session,turn,of,calls,expand}=fixture(t,{
    ask:async c=>reply(c.recent.at(-1).slice(0,40)),
    detail:async(c,signal,usage)=>{
      usage(43);
      return retries++?{why:details.why,alternatives:details.alternatives}:{why:'',alternatives:['private']};
    }
  },{input:'solo-demo',language:'pt'});
  const id=await turn();
  const trace=structuredClone(of('advice')[0].trace);
  assert.equal(calls.length,0);
  await turn();
  await expand(id);
  await expand(id);
  assert.deepEqual(calls[0].context.recent,session.replay.slice(0,1));
  assert.deepEqual(of('detail').map(m=>m.status),['loading','failed','loading','ready']);
  assert.deepEqual(of('usage').map(m=>[m.stage,m.tokens]),[['detail',43],['detail',43]]);
  assert.equal(of('timing').filter(m=>m.stage==='detail').length,2);
  assert.deepEqual(of('advice')[0].trace,trace);
  assert.deepEqual(trace.calls.map(c=>c.stage),['monitor','answer']);
  assert.equal(of('advice').length,2);
  assert.equal(of('rejected').length,0);
});

test('the first line and subsequent risks remain available with detail held indefinitely',async t=>{
  const {session,turn,expand,calls,of}=fixture(t,{detail:()=>new Promise(()=>{})});
  const id=await turn(question);
  assert.equal(calls.length,0);
  assert.deepEqual(of('advice')[0].card,{...session.memory.lastReply,evidence:question,note:undefined});
  void expand(id);
  void expand(id);
  assert.equal(calls.length,1);
  assert.equal(session.jobs.size,0);
  await turn(risk);
  assert.deepEqual(of('advice').map(m=>m.card.evidence),[question,risk]);
  assert.equal(session.memory.lastReply.title,risk);
  assert.deepEqual(of('thinking').map(e=>e.stage),['monitor','answer','monitor','answer']);
  await turn(risk);
  assert.equal(of('quiet').at(-1).duplicate,true);
  assert.equal(session.details.size,2);
  session.end();
  assert.ok(calls[0].signal.aborted);
  assert.equal(session.details.size,0);
});

test('each original card owns its evidence, note, tier and one validated explanation',async t=>{
  const a=defer(),b=defer();
  const {session,turn,expand,calls,of}=fixture(t,{
    ask:async c=>reply(c.recent.at(-1),c.recent.at(-1),c.recent.length===1?1:0),
    detail:async(c,signal,usage)=>{
      const result=await (c.insight.title===question?a:b).promise;
      usage(72);
      return {...result,body:'Never replace the insight',note:'no',facts:['not memory']};
    }
  });
  session.receive({type:'source',name:'Synthetic',body:note+'\nDelivery unrelated private note'});
  const id1=await turn(question);
  const id2=await turn(risk);
  const memory=structuredClone(session.memory);
  const request1=expand(id1),request2=expand(id2);
  assert.equal(calls[0].tier,'solMedium');
  assert.deepEqual(calls[0].context.recent,[question]);
  assert.equal(calls[0].context.insight.note,note);
  assert.equal(calls[1].context.insight.note,undefined);
  assert.doesNotMatch(JSON.stringify(calls),/unrelated private/);
  b.resolve({...details,why:'Email can reach customers.'});
  await request2;
  a.resolve(details);
  await request1;
  await expand(id1);
  assert.equal(calls.length,2);
  assert.deepEqual(of('detail').filter(m=>m.status==='ready').map(m=>m.detailId),[id2,id1,id1]);
  assert.deepEqual(of('detail').at(-1).detail,details);
  assert.deepEqual(of('usage').map(m=>[m.stage,m.tokens]),[['detail',72],['detail',72]]);
  assert.deepEqual(session.memory,memory);
  assert.equal(of('advice').length,2);
});

test('dropping a stale primary cannot create an expandable card or change history',async t=>{
  const {session,turn,of}=fixture(t,{
    ask:async c=>{session.final('Already approved.');return reply(c.recent[0])},
    decide:async(stage,c)=>{
      if(stage==='monitor')return c.recent.length===1?'invite_solLow':'wait';
      assert.equal(c.candidate.evidence,question);
      return 'drop_answered';
    }
  });
  await turn(question);
  assert.equal(of('superseded')[0].reason,'answered');
  assert.equal(session.details.size,0);
  assert.equal(session.memory.lastReply,undefined);
  assert.equal(of('advice').length,0);
});

test('a quote from notes alone, blank body or a bad citation cannot pass the primary gate',async t=>{
  const {session,turn,of}=fixture(t,{ask:async()=>reply(note)});
  session.receive({type:'source',name:'Synthetic',body:note});
  await turn(question);
  assert.equal(of('advice').length,0);
  assert.equal(session.details.size,0);
  assert.match(of('rejected')[0].reason,/exact quote/);
  for(const patch of [{evidence:''},{body:' '},{reference:2},{reference:0.5},{title:''}]){
    const data=reply(question);
    Object.assign(data.card,patch);
    assert.throws(()=>validate(data,{profile:'conversation',recent:[question],excerpts:[note]},{primary:true}));
  }
});

test('malformed or failed detail is local, redacted and retryable without a new answer',async t=>{
  let count=0;
  const {turn,expand,of,session}=fixture(t,{detail:async()=>{
    if(++count===1)throw Object.assign(Error('private'),{transient:true});
    if(count===2)return {...details,why:'private'.padEnd(321)};
    return details;
  }});
  for(const patch of [{say:''},{why:0},{alternatives:['x']},{alternatives:['x',' x']},
    {alternatives:['x','a'.repeat(201)]}])assert.throws(()=>validateDetail({...details,...patch}));
  const id=await turn(question);
  for(let i=0;i<3;i++)await expand(id);
  assert.equal(of('detail').filter(m=>m.status==='failed').length,2);
  assert.doesNotMatch(JSON.stringify(of('detail')),/private/);
  assert.equal(of('detail').at(-1).status,'ready');
  assert.equal(of('retry').length,0);
  assert.ok(session.engine);
  assert.equal(of('advice').length,1);
});

for(const change of ['source','pause','steer','end']){
  test(change+' cancels detail even if the provider later completes',async t=>{
    const slow=defer();
    const {session,turn,expand,of,calls}=fixture(t,{detail:()=>slow.promise});
    const id=await turn(question);
    const pending=expand(id);
    session.receive({type:change,name:'New',body:'Friday means next month.',mode:'Direct reply',direction:'Check shipping'});
    assert.ok(calls[0].signal.aborted);
    slow.resolve(details);
    await pending;
    assert.equal(of('detail').filter(m=>m.status==='ready').length,0);
    if(change==='source'){
      await expand(id);
      assert.equal(of('detail').at(-1).status,'expired');
      assert.equal(calls.length,1);
    }
    if(change==='pause'){
      await expand(id);
      assert.equal(calls.length,1);
      session.receive({type:'resume'});
      await new Promise(setImmediate);
      await expand(id);
      assert.equal(of('detail').at(-1).status,'ready');
    }
  });
}

test('other sessions and evicted snapshots cannot start a request, Reply now stays complete',async t=>{
  const {turn,session,expand,calls,bus,of}=fixture(t,{
    ask:async c=>c.control.requested?{...reply(c.recent.at(-1)),card:{...reply(c.recent.at(-1)).card,...details}}:reply(c.recent.at(-1))
  });
  const id=await turn(question);
  const other=fixture(t);
  await other.expand(id);
  assert.equal(other.calls.length,0);
  for(let i=0;i<32;i++)await turn('Decision '+i);
  await expand(id);
  assert.equal(calls.length,0);
  assert.equal(session.details.size,32);
  assert.equal(of('detail').at(-1).status,'expired');
  const idle=once(bus,'idle');
  session.receive({type:'reply'});
  await idle;
  assert.equal(of('advice').at(-1).detailId,undefined);
  assert.deepEqual(of('advice').at(-1).card.alternatives,details.alternatives);
});

test('two pending expansions cap optional work without delaying an independent reply',async t=>{
  const slow=defer();
  const {turn,expand,calls,of}=fixture(t,{detail:()=>slow.promise});
  const first=expand(await turn(question));
  const second=expand(await turn(risk));
  const third=await turn('What else does the clone share?');
  await expand(third);
  assert.equal(of('detail').at(-1).status,'busy');
  assert.equal(calls.length,2);
  assert.equal(of('advice').length,3);
  slow.resolve(details);
  await Promise.all([first,second]);
  await expand(third);
  assert.equal(of('detail').at(-1).status,'ready');
});

test('wait and writer silence retain validated memory without creating any expandable reply',async t=>{
  const {session,turn,of}=fixture(t,{
    decide:async(stage,context)=>({decision:context.recent.length===1?'wait':'invite_solLow',problem:question,objective:null}),
    ask:async()=>({card:null,facts:[risk],open:[question]})
  });
  await turn(question);
  assert.equal(session.problem,question);
  await turn(risk);
  assert.equal(of('advice').length,0);
  assert.equal(session.details.size,0);
  assert.deepEqual(session.memory,{facts:[risk],open:[question],prior:[]});
});
