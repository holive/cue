import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, script } from '../session.mjs';

function conversation(t,decide,ask){
  const monitors=[],answers=[],events=[];
  let idle;
  const engine={
    ready:async()=>'fixture',
    decide:async(stage,context)=>{
      if(stage==='review')return 'show';
      monitors.push(context);
      return decide(context);
    },
    ask:async context=>{
      answers.push(context);
      return ask(context);
    }
  };
  const s=new Session(event=>{
    events.push(event);
    if(event.type==='idle')idle?.();
  },{engine,delay:0,interval:0});
  t.after(()=>s.end());
  s.receive({type:'start',input:'script',advice:true});
  const turn=(...items)=>new Promise(resolve=>{
    idle=resolve;
    for(const item of items)typeof item==='string'?s.final(item):s.receive(item);
  });
  return {s,turn,events,monitors,answers};
}

const quiet=facts=>({facts,open:[],card:null});
const suggestion=evidence=>({
  title:'Test one handoff',body:'Compare the wait before and after the change.',
  say:'Can we time it?',why:'The delay matters.',alternatives:['Time one case','Sample a week'],
  evidence,reference:0
});

test('Friday replay keeps the stated objective available when both transcript windows move on',async t=>{
  const facts=[script[0],script[2],'A trial is under discussion.'];
  const {turn,events,monitors,answers}=conversation(t,
    c=>[script[6],script[13]].includes(c.recent.at(-1))?'invite_solMedium':'wait',
    c=>({...quiet(facts),card:c.recent.at(-1)===script[6]?suggestion(script[6]):null}));
  for(let i=0;i<14;i++)await turn({type:'next'});
  assert.equal(monitors.length,14);
  assert.equal(answers.length,2);
  const last=monitors.at(-1);
  assert.deepEqual(last.recent,script.slice(9,14));
  assert.equal(last.freshCount,1);
  assert.deepEqual(last.facts,facts.slice(0,2));
  assert.deepEqual(last.prior,['Test one handoff']);
  assert.equal(last.lastReply,undefined);
  assert.deepEqual(answers[1].recent,script.slice(2,14));
  assert.deepEqual(answers[1].memory.facts,facts);
  assert.deepEqual(answers[1].memory.lastReply,{title:'Test one handoff',body:suggestion('').body});
  assert.equal(events.filter(e=>e.type==='advice').length,1);
});

test('quiet updates replace abandoned goals, zero fresh speech allows steering and a source switch clears facts',async t=>{
  const old='Queremos reduzir o tempo de espera.';
  const current='Agora só importa a autonomia.';
  const {turn,monitors,answers}=conversation(t,()=> 'invite_solMedium',
    c=>quiet([c.recent.at(-1)]));
  await turn(old);
  await turn('Esquece o prazo.',current);
  assert.equal(monitors[1].freshCount,2);
  assert.deepEqual(monitors[1].facts,[old]);
  await turn({type:'steer',mode:'Check assumptions',direction:'Avalie o critério'});
  assert.equal(monitors[2].freshCount,0);
  assert.deepEqual(monitors[2].facts,[current]);
  assert.deepEqual(answers[2].memory.facts,[current]);
  await turn({type:'source',name:'Equipe',body:'Avalie a autonomia.'});
  assert.equal(monitors[3].freshCount,0);
  assert.deepEqual(monitors[3].facts,[]);
  assert.deepEqual(answers[3].memory.facts,[]);
});

test('display approval after new speech does not commit outdated Conversation facts',async t=>{
  const {s,turn,events,monitors}=conversation(t,
    c=>c.recent.length<3?'invite_solMedium':'wait',
    c=>{
      if(c.recent.length===1)return quiet(['Reduce delays']);
      s.final('Actually the date is still open.');
      return {...quiet(['Friday is confirmed']),card:suggestion(c.recent.at(-1))};
    });
  await turn('Reduce delays');
  await turn('The date is Friday.');
  assert.ok(events.some(e=>e.type==='advice'));
  assert.deepEqual(s.memory.facts,['Reduce delays']);
  assert.equal(s.memory.lastReply.title,'Test one handoff');
  await turn('What next?');
  assert.equal(monitors.at(-1).freshCount,2);
  assert.deepEqual(monitors.at(-1).facts,['Reduce delays']);
});
