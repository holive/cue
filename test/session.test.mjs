import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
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
const card={say:'Can we move Friday?',title:'Can the date move?',body:'Confirm flexibility.',why:'The scope changed.',alternatives:['Delay to reduce risk','Cut scope to save time'],evidence:'Only the trial is due Friday.',reference:0};
const answer={facts:[card.evidence],open:[],card};
const start={type:'start',input:'correction',advice:true};
const next={type:'next'};
function fixture(ask,decide=async stage=>stage==='monitor'?'invite':'drop'){
  const events=[];
  const session=new Session(e=>events.push(e),{engine:{ready:async()=>'fixture',decide,ask},delay:0,interval:0});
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

test('connecting counts toward both the quiet window and the six-second burst cap',async t=>{
  let now=1000;
  t.mock.method(Date,'now',()=>now);
  const {session,events}=fixture(assert.fail);
  t.after(()=>session.end());
  delete session.services.delay;
  session.receive(next);
  now+=1200;
  session.receive({type:'keep'});
  await Promise.resolve();
  assert.equal(events.at(-1).wait,600);
  now+=4500;
  session.receive(next);
  assert.equal(events.at(-1).wait,300);
});

test('speech during thinking gets an updated card without a full cooldown', async t=>{
  let release;
  let now=1000;
  t.mock.method(Date,'now',()=>now);
  const calls=[];
  const {session,events}=fixture(async context=>{
    calls.push(context);
    if(calls.length===1)await new Promise(resolve=>{release=resolve});
    return calls.length===1 ? {...answer,card:{...card,evidence:context.recent[0]}} : answer;
  });
  t.after(()=>session.end());
  session.services.interval=45000;
  session.services.catchUp=0;
  session.receive(next);
  await tick();
  assert.ok(events.some(e=>e.type==='thinking'));
  delete session.services.delay;
  session.receive(next);
  session.receive(next);
  now+=2000;
  release();
  await tick();
  assert.equal(events.filter(e=>e.type==='advice').length,1);
  assert.equal(calls.length,2);
  assert.equal(calls[1].recent.at(-1),card.evidence);
});

test('the monitor retains useful answers when speech elaborates, then Astra can choose silence',async t=>{
  let deliver;
  const checks=[];
  const {session,events}=fixture(async()=>new Promise(resolve=>{deliver=resolve}),
    async (stage,data)=>{checks.push({stage,data});return stage==='monitor'?'invite':'show'});
  t.after(()=>session.end());
  session.final(card.evidence);
  await tick();
  session.final('The manager will be there too.');
  deliver(answer);
  await tick();
  assert.deepEqual(checks.map(e=>e.stage),['monitor','review','monitor']);
  assert.deepEqual(checks[1].data.newer,['The manager will be there too.']);
  assert.equal(events.filter(e=>e.type==='advice').length,1);
  deliver({...answer,card:null});
  await tick();
  assert.ok(events.some(e=>e.type==='quiet'));
});

test('the monitor can wait without invoking Astra and Reply now bypasses the filter', async t=>{
  let calls=0;
  const {session,events}=fixture(async()=>{calls++;return answer},async()=>'wait');
  t.after(()=>session.end());
  session.final(card.evidence);
  await tick();
  assert.equal(calls,0);
  assert.equal(events.at(-2).type,'wait');
  session.receive({type:'reply'});
  await tick();
  assert.equal(calls,1);
  assert.ok(events.some(e=>e.type==='advice'));
});

test('source switch during relevance review blocks late approval',async t=>{
  let approve;
  const {session,events}=fixture(async()=>{
    session.final('More detail');
    return answer;
  },async stage=>stage==='monitor'?'invite':new Promise(resolve=>{approve=resolve}));
  t.after(()=>session.end());
  session.services.interval=45000;
  session.final(card.evidence);
  await tick();
  session.receive({type:'source',name:'Deadline',body:'Trial due Monday.'});
  approve('show');
  await tick();
  assert.equal(events.some(e=>e.type==='advice'),false);
});

test('direct reply by default, explicit follow-up bypasses cooldown and may repeat',async t=>{
  const contexts=[];
  const {session,events}=fixture(async context=>{contexts.push(context);return answer});
  t.after(()=>session.end());
  session.services.interval=45000;
  session.final(card.evidence);
  await tick();
  session.receive({type:'reply'});
  await tick();
  assert.equal(contexts[0].control.mode,'Direct reply');
  assert.equal(contexts[0].control.requested,false);
  assert.equal(contexts[1].control.requested,true);
  assert.deepEqual(events.filter(e=>e.type==='advice').map(e=>e.card.say),[card.say,card.say]);
});

test('warning, explicit keep, automatic pause, release and retirement',async t=>{
  const events=[];
  const s=new Session(e=>events.push(e),{idle:60,lead:40,retire:50,recognize:async()=>''});
  t.after(()=>s.end());
  s.receive({type:'start',input:'live',language:'pt',advice:false});
  s.samples(Buffer.alloc(3200,9));
  await new Promise(r=>setTimeout(r,30));
  assert.equal(events.at(-1).type,'warning');
  s.receive({type:'keep'});
  assert.equal(events.at(-1).type,'active');
  await new Promise(r=>setTimeout(r,75));
  assert.equal(s.paused,true);
  assert.equal(s.audio.frames.length,0);
  assert.equal(events.at(-1).type,'inactive');
  await new Promise(r=>setTimeout(r,60));
  assert.equal(s.closed,true);
});

test('background speech cannot extend the confirmation limit',async t=>{
  const s=new Session(()=>{},{idle:500,limit:55,lead:25});
  t.after(()=>s.end());
  s.receive({...start,advice:false});
  for(let i=0;i<6;i++){s.final('background');await tick()}
  assert.equal(s.paused,true);
  s.receive({type:'resume'});
  assert.equal(s.paused,false);
});

test('one transient retry, no infinite attempts and no retry for permanent failures',async t=>{
  for(const scenario of ['recover','down','permanent']){
    let calls=0;
    const {session,events}=fixture(async()=>{
      if(++calls===2 && scenario==='recover')return answer;
      throw Object.assign(Error('fixture'),{transient:scenario!=='permanent'});
    });
    t.after(()=>session.end());
    session.services.backoff=1;
    session.final(card.evidence);
    await new Promise(resolve=>setTimeout(resolve,35));
    assert.equal(calls,scenario==='permanent'?1:2);
    assert.equal(events.some(e=>e.type==='advice'),scenario==='recover');
    assert.equal(events.some(e=>e.failed),scenario!=='recover');
    assert.equal(session.closed,undefined);
  }
});

test('one listening tab and child release on disconnect',async t=>{
  let stopped=0;
  const engine={ready:async()=>'fixture',close:()=>stopped++};
  const server=createDemoServer({engine,recognize:async()=>''}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.shutdown());
  const host='127.0.0.1:'+server.address().port;
  async function listen(){
    const ws=new WebSocket('ws://'+host+'/session',{origin:'http://'+host});
    await once(ws,'open');
    ws.send(JSON.stringify({type:'start',input:'live',advice:true,language:'en'}));
    const [data]=await once(ws,'message');
    return [ws,JSON.parse(data)];
  }
  const [ws,first]=await listen();
  assert.equal(first.type,'started');
  const [,second]=await listen();
  assert.equal(second.type,'error');
  assert.equal(stopped,0);
  ws.close();
  await once(ws,'close');
  await tick();
  assert.ok(stopped>0);
});

test('idle server shuts down, but only after the open session ends',async t=>{
  const server=createDemoServer({serverIdle:120}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{if(server.listening)server.shutdown()});
  const host='127.0.0.1:'+server.address().port;
  const ws=new WebSocket('ws://'+host+'/session',{origin:'http://'+host});
  await once(ws,'open');
  ws.send(JSON.stringify({...start,advice:false}));
  await once(ws,'message');
  await new Promise(r=>setTimeout(r,140));
  assert.ok(server.listening);
  const closed=once(server,'close');
  ws.close();
  await closed;
  assert.equal(server.listening,false);
});

test('pause cancels a scheduled retry and resume renews the connection',async t=>{
  let calls=0,connections=0;
  const engine={
    ready:async()=>{connections++;return 'fixture'},decide:async()=>'invite',
    ask:async()=>{calls++;throw Object.assign(Error(),{transient:true})}
  };
  const s=new Session(()=>{},{engine,delay:0,interval:0,backoff:60});
  t.after(()=>s.end());
  s.receive(start);
  s.final('test');
  await tick();
  s.receive({type:'pause'});
  await new Promise(r=>setTimeout(r,75));
  assert.equal(calls,1);
  s.receive({type:'resume'});
  assert.equal(connections,2);
});

test('two minutes of uninterrupted voice produces automatic contributions without a question or a click', async t=>{
  const events=[],contexts=[];
  let segment=0;
  const s=new Session(e=>events.push(e),{
    delay:0,interval:0,
    recognize:async()=> 'Estamos migrando a tabela '+(++segment)+'.',
    engine:{
      ready:async()=>'fixture',decide:async()=>'invite',
      ask:async context=>{
        contexts.push(context);
        const evidence=context.recent.at(-1);
        return {facts:[],open:[],card:{...card,title:'Risco '+segment,body:'A versão antiga ainda lê a coluna.',say:'Vamos preservar a coluna.',evidence}};
      }
    }
  });
  t.after(()=>s.end());
  s.receive({type:'start',input:'live',language:'pt',advice:true});
  const voice=Buffer.alloc(3200,10);
  for(let i=0;i<1200;i++){
    s.samples(voice);
    if(i%50===49)await tick();
    if(i===299)assert.ok(events.some(e=>e.type==='advice'),'reply before the speaker stops');
  }
  assert.ok(contexts.length>=5);
  assert.ok(contexts.every(c=>!c.control.requested && !c.control.direction));
  assert.equal(events.filter(e=>e.type==='advice').length,contexts.length);
  assert.equal(events.filter(e=>e.type==='clear').length,0);
});

test('visible ongoing speech requires no periodic confirmation but silence still pauses',async t=>{
  const s=new Session(()=>{},{idle:100,limit:40,lead:20});
  t.after(()=>s.end());
  s.receive({...start,advice:false});
  s.receive({type:'visibility',visible:true});
  for(let i=0;i<6;i++){s.final('speaking');await tick()}
  assert.ok(!s.paused);
  await new Promise(r=>setTimeout(r,110));
  assert.ok(s.paused);
});

test('resume skips settled waits, replies and quiet results but still accepts Reply now and new speech',async t=>{
  let checks=0,replies=0;
  const {session,events}=fixture(async()=>++replies===1?answer:{...answer,card:null},
    async()=>++checks===1?'wait':'invite');
  t.after(()=>session.end());
  const resume=async()=>{
    const queued=events.filter(e=>e.type==='queued').length;
    session.receive({type:'pause'});
    session.receive({type:'resume'});
    await tick();
    assert.equal(events.filter(e=>e.type==='queued').length,queued);
  };
  session.final(card.evidence);
  await tick();
  await resume();
  session.receive({type:'reply'});
  await tick();
  assert.equal(events.filter(e=>e.type==='advice').length,1);
  await resume();
  session.final('We have more time.');
  await tick();
  await resume();
  assert.deepEqual([checks,replies],[2,2]);
});

test('identical controls preserve pending work, reply version and memory, changed notes reset them',async t=>{
  const job=new EventEmitter();
  const {session,events}=fixture(async(_,signal)=>{
    job.emit('started',signal);
    const [result]=await once(job,'result');
    return result;
  });
  t.after(()=>session.end());
  const steer={type:'steer',mode:'Check assumptions',direction};
  const source={type:'source',name:'Dates',body:'Only the trial is due Friday.'};
  session.receive(steer);
  session.receive(source);
  session.final(card.evidence);
  const [signal]=await once(job,'started');
  session.receive({...steer,version:3});
  session.receive({...source,version:4});
  assert.equal(signal.aborted,false);
  job.emit('result',answer);
  await tick();
  assert.equal(events.find(e=>e.type==='advice').version,4);
  session.receive(source);
  session.receive(steer);
  await tick();
  assert.deepEqual(session.memory.prior,[card.title]);
  assert.equal(events.filter(e=>e.type==='thinking').length,2);
  session.receive({...source,body:'The trial is due Monday.'});
  assert.deepEqual(session.memory.prior,[]);
  assert.equal(events.at(-1).type,'queued');
});

test('resume retries interrupted Solo speech as fresh at either stage',async t=>{
  for(const stage of ['monitor','answer']){
    const job=new EventEmitter();
    const counts=[];
    let first=true;
    const block=signal=>new Promise((_,reject)=>{
      first=false;
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      job.emit('interrupted');
    });
    const session=new Session(e=>{if(e.type==='advice')job.emit('finished')},{
      delay:0,interval:0,engine:{
        ready:async()=>'fixture',
        decide:async(_,context,signal)=>{
          counts.push(context.freshCount);
          return first&&stage==='monitor'?block(signal):'respond';
        },
        ask:async(_,signal)=>first?block(signal):answer
      }
    });
    t.after(()=>session.end());
    session.receive({...start,profile:'solo'});
    session.final(card.evidence);
    await once(job,'interrupted');
    session.receive({type:'pause'});
    session.receive({type:'resume'});
    await once(job,'finished');
    assert.deepEqual(counts,[1,1]);
  }
});

test('live noise never starts a check or supersedes an answer in progress',async t=>{
  const events=[],checks=[];
  const clips=['[BLANK_AUDIO]','(keyboard typing)','[background music]','[Music] Only the trial is due Friday.','(click)'];
  const job=new EventEmitter();
  const session=new Session(event=>{
    events.push(event);
    job.emit(event.type);
  },{delay:0,interval:0,recognize:async()=>clips.shift(),engine:{
    ready:async()=>'fixture',
    decide:async(stage,context)=>{checks.push({stage,context});return 'respond'},
    ask:async()=>{job.emit('answering');await once(job,'finish');return answer}
  }});
  t.after(()=>session.end());
  session.receive({type:'start',input:'live',language:'auto',advice:true});
  function clip(){
    for(let i=0;i<12;i++)session.samples(Buffer.alloc(3200,i<2?10:0));
  }
  for(let i=0;i<3;i++){
    clip();
    await once(job,'filtered');
  }
  assert.equal(session.segments,0);
  assert.equal(events.some(e=>e.type==='queued'),false);
  clip();
  await once(job,'answering');
  clip();
  await once(job,'filtered');
  job.emit('finish');
  await once(job,'idle');
  assert.equal(events.filter(e=>e.type==='advice').length,1);
  assert.equal(checks.length,1);
  assert.equal(checks[0].stage,'monitor');
  assert.deepEqual(checks[0].context.recent,['[Music] Only the trial is due Friday.']);
  assert.equal(checks[0].context.freshCount,1);
});
