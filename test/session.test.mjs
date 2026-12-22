import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createDemoServer } from '../server.mjs';
import { script, Session } from '../session.mjs';

test('same-origin replay lifecycle and limits', async t => {
  const server = createDemoServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const host = '127.0.0.1:'+server.address().port;
  const connect = (origin='http://'+host)=>new WebSocket('ws://'+host+'/session',{origin});
  await assert.rejects(once(connect('https://example.org'),'open'));
  const ws = connect(), events=[];
  ws.on('message', data=>events.push(JSON.parse(data)));
  await once(ws,'open');
  for(const type of ['start','pause','next','resume','next','end'])
    ws.send(JSON.stringify({type,input:'script',advice:false}));
  await once(ws,'close');
  assert.deepEqual(events.filter(e=>e.type==='final').map(e=>e.text),[script[0]]);
  assert.equal(events.at(-1).type,'ended');
  const big=connect();
  await once(big,'open');
  big.send('x'.repeat(420001));
  assert.equal((await once(big,'close'))[0],1009);
});

const tick=()=>new Promise(resolve=>setTimeout(resolve,12));
const direction='Challenge my assumptions about the deadline';
const card={title:'Can the date move?',body:'Confirm flexibility.',why:'The scope changed.',alternatives:['Delay to reduce risk','Cut scope to save time'],evidence:'Only the trial is due Friday.',reference:0};
const answer={facts:[card.evidence],open:[],card};
const start={type:'start',input:'correction',advice:true};
const next={type:'next'};
function fixture(ask){
  const events=[];
  const session=new Session(e=>events.push(e),{engine:{ready:async()=>'fixture',ask},delay:0,interval:0});
  session.receive(start);
  return {session,events};
}

test('correction, mid-speech direction, memory, silence and duplicate suppression',async()=>{
  const calls=[];
  const {session,events}=fixture(async context=>{
    calls.push(context);
    if(calls.length===1)return {facts:[context.recent[0]],open:['What is due Friday?'],card:null};
    if(calls.length===4)return {...answer,card:null};
    return answer;
  });
  session.receive(next);
  await tick();
  session.receive(next);
  session.receive({type:'steer',mode:'Check assumptions',direction});
  session.receive(next);
  await tick();
  assert.equal(calls[1].control.direction,direction);
  assert.equal(calls[1].recent.at(-1),card.evidence);
  assert.deepEqual(calls[1].memory.facts,['We need everything Friday.']);
  assert.deepEqual(session.memory.facts,[card.evidence]);
  assert.deepEqual(session.memory.open,[]);
  session.final('Thanks');
  await tick();
  session.final('Coffee?');
  await tick();
  assert.equal(events.filter(e=>e.type==='advice').length,1);
  session.end();
});

test('stale source, conflicting references, General and End',async()=>{
  const pending=[];
  const {session,events}=fixture((context,signal)=>new Promise(resolve=>pending.push({context,signal,resolve})));
  const source=(name,body)=>session.receive({type:'source',name,body});
  source('A','Trial due Friday.\nUnrelated.');
  for(let i=0;i<3;i++)session.receive(next);
  await tick();
  assert.deepEqual(pending[0].context.excerpts,['Trial due Friday.']);
  source('B','Trial due Monday.');
  assert.ok(pending[0].signal.aborted);
  const cited={...answer,card:{...card,reference:1}};
  pending[0].resolve(cited);
  await tick();
  assert.deepEqual(pending[1].context.excerpts,['Trial due Monday.']);
  pending[1].resolve(cited);
  await tick();
  source('General','');
  await tick();
  assert.deepEqual(pending[2].context.excerpts,[]);
  assert.deepEqual(pending[2].context.memory.prior,[]);
  pending[2].resolve(answer);
  await tick();
  assert.deepEqual(events.filter(e=>e.type==='advice').map(e=>e.card.note?.name),['B',undefined]);
  session.final('Anything else?');
  await tick();
  session.end();
  pending[3].resolve(answer);
  await tick();
  assert.equal(events.at(-1).type,'ended');
  assert.deepEqual(session.recent,[]);
});

test('malformed evidence and references cannot reach the screen', async()=>{
  for(const invalid of [{evidence:'invented'},{reference:1},{title:'x'.repeat(101)}]){
    const {session,events}=fixture(async()=>({...answer,card:{...card,...invalid}}));
    for(let i=0;i<3;i++)session.receive(next);
    await tick();
    assert.equal(events.some(e=>e.type==='advice'),false);
    session.end();
  }
});

test('speech during thinking gets an updated card without a full cooldown', async t=>{
  let release;
  const calls=[];
  const {session,events}=fixture(async context=>{
    calls.push(context);
    if(calls.length===1)await new Promise(resolve=>{release=resolve});
    return answer;
  });
  t.after(()=>session.end());
  session.services.interval=45000;
  session.services.catchUp=0;
  session.receive(next);
  await tick();
  assert.ok(events.some(e=>e.type==='thinking'));
  session.receive(next);
  session.receive(next);
  release();
  await tick();
  assert.equal(events.filter(e=>e.type==='advice').length,1);
  assert.equal(calls.length,2);
  assert.equal(calls[1].recent.at(-1),card.evidence);
});

test('continued speech updates a running turn and silence is explicit',async t=>{
  let deliver,update;
  const {session,events}=fixture(async (context,signal,usage,register)=>{
    register(async data=>{update=data});
    return new Promise(resolve=>{deliver=resolve});
  });
  t.after(()=>session.end());
  session.receive(next);
  await tick();
  session.receive(next);
  session.receive(next);
  await tick();
  assert.equal(update.recent.at(-1),card.evidence);
  deliver({...answer,card:null});
  await tick();
  assert.equal(events.filter(e=>e.type==='thinking').length,1);
  assert.ok(events.some(e=>e.type==='quiet'));
});
