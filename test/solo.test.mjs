import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../session.mjs';
import { schema,soloSchema } from '../advice.mjs';

const start={type:'start',input:'live',advice:true,language:'auto'};
function fixture(t,decisions,profile){
  const events=[],calls=[];
  let idle;
  const s=new Session(event=>{
    events.push(event);
    if(event.type==='idle')idle?.();
  },{
    delay:0,interval:0,recognize:async()=>'',
    engine:{
      ready:async()=>'fixture',
      decide:async()=>decisions.shift(),
      ask:async c=>{
        calls.push(structuredClone(c));
        return {facts:[],open:[],card:{title:'Check delivery IDs',body:'Compare retries.',why:'Retries can duplicate orders.',
          reference:0,evidence:c.recent.at(-1),alternatives:['Check logs','Compare order IDs'],...(profile==='conversation'?{say:'Can we compare IDs?'}:{})}};
      }
    }
  });
  t.after(()=>s.end());
  s.receive({...start,profile});
  return {s,events,calls,speak:text=>new Promise(resolve=>{idle=resolve;s.final(text)})};
}

test('Live defaults to Solo, holds across more speech and supports a spoken follow-up',async t=>{
  const {s,events,calls,speak}=fixture(t,['hold','invite','respond','respond','dismiss','respond']);
  assert.equal(events[0].profile,'solo');
  await speak('Espera, deixa eu terminar.');
  await speak('O pedido foi duplicado.');
  assert.equal(calls.length,0);
  assert.equal(s.control.holding,true);
  await speak('Pronto. O que você faria?');
  assert.equal(s.control.holding,false);
  await speak('Go deeper into the second option.');
  assert.equal(calls[1].memory.lastReply.alternatives[1],'Compare order IDs');
  assert.equal(events.filter(e=>e.type==='advice').length,2);
  assert.ok(events.filter(e=>e.type==='advice').every(e=>!('say' in e.card)));
  await speak('Forget that hypothesis.');
  await speak('What else could explain it?');
  assert.equal(calls[2].memory.dismissed.reply,'Check delivery IDs');
  assert.equal(calls[2].memory.lastReply,undefined);
  s.receive({type:'source',name:'General',body:''});
  assert.equal(s.memory.dismissed.reply,'Check delivery IDs');
  assert.equal(s.memory.lastReply.title,'Check delivery IDs');
  s.receive({type:'source',name:'Orders',body:'Order IDs are unique.'});
  assert.equal(s.memory.dismissed,undefined);
  assert.equal(s.memory.lastReply,undefined);
});

test('a request to wait during generation blocks the pending Solo response',async t=>{
  const {s,speak,events}=fixture(t,['invite','hold']);
  const original=s.engine.ask;
  s.engine.ask=async context=>{
    s.final('Hold on, let me finish.');
    return original(context);
  };
  await speak('How can we avoid duplicates?');
  assert.equal(s.control.holding,true);
  assert.ok(!events.some(e=>e.type==='advice'));
});

test('Conversation keeps its own schema and suggested wording across text steering',async t=>{
  const {s,speak,events,calls}=fixture(t,['invite'],'conversation');
  s.receive({type:'steer',mode:'Explore options',direction:'Check delivery risks'});
  await speak('The customer saw two orders.');
  assert.equal(calls[0].control.profile,'conversation');
  assert.equal(events.find(e=>e.type==='advice').card.say,'Can we compare IDs?');
  assert.equal(schema.properties.card.anyOf[1].required.includes('say'),true);
  assert.equal(soloSchema.properties.card.anyOf[1].required.includes('say'),false);
  assert.throws(()=>new Session(()=>{}).receive({...start,profile:'unknown'}));
});

test('programming replay is Solo, bilingual and independent of microphone and accounts',()=>{
  for(const language of ['auto','en','pt']){
    const events=[];
    const session=new Session(e=>events.push(e));
    session.receive({type:'start',input:'solo-demo',language,advice:false});
    assert.equal(events[0].profile,'solo');
    assert.equal(events[0].total,5);
    assert.equal(session.audio,undefined);
    assert.equal(session.engine,undefined);
    session.receive({type:'next'});
    session.receive({type:'pause'});
    session.receive({type:'next'});
    assert.equal(session.index,1);
    session.receive({type:'resume'});
    for(let i=0;i<6;i++)session.receive({type:'next'});
    assert.equal(events.filter(e=>e.type==='complete').length,1);
    const lines=events.filter(e=>e.type==='final').map(e=>e.text);
    assert.equal(lines.length,5);
    assert.match(lines[0],language==='pt'?/clique duplo/:/double click/);
    assert.match(lines[3],/PostgreSQL/);
    assert.match(lines[4],language==='pt'?/regressão/:/regression/);
    assert.ok(!events.some(e=>e.type==='advice'));
    session.end();
  }
  assert.throws(()=>new Session(()=>{}).receive({type:'start',input:'solo-demo',profile:'conversation',advice:false}));
});

test('programming replay sends only the lines reached so far to the Solo models',async t=>{
  const inspected=[],answered=[];
  const engine={
    ready:async()=>'fixture',
    decide:async(stage,context)=>{
      inspected.push(context);
      return inspected.length===1?'hold':'respond';
    },
    ask:async context=>{
      answered.push(context);
      return {facts:[],open:[],card:null};
    }
  };
  let resolve;
  const session=new Session(e=>{if(e.type==='idle')resolve()},{engine,delay:0,interval:0});
  t.after(()=>session.end());
  session.receive({type:'start',input:'solo-demo',language:'en',advice:true});
  for(let i=0;i<2;i++)await new Promise(done=>{resolve=done;session.receive({type:'next'})});
  assert.equal(inspected[0].recent.length,1);
  assert.equal(inspected[1].control.holding,true);
  assert.equal(answered.length,1);
  assert.equal(answered[0].control.profile,'solo');
  assert.equal(answered[0].recent.length,2);
  assert.doesNotMatch(JSON.stringify(answered),/PostgreSQL/);
});
