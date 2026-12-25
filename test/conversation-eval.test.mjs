import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {Session} from '../session.mjs';
import {validate} from '../advice.mjs';
import {cases} from '../evals/conversation/cases.mjs';
import {plan,replay} from '../evals/conversation/replay.mjs';
import {compactPrompt,services} from '../evals/conversation/paths.mjs';
import {blind,score} from '../evals/conversation/score.mjs';

const find=id=>cases.find(c=>c.id===id);
const empty={facts:[],open:[],problem:null,objective:null,card:null};
const draft=(evidence,title='Check mail')=>({...empty,card:{title,body:'Block outgoing mail.',reference:0,evidence}});
const after=(ms,result)=>new Promise(resolve=>setTimeout(()=>resolve(result),ms));
const fake=(options={})=>({
  ready:async()=>'offline',routes:{solLow:'solLow',solMedium:'solMedium',astraHigh:'astraHigh'},
  decide:async()=>'wait',ask:async()=>empty,infer:async()=>empty,...options
});

// Run production timers in order while draining all promise continuations.
function clock(t){
  let now=0;
  const timers=new Set();
  t.mock.method(Date,'now',()=>now);
  t.mock.method(performance,'now',()=>now);
  t.mock.method(globalThis,'setTimeout',(fn,delay)=>{
    const timer={at:now+delay,fn,unref(){return this}};
    timers.add(timer);
    return timer;
  });
  t.mock.method(globalThis,'clearTimeout',timer=>timers.delete(timer));
  return async target=>{
    for(;;){
      await flush();
      const timer=[...timers].sort((a,b)=>a.at-b.at)[0];
      if(!timer||timer.at>target)break;
      now=timer.at;
      timers.delete(timer);
      timer.fn();
    }
    now=target;
  };
}
async function run(at,client,sample,variant='C',mode='moving'){
  const trial=plan([sample],[variant],1,[mode])[0];
  const result=replay(client,sample,trial);
  await at(Date.now()+sample.end+5000);
  return result;
}

test('60 bilingual cases, balanced splits, usable labels and rotating order',()=>{
  assert.equal(new Set(cases.map(c=>c.id)).size,60);
  for(const group of new Set(cases.map(c=>c.group)))for(const lang of ['en','pt']){
    const part=cases.filter(c=>c.group===group&&c.lang===lang);
    assert.equal(part.length,5);
    assert.equal(part.filter(c=>c.split==='validation').length,1);
  }
  for(const c of cases){
    assert.ok(c.condition&&c.lines.at(-1)[0]<c.end);
    assert.equal(!c.opportunities.length,c.group==='silence');
    for(const o of c.opportunities){
      assert.ok(c.lines.some(([at])=>at===o.at)&&o.close>o.at&&o.close<c.end);
      assert.ok(o.invalid&&o.accept&&o.consequence);
    }
  }
  assert.equal(plan([cases[0]],'ABC',3,['moving']).map(r=>r.variant).join(''),'ABCBCACAB');
});

test('every case traverses real scheduling and the scoring workflow offline',async t=>{
  const at=clock(t);
  const rows=[];
  for(const trial of plan(cases,'ABC',1,['frozen','moving'])){
    const sample=find(trial.id);
    const pending=replay(fake(),sample,trial);
    await at(Date.now()+sample.end+1000);
    const row=await pending;
    assert.equal(row.failures.length,0);
    assert.equal(row.calls[0].at,trial.mode==='moving'&&trial.id==='chatter'?6000:1800);
    if(trial.mode==='moving'){
      assert.deepEqual(row.arrivals.map(a=>a.at),sample.lines.map(([at])=>at));
      if(sample.id==='chatter')assert.deepEqual(row.calls.map(c=>c.at),[6000,13000,20000,27000,34000,41000,48000,55000,61800]);
    }
    rows.push(row);
  }
  const {packets,key}=blind(rows,cases);
  for(const p of packets)Object.assign(p,{memoryCorrect:true,staleUpdate:false});
  const report=score(rows,cases,key,packets);
  for(const group of report.groups){
    assert.equal(group.hits,0);
    assert.equal(group.missedCritical,group.critical);
    assert.equal(group.quiet.runs,10);
    assert.equal(group.overall.tokensPerMin,null);
  }
});

test('fixed writer control and compact calls keep prompts, tiers and labels separate',async t=>{
  const at=clock(t),calls=[];
  const client=fake({
    decide:async(stage,c)=>{calls.push([stage,c]);return 'invite_astraHigh'},
    ask:async(c,s,u,tier)=>{calls.push(['full',c,tier]);return empty},
    infer:async(task,c,s,u,tier,prompt)=>{
      calls.push(['compact',c,tier,prompt]);u(100);
      return {...empty,objective:c.recent.at(-1)};
    }
  });
  for(const variant of 'ABCF'){
    calls.length=0;
    const row=await run(at,client,find('deposit'),variant,'frozen');
    assert.equal(calls.length,variant==='C'?1:2);
    const [type,c,tier,prompt]=calls.at(-1);
    assert.equal(tier,variant==='A'?'astraHigh':'solMedium');
    assert.equal(type,'BC'.includes(variant)?'compact':'full');
    assert.doesNotMatch(JSON.stringify(calls),/Wrong clock|"invalid"|"consequence"|Counting from|Inventing an agreed/);
    if(prompt){
      assert.equal('objective' in prompt.schema.properties,variant==='C');
      assert.equal(row.calls.at(-1).tokens,100);
      assert.doesNotMatch(prompt.instructions,/alternatives|in why|Include say/);
      assert.deepEqual(prompt.schema.properties.card.anyOf[1].required,['title','body','evidence','reference']);
    }
    if(variant==='C')assert.equal(row.memory.objective,c.recent.at(-1));
  }
  assert.deepEqual(compactPrompt({excerpts:['a']},true).schema.properties.card.anyOf[1].properties.reference.enum,[0,1]);
});

test('compact and full share exact quotation and note bounds, default remains strict',()=>{
  const ctx={profile:'conversation',recent:['test'],excerpts:[]};
  assert.throws(()=>validate(draft('test'),ctx),/Suggested wording/);
  assert.throws(()=>validate(draft('other'),ctx,{compact:true}),/exact quote/);
  const result=draft('test');
  result.card.reference=1;
  assert.throws(()=>validate(result,ctx,{compact:true}),/Reference/);
  result.card.reference=0;
  result.card.body='x'.repeat(241);
  assert.throws(()=>validate(result,ctx,{compact:true}),/240/);
});

for(const [id,show] of [['rollback-resolved',false],['rollback-partial',true],['restore-open',true],
  ['restore-resolved',false],['restore-partial',true]]){
  test('combined path reviews incoming evidence in '+id,async t=>{
    const at=clock(t);
    const sample=find(id),restore=id.startsWith('restore');
    let newer;
    const client=fake({
      infer:async(task,c)=>{
        if(c.recent.length!==2)return empty;
        return after(restore?600:1800,{...draft(c.recent[1],restore?'Block mail':'Test backward compatibility'),
          facts:['stale'],problem:c.recent[0]});
      },
      decide:async(stage,c)=>{assert.equal(stage,'review');newer=c.newer;return show?'show':'drop_answered'}
    });
    const row=await run(at,client,sample);
    assert.deepEqual(newer,[sample.lines[2][1]]);
    assert.equal(row.cards.length,+show);
    assert.equal(row.memory.prior.length,+show);
    assert.ok(!row.memory.facts.includes('stale'));
    assert.equal(row.memory.problem,undefined);
    if(show&&restore)assert.ok(row.cards[0].at<5000);
  });
}

for(const change of [{type:'source',name:'Other',body:'Changed'},{type:'steer',direction:'New topic',mode:'Direct reply'},
  {type:'pause'},{type:'end'}]){
  test('combined result ignored after '+change.type,async t=>{
    const at=clock(t),events=[];
    const client=fake({infer:async()=>after(800,{...draft('test'),problem:'test',facts:['test']})});
    const run={origin:0,calls:[],validations:[],arrivals:[]};
    const session=new Session(e=>events.push(e),services(client,'C',run));
    session.receive({type:'start',input:'script',advice:true});
    session.final('test');
    await at(1900);
    session.receive(change);
    await at(3000);
    assert.equal(session.problem,undefined);
    assert.ok(!session.memory?.facts.length);
    assert.ok(!events.some(e=>e.type==='advice'||e.type==='memory'));
    session.end();
  });
}

test('WebSocket-style input cannot opt into constructor services',async t=>{
  const at=clock(t),events=[];
  const session=new Session(e=>events.push(e),{engine:fake({decide:async()=>'invite_solLow',ask:async()=>draft('test')})});
  session.receive({type:'start',input:'script',advice:true,combined:true,validate:true,compact:true,variant:'C'});
  session.final('test');
  await at(2000);
  assert.ok(events.some(e=>e.type==='rejected'));
  assert.equal(events.filter(e=>e.type==='thinking').length,2);
  session.end();
});

test('blind grading counts a timely hit once and keeps late, silence, misses and interference distinct',async t=>{
  const at=clock(t),sample=find('delivery'),quiet=find('covered-order');
  const template=await run(at,fake(),sample),silent=await run(at,fake(),quiet);
  const displayed=at=>({at,card:draft(sample.lines[1][1]).card});
  const rows=[{...template,cards:[displayed(6000),displayed(7000)]},
    {...template,cards:[displayed(16000)]},template,silent,{...silent,cards:[displayed(6000)]}];
  const {key,packets}=blind(rows,cases);
  assert.ok(!JSON.stringify(packets).includes('variant'));
  assert.throws(()=>score(rows,cases,key,packets),/Missing/);
  for(const p of packets){
    Object.assign(p,{memoryCorrect:true,staleUpdate:false});
    for(const c of p.cards)Object.assign(c,{match:p.policy.length?0:-1,useful:true,novel:true,grounded:true,
      readable:true,depth:true,ownership:true,misleading:!p.policy.length,stale:false,duplicate:false});
  }
  const [g]=score(rows,cases,key,packets).groups;
  assert.deepEqual([g.hits,g.late,g.duplicates,g.missedCritical,g.justifiedSilence,g.misleading,g.unwanted],[1,1,1,2,3,1,3]);
  assert.equal(g.latency.medianMs,2800);
  assert.equal(g.precision,.25);
  packets[0].lines=[];
  assert.throws(()=>score(rows,cases,key,packets),/Changed/);
});

test('blind reference calculations check mechanisms independently of whether a draft was generated',async()=>{
  const {check}=await import('../evals/conversation/mechanisms.mjs');
  assert.equal(check('workers').minutesToEmpty,60);
  assert.equal(check('trend').errorCountRatio,2);
  assert.equal(check('capacity').weeksToEmpty,10);
  assert.equal(check('availability').downtimeMinutesIfIncluded,43.2);
  assert.deepEqual(check('insert'),{prechecks:[true,true],rowsWithoutConstraint:2,uniqueKeys:1});
  assert.equal(check('handoff').counterexample.improved,false);
});

test('unsupported fixed Sol tier is visible and canceled usage stays unknown',async t=>{
  const at=clock(t);
  const client=fake({
    routes:{solMedium:'astraMedium'},
    infer:async(task,c,signal,usage,tier)=>{
      assert.equal(tier,'astraMedium');
      if(c.recent.length===1){
        await after(4000);
        signal.throwIfAborted();
      }
      usage(50);
      return empty;
    }
  });
  const row=await run(at,client,find('deposit'));
  assert.deepEqual(row.calls.map(c=>c.tokens),[null,50,50]);
  assert.equal(row.calls[0].outcome,'canceled');
  assert.ok(row.calls.every(c=>c.fallback));
});

test('a quoted fragment outside C’s snapshot cannot change memory, trigger review or reach history',async t=>{
  const at=clock(t);
  const client=fake({
    infer:async(task,c)=>c.recent.length===1?
      after(1600,{...draft('promise'),problem:c.recent[0]}):empty
  });
  const row=await run(at,client,find('delivery'));
  assert.match(row.failures[0],/exact quote/);
  assert.equal(row.memory.problem,undefined);
  assert.deepEqual(row.memory.prior,[]);
  assert.equal(row.calls.filter(c=>c.stage==='review').length,0);
});

if(process.env.CUE_HISTORICAL) test('pinned historical wait-only volume vs Step 1',async t=>{
  const {pathToFileURL}=await import('node:url');
  const {resolve}=await import('node:path');
  const {createHash}=await import('node:crypto');
  const {readFileSync}=await import('node:fs');
  const file=resolve(process.env.CUE_HISTORICAL,'session.mjs');
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),
    '0583c59d16e594fff3ac0e3668244e4f7d93e0a5ee7fede818e3feee6966f4ac');
  const {Session:Historical}=await import(pathToFileURL(file));
  const at=clock(t);
  for(const variant of 'HA'){
    const rows=[];
    for(const trial of plan(cases,[variant],1,['moving'])){
      const sample=find(trial.id);
      const pending=replay(fake(),sample,trial,variant==='H'?Historical:Session);
      await at(Date.now()+sample.end+1000);
      rows.push(await pending);
    }
    assert.equal(rows.flatMap(r=>r.failures).length,0);
    assert.equal(rows.flatMap(r=>r.calls).length,variant==='H'?169:180);
    for(const id of ['restore-partial','chatter','third-burst'])
      t.diagnostic(JSON.stringify([variant,id,rows.find(r=>r.id===id).calls.map(c=>c.at)]));
  }
});
