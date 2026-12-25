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

function fixture(t,overrides={}){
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
  const session=new Session(msg=>{events.push(msg);bus.emit(msg.type,msg)},{delay:0,interval:0,engine});
  t.after(()=>session.end());
  session.receive({type:'start',profile:'conversation',input:'script',advice:true});
  const of=type=>events.filter(e=>e.type===type);
  const turn=async text=>{
    const idle=once(bus,'idle');
    session.final(text);
    await idle;
    return of('advice').at(-1)?.detailId;
  };
  const expand=detailId=>session.receive({type:'detail',detailId});
  return {session,calls,of,turn,expand,bus};
}

test('production prompts split only automatic Conversation, preserving both full writers',async()=>{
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
