import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, script } from '../session.mjs';

function conversation(t,decide,ask,review=()=>'show'){
  const monitors=[],answers=[],events=[];
  let idle;
  const engine={
    ready:async()=>'fixture',
    decide:async(stage,context)=>{
      if(stage==='review')return review(context);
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
  assert.deepEqual(last.lastReply,{title:'Test one handoff',body:suggestion('').body});
  assert.deepEqual(answers[1].recent,script.slice(2,14));
  assert.deepEqual(answers[1].memory.facts,facts);
  assert.deepEqual(answers[1].memory.lastReply,{title:'Test one handoff',body:suggestion('').body});
  assert.equal(events.filter(e=>e.type==='advice').length,1);
});

test('only displayed advice informs the next comparison, even through waits and silent answers',async t=>{
  const first={...suggestion('Where can we test?'),title:'Choose a safe target',body:'Restore to an isolated database.'};
  const followUp={...suggestion('Could it send emails?'),title:'Disable outbound mail',body:'Route email to a test inbox.'};
  const shown=({title,body})=>({title,body});
  const decisions=['invite_solLow','wait','invite_solLow','invite_solLow','invite_solMedium','wait'];
  const drafts=[first,null,{...first,body:'This duplicate was never displayed.'},followUp];
  const {turn,monitors,answers,events}=conversation(t,()=>decisions.shift(),
    ()=>({...quiet([]),card:drafts.shift()}));

  await turn('Where can we test?');
  await turn('The live database must be safe.');
  await turn('Just keep the live database safe.');
  await turn('An isolated database sounds good.');
  await turn('Could it send emails?');
  await turn('Okay.');
  assert.equal(monitors[0].lastReply,undefined);
  for(const c of monitors.slice(1,5))assert.deepEqual(c.lastReply,shown(first));
  assert.deepEqual(answers.at(-1).memory.lastReply,shown(first));
  assert.deepEqual(monitors.at(-1).lastReply,shown(followUp));
  assert.deepEqual(events.filter(e=>e.type==='quiet').map(e=>e.duplicate),[false,true]);
  assert.deepEqual(events.filter(e=>e.type==='advice').map(e=>e.card.title),[first.title,followUp.title]);
  assert.deepEqual([monitors.length,answers.length],[6,4]);

  decisions.push('wait');
  await turn({type:'source',name:'Other',body:'A separate project.'});
  assert.equal(monitors.at(-1).lastReply,undefined);
  assert.deepEqual(monitors.at(-1).prior,[]);
});

test('a misleading promise stopped in review never replaces the last displayed advice',async t=>{
  const evidence='Rita will submit the application.';
  const safe={...suggestion(evidence),title:'Check the start date',body:'Approval may be required before work begins.',
    say:'I’d confirm when work can start.'};
  const promise={...safe,title:'Ask when filing',say:'When I submit it, I will ask.'};
  const decisions=['invite_solLow','invite_solLow','wait'];
  const reviews=[];
  const {s,turn,monitors,events}=conversation(t,()=>decisions.shift(),c=>{
    if(!c.memory.lastReply)return {...quiet([]),card:safe};
    s.final('The application covers one site.');
    return {...quiet(['I will submit it.']),card:promise};
  },c=>{reviews.push(c);return 'drop_misleading'});
  await turn(evidence);
  await turn('What else needs checking?');
  await turn('Okay.');
  assert.deepEqual(reviews.map(r=>r.candidate.say),[promise.say]);
  assert.ok(reviews[0].earlier.includes(evidence));
  assert.equal(events.find(e=>e.type==='superseded').reason,'misleading');
  assert.deepEqual(monitors.at(-1).lastReply,{title:safe.title,body:safe.body});
  assert.deepEqual(monitors.at(-1).facts,[]);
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
  assert.equal(answers[2].freshCount,0);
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

test('16 demo lines retain both the problem and the outcome through waits and dropped drafts',async t=>{
  const problem='We keep losing time between teams.',objective=script[2];
  const next={type:'next'};
  const {s,turn,monitors,answers,events}=conversation(t,c=>({
    decision:[4,7,10,13,15].includes(script.indexOf(c.recent.at(-1)))?'invite_solLow':'wait',
    problem:c.recent.length===1?problem:null,
    objective:c.recent.at(-1)===script[2]?objective:null
  }),c=>{
    if(s.index<16)s.receive(next);
    return {...quiet(['Unconfirmed draft']),card:suggestion(c.recent.at(-1))};
  },()=> 'drop_answered');
  while(s.index<16)await turn(next);
  assert.equal(monitors.length,12);
  assert.equal(answers.length,5);
  assert.equal(events.filter(e=>e.type==='superseded'&&e.reason==='answered').length,4);
  assert.equal(events.filter(e=>e.type==='advice').length,1);
  assert.ok(monitors.slice(1).every(c=>c.problem===problem&&!c.facts.length));
  assert.ok(monitors.slice(3).every(c=>c.objective===objective));
  assert.ok(answers.every(c=>c.problem===problem&&c.objective===objective&&!c.memory.facts.length));
  assert.deepEqual(answers[3].recent,script.slice(2,14));
  assert.deepEqual(answers.at(-1).recent,script.slice(4));
  const checks=events.filter(e=>e.type==='memory');
  assert.equal(checks.length,12);
  assert.equal(checks[0].problem.kept,0);
  assert.deepEqual(checks.at(-1).problem,{segment:1,kept:11,replaced:0,cleared:0,ignored:0});
  assert.deepEqual(checks.at(-1).objective,{segment:3,kept:9,replaced:0,cleared:0,ignored:0});
  assert.equal(events.filter(e=>e.type==='timing'&&e.stage==='review').length,4);
  const diagnostics=JSON.stringify(events.filter(e=>!['final','partial'].includes(e.type)));
  for(const quote of [problem,objective])assert.ok(!diagnostics.includes(quote));
});

test('independent corrections, invalid quotes, clearing, source changes and manual replies',async t=>{
  const problem='The queue stalls.',objective='Reduce waiting.',other='Keep costs flat.';
  const updates=[
    {problem,objective},{problem:'made up',objective:other},{problem:null,objective:''},
    {problem:'',objective:null},{problem,objective},{}
  ];
  const {s,turn,events,answers}=conversation(t,()=>({decision:'invite_solLow',...updates.shift()}),()=>quiet([]));
  await turn(problem,objective);
  await turn(other);
  await turn({type:'reply'});
  assert.equal(answers[2].problem,problem);
  assert.equal(answers[2].objective,other);
  await turn('Forget the budget.');
  assert.equal(s.problem,problem);
  assert.equal(s.objective,undefined);
  await turn('New topic.');
  assert.equal(s.problem,undefined);
  const report=events.filter(e=>e.type==='memory').at(-1);
  assert.deepEqual(report.problem,{segment:null,kept:1,replaced:0,cleared:1,ignored:1});
  assert.deepEqual(report.objective,{segment:null,kept:0,replaced:1,cleared:1,ignored:0});
  await turn(problem,objective);
  await turn({type:'source',name:'New',body:'Other notes'});
  assert.deepEqual(events.filter(e=>e.type==='memory').at(-1),{type:'memory',reset:true});
  assert.equal(answers.at(-1).problem,undefined);
  assert.equal(answers.at(-1).objective,undefined);
  updates.push({problem,objective});
  await turn(problem,objective);
  assert.equal(s.problem,problem);
  s.end();
  assert.equal(s.problem,undefined);
  assert.equal(s.objective,undefined);
  assert.equal(s.tracking,undefined);
});

test('memory anchors refer to the checked segment even when more speech arrives mid-check',async t=>{
  const {s,turn,events}=conversation(t,c=>{
    if(c.recent.length===1)s.final('Later speech');
    return {decision:'wait',problem:'Slow queue',objective:'Later speech'};
  },assert.fail);
  await turn('Slow queue');
  const first=events.find(e=>e.type==='memory');
  assert.equal(first.problem.segment,1);
  assert.equal(first.objective.ignored,1);
  assert.equal(s.objective,undefined);
  await turn('Continue.');
  assert.equal(events.filter(e=>e.type==='memory').at(-1).objective.segment,2);
});

test('objective updates require fresh verbatim speech and never qualify as recent evidence',async t=>{
  const first='Reduce delays.',second='Reduce cost.';
  const updates=[first,'invented',123,' ','a'.repeat(161),second,first,null,'',second];
  const {s,turn,answers,events}=conversation(t,()=>({decision:'invite_solMedium',objective:updates.shift()}),
    c=>c.recent.includes(first)?quiet([]):{...quiet([]),card:suggestion(first)});
  for(const line of [first,'Other','Other','Other','a'.repeat(161),second,'Other','Other','New topic',second])await turn(line);
  assert.deepEqual(answers.map(c=>c.objective),[first,first,first,first,first,second,second,second,undefined,second]);
  await turn('one','two','three');
  assert.equal(events.filter(e=>e.type==='rejected').length,1);
  assert.equal(s.objective,second);
  await turn({type:'source',name:'Other',body:'Other project'});
  assert.equal(answers.at(-1).objective,undefined);
  updates.push(second);
  await turn(second);
  assert.equal(s.objective,second);
  s.end();
  assert.equal(s.objective,undefined);
});

test('speech during monitoring or before Reply now remains fresh for the next ordinary check',async t=>{
  const first='Reduce delays.',second='Reduce cost.',third='Improve reliability.';
  const {s,turn,answers,monitors}=conversation(t,c=>{
    if(c.recent.length===1)s.final(second);
    return {decision:'invite_solLow',objective:[first,second,third][monitors.length-1]};
  },()=>quiet([]));
  await turn(first);
  assert.equal(answers[0].recent.at(-1),second);
  await turn('Right?');
  assert.equal(monitors[1].freshCount,2);
  assert.equal(answers[1].objective,second);
  await turn(third,{type:'reply'});
  assert.equal(answers[2].control.requested,true);
  assert.ok(!Object.hasOwn(answers[2],'freshCount'));
  await turn('Anything else?');
  assert.equal(monitors[2].freshCount,2);
  assert.equal(answers[3].objective,third);
});

test('Conversation groups a question with its mid-check answer and retains the goal for a later decision',async t=>{
  const next={type:'next'};
  const {s,turn,answers,events}=conversation(t,c=>{
    if(c.recent.at(-1)===script[9])s.receive(next); // The lead and calendar check are now covered.
    return {decision:s.index<10?'wait':'invite_solLow',objective:s.index===1?script[0]:null};
  },()=>quiet([]));
  await turn(next);
  await turn(...Array(8).fill(next));
  await turn(next);
  await turn(next,next,next);
  const [approval,measure]=answers;
  assert.deepEqual(approval.recent.slice(-approval.freshCount),script.slice(9,11));
  assert.deepEqual(measure.recent.slice(-measure.freshCount),script.slice(10,14));
  assert.ok(!measure.recent.includes(script[0]));
  assert.equal(measure.objective,script[0]);
  assert.deepEqual(events.filter(e=>e.type==='thinking').map(e=>e.stage),
    ['monitor','monitor','monitor','answer','monitor','answer']);
});

test('an automatic reply never counts more new segments than it can see',async t=>{
  const {turn,monitors,answers}=conversation(t,()=>'invite_solLow',()=>quiet([]));
  await turn(...script);
  assert.equal(monitors[0].freshCount,5);
  assert.equal(answers[0].freshCount,12);
  assert.deepEqual(answers[0].recent,script.slice(-12));
});

test('invalidating a pending monitor prevents late memory or routing changes',async t=>{
  for(const event of [{type:'pause'},{type:'source',name:'New',body:'Notes'},{type:'steer',mode:'Direct reply',direction:'New'}]){
    const {s,turn,answers}=conversation(t,()=>{
      s.receive(event);
      return {decision:'invite_solMedium',problem:'Late',objective:'Late'};
    },assert.fail);
    await turn('Late');
    assert.equal(s.objective,undefined);
    assert.equal(s.problem,undefined);
    assert.equal(s.tracking,undefined);
    assert.equal(s.checked,0);
    assert.equal(answers.length,0);
    s.end();
  }
});

test('review drops, exhausted checks and overflow stay distinct and never commit discarded facts',async t=>{
  for(const reason of ['answered','contradicted','obsolete','off_topic','misleading','review_limit','overflow']){
    const {s,turn,events}=conversation(t,()=>({decision:'invite_solLow',objective:'Problem'}),()=>{
      for(let i=0;i<(reason==='overflow'?25:1);i++)s.final('New speech');
      return {...quiet(['Discarded']),card:suggestion('Problem')};
    },()=>{
      if(reason!=='review_limit')return 'drop_'+reason;
      s.final('Another sentence');
      return 'show';
    });
    await turn('Problem');
    assert.equal(events.find(e=>e.type==='superseded')?.reason,reason);
    assert.equal(events.filter(e=>e.type==='thinking'&&e.stage==='review').length,
      reason==='overflow'?0:reason==='review_limit'?2:1);
    assert.ok(!events.some(e=>e.type==='advice'));
    assert.deepEqual(s.memory.facts,[]);
    assert.equal(s.objective,'Problem');
    s.end();
  }
});

test('different decisions on one topic keep distinct replies, with suppression for a repeated title',async t=>{
  const base='Can we restore this backup safely?';
  const risk='The test database still uses the live mail service.';
  const cards=[
    {...suggestion(base),title:'Restore isolation',body:'Use a separate instance without access to the live database.'},
    {...suggestion(risk),title:'Block outbound email',body:'Can the restored instance still deliver mail to customers?'}
  ];
  const {turn,events,answers}=conversation(t,()=> 'invite_solLow',
    c=>({...quiet([]),card:cards[Number(c.recent.includes(risk))]}));
  await turn(base);
  await turn(risk);
  await turn('Could it still send emails?');
  assert.deepEqual(events.filter(e=>e.type==='advice').map(e=>e.card.body),cards.map(c=>c.body));
  assert.deepEqual(answers.at(-1).memory.lastReply,{title:cards[1].title,body:cards[1].body});
  assert.equal(events.find(e=>e.type==='quiet').duplicate,true);
});
