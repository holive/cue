import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {Session} from '../session.mjs';
import {tiers} from '../luna.mjs';
import {cases,freeze,verifiedRevision} from '../evals/anticipation/probe.mjs';
import {mask,score} from '../evals/anticipation/score.mjs';

const first='The tank holds 30 liters and the order requires 42 liters.';
const next='Can we ship it in one tank?';
const issue='The hot backup has the live API key. Can we start the test now?';
const result=(title,evidence)=>({facts:['Unverified guess'],open:['Unverified question'],
  card:{title,body:title,evidence,reference:0}});
const approved={approve:true,quote:'one tank'};
const privateDraft=result('Short by twelve',first);

async function meeting(t,{variant='solMedium',profile='conversation',decision='invite_solMedium',
    monitor,review=()=>approved,draft=()=>privateDraft,ready=true}={}){
  let now=0;
  const timers=new Set(),events=[],calls=[];
  t.mock.method(Date,'now',()=>now);
  t.mock.method(performance,'now',()=>now);
  t.mock.method(globalThis,'setTimeout',(run,ms)=>{
    const timer={run,at:now+ms,unref(){return this}};
    timers.add(timer);
    return timer;
  });
  t.mock.method(globalThis,'clearTimeout',timer=>timers.delete(timer));
  async function at(target){
    for(;;){
      await flush();
      const timer=[...timers].sort((a,b)=>a.at-b.at)[0];
      if(!timer||timer.at>target)break;
      timers.delete(timer);
      now=timer.at;
      timer.run();
    }
    now=target;
  }
  const engine={
    ready:async()=>'fixture',
    routes:Object.fromEntries(Object.keys(tiers).map(k=>[k,k])),
    async decide(stage,context,signal){
      calls.push({stage,context,signal,at:now});
      return monitor?.(context)??(context.recent.length===1?'wait':decision);
    },
    async ask(context,signal,usage,tier,primary){
      const early=session.anticipation?.item?.job.signal===signal;
      calls.push({stage:early?'draft':'answer',context,signal,tier,primary,at:now});
      if(early){usage(22);return draft()}
      return {facts:[],open:[],card:{...result('Current answer',context.recent.at(-1)).card,
        say:'Confirm the constraint',why:'It matters',alternatives:['One','Two']}};
    },
    async infer(task,context,signal,usage){
      calls.push({stage:'verify',context,signal,at:now});
      usage(12);
      return review(context);
    },
    async detail(context,signal,usage,tier){
      calls.push({stage:'detail',context,tier});
      return {say:'Ask',why:'Reason',alternatives:['One','Two']};
    }
  };
  const session=new Session(e=>events.push({...e,at:now}),{engine,anticipate:variant});
  t.after(()=>session.end());
  session.receive({type:'start',input:'script',profile,advice:ready});
  await flush();
  return {session,at,calls,events,of:type=>events.filter(e=>e.type===type)};
}

for(const variant of ['solMedium','astraMedium']){
  test(variant+' private work needs new evidence and independent invitation, keeps details and skips speculative memory',async t=>{
    const {session,at,calls,of,events}=await meeting(t,{variant});
    session.final(first);
    await at(4000);
    assert.deepEqual(calls.map(c=>c.stage),['draft','monitor']);
    assert.equal(calls[0].tier,variant);
    assert.deepEqual(session.memory,{facts:[],open:[],prior:[]});
    assert.doesNotMatch(JSON.stringify(events),/Short by twelve|Unverified/);
    session.final(next);
    await at(8000);
    assert.deepEqual(calls.map(c=>c.stage),['draft','monitor','verify','monitor']);
    assert.equal(calls[2].context.candidate.title,privateDraft.card.title);
    assert.equal(calls[2].context.candidate.note,undefined);
    for(const c of calls.filter(c=>c.stage==='monitor'))
      assert.doesNotMatch(JSON.stringify(c.context),/Short by twelve|Unverified/);
    assert.deepEqual(of('usage').map(e=>[e.stage,e.tokens]),[['background',22],['background',12]]);
    const [display]=of('advice');
    assert.equal(display.early,true);
    assert.equal(display.at,5800);
    assert.equal(display.model,tiers[variant].model);
    assert.deepEqual(session.memory.prior,[privateDraft.card.title]);
    assert.deepEqual(session.memory.facts,[]);
    assert.deepEqual(session.memory.open,[]);
    await session.receive({type:'detail',detailId:display.detailId});
    assert.equal(calls.at(-1).tier,variant);
    assert.deepEqual(calls.at(-1).context.recent,[first,next]);
  });
}

for(const [name,options] of [
  ['off',{variant:null}],['invalid opt-in',{variant:'yes'}],['Solo',{profile:'solo'}],['transcript only',{ready:false}]
]){
  test(name+' starts no private inference',async t=>{
    const {session,at,of}=await meeting(t,options);
    session.final(first);
    await at(2500);
    assert.equal(of('background').length,0);
  });
}

test('nonnumeric urgent technical question follows A without speculation',async t=>{
  const {session,at,calls}=await meeting(t,{monitor:()=>'invite_solMedium'});
  session.final(issue);
  await at(2000);
  assert.deepEqual(calls.map(c=>[c.stage,c.at]),[['monitor',1800],['answer',1800]]);
});

for(const [name,options] of [
  ['review veto',{review:()=>({approve:false,quote:next})}],
  ['missing new evidence',{review:()=>({approve:true,quote:first})}],
  ['old quote invalid',{draft:()=>result('Guess','invented')}],
  ['draft failure',{draft:()=>{throw Error('private')}}],
  ['review failure',{review:()=>{throw Error('private')}}],
  ['tier too low',{decision:'invite_astraHigh'}],
  ['title duplicate',{}]
]){
  test(name+' preserves the ordinary invite and starts the current writer immediately',async t=>{
    const {session,at,calls,of}=await meeting(t,options);
    if(name==='title duplicate')session.memory.prior.push(privateDraft.card.title);
    session.final(first);
    await at(4000);
    session.final(next);
    await at(8000);
    assert.equal(calls.at(-1).stage,'answer');
    assert.equal(calls.at(-1).at,5800);
    assert.equal(of('advice')[0].card.title,'Current answer');
    assert.equal(of('status').some(e=>e.failed),false);
  });
}

test('a stale monitor cannot promote a draft even if the later review approves',async t=>{
  let resume;
  const {session,at,calls,of}=await meeting(t,{monitor:()=>new Promise(r=>{resume=r})});
  session.final(first);
  await at(2100);
  session.final(next);
  await at(2200);
  resume('invite_solMedium');
  await at(5000);
  assert.equal(calls.at(-1).stage,'answer');
  assert.equal(of('advice')[0].card.title,'Current answer');
});

test('a review cannot reopen a resolved issue on wait',async t=>{
  const {session,at,of}=await meeting(t,{decision:'wait',review:()=>({approve:true,quote:'solved'})});
  session.final(first);
  await at(4000);
  session.final('We solved this, moving on.');
  await at(8000);
  assert.equal(of('advice').length,0);
  assert.equal(session.anticipation.item,null);
  assert.deepEqual(session.memory.prior,[]);
});

test('a pending review yields immediately to an urgent issue and cannot publish late',async t=>{
  let finish;
  const {session,at,of,calls}=await meeting(t,{review:()=>new Promise(r=>{finish=r})});
  session.final(first);
  await at(4000);
  session.final(issue);
  await at(5900);
  assert.ok(calls.find(c=>c.stage==='verify').signal.aborted);
  assert.equal(calls.at(-1).at,5800);
  finish({approve:true,quote:issue});
  await at(20000);
  assert.deepEqual(of('advice').map(e=>e.card.title),['Current answer']);
});

test('Reply now never waits on a private writer and bypasses monitoring',async t=>{
  let finish;
  const {session,at,of,calls}=await meeting(t,{draft:()=>new Promise(r=>{finish=r})});
  session.final(first);
  await at(50);
  session.receive({type:'reply'});
  await at(100);
  assert.ok(calls[0].signal.aborted);
  assert.deepEqual(calls.map(c=>[c.stage,c.at]),[['draft',0],['answer',50]]);
  assert.equal(calls[1].tier,'astraHigh');
  assert.equal(calls[1].primary,false);
  finish(privateDraft);
  await at(3000);
  assert.equal(of('advice').length,1);
});

for(const event of [{type:'source',name:'Test',body:first},{type:'steer',direction:'Cost',mode:'Direct reply'},
    {type:'pause'},{type:'end'}]){
  test(event.type+' aborts private work including uncooperative completions',async t=>{
    let finish;
    const {session,at,of,calls}=await meeting(t,{draft:()=>new Promise(r=>{finish=r})});
    session.final(first);
    await at(20);
    session.receive(event);
    assert.ok(calls[0].signal.aborted);
    finish(privateDraft);
    await at(2000);
    assert.equal(session.anticipation.item,null);
    assert.equal(of('advice').length,0);
    assert.ok(!session.memory?.prior.length);
  });
}

test('a rapid correction during verification discards the pair and enforces cooldown',async t=>{
  let finish;
  const {session,at,of,calls}=await meeting(t,{review:()=>new Promise(r=>{finish=r}),decision:'wait'});
  session.final(first);
  await at(400);
  session.final(next);
  await at(600);
  session.final('Correction, it holds 50 liters. This is settled.');
  assert.ok(calls[1].signal.aborted);
  finish(approved);
  await at(12000);
  session.final(first);
  await at(30000);
  assert.equal(of('background').length,2);
  session.final(first);
  await at(32000);
  assert.equal(of('background').length,3);
  assert.equal(of('advice').length,0);
});

test('a deadline inside the normal debounce prevents an approved late hit',async t=>{
  const {session,at,of,calls}=await meeting(t);
  session.final(first);
  await at(14000);
  session.final(next);
  await at(16000);
  assert.equal(calls.at(-1).stage,'answer');
  assert.equal(of('advice')[0].card.title,'Current answer');
});

for(const name of ['private-name.md','']){
 test('private review sees only note text with '+(name?'a named':'an unnamed')+' source',async t=>{
  const note='Maximum tank capacity is 30 liters.';
  const {session,at,calls,of}=await meeting(t,{draft:()=>({...privateDraft,card:{...privateDraft.card,reference:1}})});
  session.receive({type:'source',name,body:note});
  session.final(first);
  await at(4000);
  session.final(next);
  await at(7000);
  assert.doesNotMatch(JSON.stringify(calls.map(c=>c.context)),/private-name/);
  assert.equal(calls.find(c=>c.stage==='verify').context.candidate.note,note);
  const cited=of('advice')[0].card.note;
  assert.deepEqual([cited.name,cited.line,cited.text],[name,1,note]);
  assert.equal(of('advice')[0].card.evidence,first);
 });
}

test('new speech that brings in another relevant excerpt forces the current writer',async t=>{
  const {session,at,calls,of}=await meeting(t);
  session.receive({type:'source',name:'private-name.md',body:'Shipping approval requires permits.'});
  session.final(first);
  await at(4000);
  session.final('Which permits do we need for shipping approval?');
  await at(6000);
  assert.equal(calls.at(-1).stage,'answer');
  assert.equal(calls.at(-1).context.excerpts.length,1);
  assert.equal(of('advice')[0].card.title,'Current answer');
});

test('replay gates preserve misses, distinguish timing, and charge unused private work',()=>{
  assert.equal(verifiedRevision({freeze}),'current');
  assert.throws(()=>verifiedRevision({freeze:'unrelated revision'}));
  const rows=cases.flatMap(({id,lines,end},k)=>['A','S','X'].map(variant=>{
    const arrivals=lines.map(([at])=>at);
    const heard=k===0?2:k===1?1:k===2?3:2;
    const show=k<3||k===3&&variant==='X';
    const cards=show?[{heard,at:arrivals[heard-1]+500,early:variant!=='A',card:{body:'Test'}}]:[];
    const calls=variant==='A'?[]:[{stage:'draft',ms:123,tokens:k===3?null:10,result:k===3?'canceled':'card'}];
    return {id,variant,arrivals,cards,errors:[],retries:0,calls,duration:end};
  }));
  const {key,packet}=mask(rows);
  assert.ok(packet.every(p=>!('id' in p||'variant' in p||'at' in p)));
  const grades=packet.map(({token})=>({token,marks:'1111',stale:false,duplicate:false,reason:'Fixture'}));
  const {A,S,X}=score(rows,key,grades);
  assert.deepEqual(A.hits,{spool:500});
  assert.equal(A.earlyHits,0);
  assert.equal(S.earlyHits,1);
  assert.equal(S.late,1);
  assert.equal(S.premature,1);
  assert.equal(X.disturbed,1);
  assert.equal(X.precision,.25);
  assert.equal(X.waste.calls,5);
  assert.equal(X.waste.missing,1);
  assert.equal(X.quiet.tokensPerMin,null);
  assert.throws(()=>score(rows,key,grades.slice(1)));
});

test('independent capacity, whole-trip and worst-zone checks support the three critical labels',()=>{
  const numbers=id=>cases.find(c=>c.id===id).lines[0][1].match(/\d+/g).map(Number);
  const [incoming,disk,capacity,seconds]=numbers('spool');
  assert.equal((incoming-disk)*seconds-capacity,200);
  assert.equal(Math.round(capacity/(incoming-disk)),39);
  const [boxes,order,trips]=numbers('lotes');
  assert.equal(order-boxes*trips,1);
  assert.equal(Math.ceil(order/boxes),trips+1);
  const [votes,minimum,largest]=numbers('quorum');
  assert.ok(votes-largest<minimum);
  assert.ok([2,2,1].every(loss=>votes-loss>=minimum));
});
