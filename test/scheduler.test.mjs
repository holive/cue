import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { Session } from '../session.mjs';

const restore='How can we restore a backup without touching production?';
const email='That database still uses the live email service. Can we start the restore now?';
const quiet={facts:[],open:[],card:null};
const reply=(evidence,title='Restore in isolation')=>({...quiet,card:{
  title,evidence,reference:0,body:'Check the target first.',say:'Which target?',
  why:'Avoid live side effects.',alternatives:['Use a copy','Wait for a sandbox']
}});

// Run real Session deadlines in order, draining promise continuations between
// timers. No wall-clock sleeps, and no overrides to production scheduling.
function clock(t) {
  let now=0;
  const timers=new Set();
  t.mock.method(Date,'now',()=>now);
  t.mock.method(performance,'now',()=>now);
  t.mock.method(globalThis,'setTimeout',(callback,ms)=>{
    const timer={callback,at:now+ms,unref(){return this}};
    timers.add(timer);
    return timer;
  });
  t.mock.method(globalThis,'clearTimeout',timer=>timers.delete(timer));
  return async target=>{
    assert.ok(target>=now);
    for(;;){
      await flush();
      const next=[...timers].sort((a,b)=>a.at-b.at)[0];
      if(!next || next.at>target)break;
      timers.delete(next);
      now=next.at;
      next.callback();
    }
    now=target;
  };
}

function fixture(t,handlers={}) {
  const at=clock(t),calls=[],events=[];
  function invoke(stage,context,signal,usage){
    const call={stage,context,signal,at:Date.now(),usage};
    calls.push(call);
    return handlers[stage]?.(call);
  }
  const engine={
    ready:handlers.ready??(async()=>'fixture'),
    decide:invoke,ask:(...args)=>invoke('answer',...args)
  };
  const s=new Session(event=>events.push({...event,at:Date.now()}),{engine});
  t.after(()=>s.end());
  s.receive({type:'start',input:'script',advice:true});
  return {s,at,calls,events,of:type=>events.filter(e=>e.type===type)};
}

const later=(ms,value)=>new Promise(resolve=>setTimeout(()=>resolve(value),ms));

for(const [offset,original] of [[-100,6100],[100,19900],[1000,19000]]){
  test(`display boundary ${offset} ms (original wait ${original} ms)`,async t=>{
    const {s,at,calls,of}=fixture(t,{
      monitor:()=>later(2000,'invite_solMedium'),
      answer:({context})=>later(4000,context.recent.length===1?reply(restore):reply(email,'Disable outbound email')),
      review:()=>'show'
    });
    s.final(restore);
    const arrival=7800+offset;
    await at(arrival);
    s.final(email);
    await at(60000);
    const monitors=calls.filter(c=>c.stage==='monitor');
    const wait=monitors[1].at-arrival;
    t.diagnostic(JSON.stringify({wait,calls:calls.map(c=>[c.stage,c.at]),cards:of('advice').map(e=>e.at)}));
    assert.equal(of('advice')[0].at,7800);
    assert.equal(monitors.length,2);
    assert.equal(monitors[1].context.recent.at(-1),email);
    const expected=process.env.CUE_SCHEDULER_BASELINE==='1'?original:1800;
    assert.equal(wait,expected);
    assert.deepEqual(of('advice').map(e=>e.at),[7800,arrival+expected+6000]);
    assert.equal(of('thinking').length,offset<0?5:4);
  });
}

const paraphrase='Can we restore without changing production?';
const correction='Correction, we need to test an export instead.';
const resolved='We confirmed outbound email is disabled for the test.';
const partial='We confirmed the database is isolated.';

for(const [text,verdict] of [[paraphrase,'show'],[correction,'drop_contradicted'],[resolved,'drop_answered']]){
  for(const offset of [-100,100,1000]){
    test(`${verdict} at display offset ${offset} ms, no repeat or revival`,async t=>{
      const {s,at,calls,of}=fixture(t,{
        monitor:({context})=>later(2000,context.recent.length===1?'invite_solMedium':'wait'),
        answer:({context})=>later(4000,reply(context.recent[0])),review:()=>verdict
      });
      s.final(text===resolved?email:restore);
      const arrival=7800+offset;
      await at(arrival);
      s.final(text);
      await at(60000);
      const checks=calls.filter(c=>c.stage==='monitor');
      assert.deepEqual(checks.map(c=>c.at),[1800,arrival+1800]);
      assert.equal(checks[1].context.recent.at(-1),text);
      const shown=offset>0 || verdict==='show';
      assert.equal(of('advice').length,Number(shown));
      assert.equal(!!checks[1].context.lastReply,shown);
      assert.equal(of('superseded').length,Number(!shown));
      assert.equal(calls.filter(c=>c.stage==='answer').length,1);
    });
  }
}

for(const [result,event] of [[quiet,'quiet'],[reply('invented'),'rejected']]){
  test(`${event} does not postpone fresh speech or schedule a silent retry`,async t=>{
    const {s,at,calls,of}=fixture(t,{
      monitor:({context})=>context.recent.length===1?'invite_solLow':'wait',
      answer:()=>result
    });
    s.final(restore);
    await at(1900);
    s.final(email);
    await at(60000);
    assert.equal(of(event).length,1);
    assert.deepEqual(calls.map(c=>c.at),[1800,1800,3700]);
    assert.equal(of('advice').length,0);
  });
}

for(const ending of [null,resolved,partial]){
  test(`slow restore, 3 s decision window: ${ending??'no answer'}`,async t=>{
    const {s,at,calls,of}=fixture(t,{
      monitor:({context})=>later(100,context.recent.length<=2?'invite_solMedium':'wait'),
      answer:({context})=>context.recent.length===1
        ? later(18000,{...reply(restore),facts:['Obsolete']}) // Deliberately ignores abort.
        : later(800,reply(email,'Disable outbound email')),
      review:({context})=>later(100,context.newer.includes(resolved)?'drop_answered':'show')
    });
    s.final(restore);
    await at(2000);
    s.final(email);
    await at(4500);
    if(ending)s.final(ending);
    await at(5000);
    assert.equal(calls[1].signal.aborted,true);
    assert.equal(calls[2].stage,'monitor');
    assert.equal(calls[2].context.recent.at(-1),email);
    assert.equal(calls[2].at,3800);
    const expected=ending===resolved?[]:['Disable outbound email'];
    assert.deepEqual(of('advice').map(e=>e.card.title),expected);
    assert.deepEqual(of('advice').map(e=>e.elapsed),ending===resolved?[]:[ending?1000:900]);
    if(ending)assert.deepEqual(calls[4].context.newer,[ending]);
    await at(60000);
    assert.deepEqual(s.memory.prior,expected);
    assert.deepEqual(s.memory.facts,[]);
    assert.equal(calls.length,ending?6:4);
    assert.equal(of('advice').length,expected.length);
  });
}

test('a slow check can be replaced once, without stale memory, lost speech or unbounded overlap',async t=>{
  const {s,at,calls,of}=fixture(t,{
    monitor:({context})=>context.recent.length===1
      ? later(9000,{decision:'invite_solLow',problem:restore})
      : later(14000,{decision:'wait',problem:email})
  });
  s.final(restore);
  await at(1801);
  s.final(email);
  await at(3601);
  assert.deepEqual(calls.map(c=>c.at),[1800,3601]);
  assert.ok(calls[0].signal.aborted);
  assert.equal(calls[1].context.freshCount,2);
  await at(3700);
  s.final('Okay.');
  await at(17000);
  assert.equal(calls.length,2);
  assert.equal(of('idle').length,0);
  assert.equal(s.problem,undefined);
  await at(60000);
  assert.deepEqual(calls.map(c=>c.stage),['monitor','monitor','monitor']);
  assert.equal(calls[2].context.freshCount,1);
  assert.equal(s.problem,email);
  assert.equal(of('memory')[0].problem.segment,2);
});

test('a late review cannot approve a draft after a new invitation',async t=>{
  const {s,at,calls,of}=fixture(t,{
    monitor:()=> 'invite_solMedium',
    answer:({context})=>context.recent.length===1?later(500,reply(restore)):reply(email,'Block outbound email'),
    review:()=>later(10000,'show')
  });
  s.final(restore);
  await at(2100);
  s.final(email);
  await at(60000);
  assert.deepEqual(calls.map(c=>c.stage),['monitor','answer','review','monitor','answer']);
  assert.equal(calls[3].at,3900);
  assert.ok(calls[2].signal.aborted);
  assert.deepEqual(s.memory.prior,['Block outbound email']);
  assert.equal(of('advice').length,1);
});

test('a minute of filler coalesces without starving a draft or polling afterward',async t=>{
  const {s,at,calls,of}=fixture(t,{
    monitor:({context})=>context.recent.length===1?'invite_solLow':'wait',
    answer:()=>later(11000,reply(restore)),review:()=>'show'
  });
  s.final(restore);
  for(let i=0;i<60;i++){
    await at(2000+i*1000);
    s.final('Right.');
  }
  await at(120000);
  assert.deepEqual(calls.filter(c=>c.stage==='monitor').map(c=>c.at),
    [1800,8000,14000,20000,26000,32000,38000,44000,50000,56000,62000]);
  assert.equal(calls.length,13);
  assert.equal(calls[1].signal.aborted,false);
  assert.deepEqual(of('advice').map(e=>e.at),[12800]);
  assert.equal(of('idle').some(e=>e.at<12800),false);
});

test('sustained invitations let the replacement finish and refresh the next writer',async t=>{
  const {s,at,calls,of}=fixture(t,{
    monitor:()=> 'invite_solMedium',
    answer:({signal,context})=>{
      if(context.recent.length===1)return new Promise(resolve=>{
        signal.addEventListener('abort',()=>resolve(quiet),{once:true});
      });
      return later(9000,reply(email,'Block outbound email'));
    },
    review:()=>'show'
  });
  s.final(restore);
  await at(1900);
  s.final(email);
  await at(3800);
  s.final('What about outgoing notifications?');
  await at(7801);
  s.final('The database is isolated.');
  await at(12000);
  assert.deepEqual(calls.map(c=>c.at),[1800,1800,3700,3700,7800]);
  await at(60000);
  const writers=calls.filter(c=>c.stage==='answer');
  assert.deepEqual(writers.map(c=>c.signal.aborted),[true,false,false]);
  assert.equal(writers[2].context.recent.length,4);
  assert.equal(writers[2].context.memory.lastReply.title,'Block outbound email');
  assert.deepEqual(of('advice').map(e=>e.at),[12700]);
  assert.deepEqual(of('quiet').map(e=>e.duplicate),[true]);
});

test('after two quick starts a depleted budget can defer a third burst past a short decision',async t=>{
  const {s,at,calls}=fixture(t,{monitor:()=>'wait'});
  for(const time of [0,1801,3602,7801]){
    await at(time);
    s.final('One more point.');
  }
  await at(60000);
  assert.deepEqual(calls.map(c=>c.at),[1800,3601,7800,13800]);
});

for(const control of [
  {type:'pause'},{type:'end'},{type:'source',name:'New',body:'Other notes'},
  {type:'steer',direction:'Avalie o risco',mode:'Direct reply'}
]){
  test(`${control.type} cancels both jobs and blocks late advice and memory`,async t=>{
    const {s,at,calls,of,events}=fixture(t,{
      monitor:({at})=>at===1800?'invite_solLow':at===3800
        ? later(6000,{decision:'invite_solLow',objective:email}):'wait',
      answer:()=>later(8000,reply(restore))
    });
    s.final(restore);
    await at(2000);
    s.final(email);
    await at(3900);
    assert.equal(calls.length,3);
    s.receive(control);
    assert.ok(calls.every(c=>c.signal.aborted));
    if(control.type==='pause')s.receive({type:'resume'});
    await at(60000);
    assert.equal(of('advice').length,0);
    assert.equal(s.objective,undefined);
    if(control.type==='end'){
      assert.equal(events.at(-1).type,'ended');
      assert.equal(calls.length,3);
    }else{
      assert.equal(calls.length,4);
      assert.equal(calls[3].context.freshCount,2);
      if(control.direction)assert.equal(calls[3].context.control.direction,control.direction);
      if(control.body)assert.deepEqual(s.memory.prior,[]);
    }
  });
}

test('reconnect counts the queued burst and manual Reply now still skips monitoring',async t=>{
  let attempts=0;
  const {s,at,calls,of}=fixture(t,{
    ready:async()=>{
      if(!attempts++)throw Object.assign(Error(),{transient:true});
      return 'fixture';
    },
    monitor:()=>'wait',answer:()=>reply(restore)
  });
  s.final(restore);
  await at(3100);
  s.receive({type:'reply'});
  await at(60000);
  assert.deepEqual(calls.map(c=>[c.stage,c.at]),[['monitor',3000],['answer',3100]]);
  assert.equal(calls[1].context.control.requested,true);
  assert.equal(of('retry').length,1);
  assert.equal(of('advice').length,1);
});
