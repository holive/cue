import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, script } from '../session.mjs';
import { audience, checkout, cutover } from '../solo-replay.mjs';
import { defaultSoloReplay, replayChecks, replayOutcome, soloReplays } from '../public/replays.js';

test('all Solo replays match their checkpoints in either language and Auto selects English', () => {
  for (const [input,source] of [['solo-cutover',cutover],['solo-peak',audience],['solo-demo',checkout]]) {
    const {turns}=soloReplays[input];
    for (const language of ['en','pt','auto']) {
      const events=[];
      const s=new Session(event=>events.push(event));
      s.receive({type:'start',input,language,advice:false});
      assert.equal(events[0].profile,'solo');
      assert.equal(events[0].total,turns.length);
      assert.equal(s.audio,undefined);
      assert.equal(s.engine,undefined);
      s.receive({type:'next'});
      s.receive({type:'pause'});
      s.receive({type:'next'});
      assert.equal(s.index,1);
      s.receive({type:'resume'});
      for(let i=0;i<turns.length;i++)s.receive({type:'next'});
      const lines=events.filter(e=>e.type==='final').map(e=>e.text);
      assert.deepEqual(lines,source[language==='pt'?'pt':'en']);
      assert.equal(events.filter(e=>e.type==='complete').length,1);
      assert.ok(!events.some(e=>e.type==='advice'));
      s.end();
    }
    for(const invalid of [{profile:'conversation'},{language:'invalid'}]){
      assert.throws(()=>new Session(()=>{}).receive({type:'start',input,advice:false,...invalid}));
    }
  }
  assert.equal(audience.en.length,15);
  assert.match(audience.pt[0],/primeiro segundo/);
  assert.match(audience.en[0],/earliest second/);
  assert.equal(checkout.en.length,5);
  assert.match(checkout.en[3],/PostgreSQL/);
  assert.match(checkout.pt[4],/regressão/);
  assert.equal(script.length,16);
  assert.match(script[0],/losing time/);
});

test('a missing engine reports a failure and keeps the script available',()=>{
  const events=[];
  const s=new Session(event=>events.push(event));
  s.receive({type:'start',input:'solo-peak',advice:true});
  s.receive({type:'next'});
  assert.ok(events.some(e=>e.type==='status'&&e.failed));
  assert.equal(events.find(e=>e.type==='final').text,audience.en[0]);
  s.end();
});

for(const [input,source,holds,waits] of [
  ['solo-peak',audience,[1,6,11],[2,7,12]],
  ['solo-cutover',cutover,[1,6,10],[2]]
])test(input+' uses normal Solo windows and sends no future lines or scoring hints',async t=>{
  const monitors=[],answers=[];
  const engine={
    ready:async()=>'fixture',
    decide:async(stage,context)=>{
      assert.equal(stage,'monitor');
      monitors.push(context);
      return holds.includes(monitors.length)?'hold':
        waits.includes(monitors.length)?'wait':'respond_solMedium';
    },
    ask:async context=>{
      answers.push(context);
      return {facts:[],open:[],card:null};
    }
  };
  let idle;
  const s=new Session(e=>{if(e.type==='idle')idle()},{engine,delay:0,interval:0});
  t.after(()=>s.end());
  s.receive({type:'start',input,language:'en',advice:true});
  for(let i=0;i<source.en.length;i++){
    const previous=answers.length;
    await new Promise(resolve=>{idle=resolve;s.receive({type:'next'})});
    const spoken=source.en.slice(0,i+1);
    assert.deepEqual(monitors[i].recent,spoken.slice(-5));
    const answered=answers.length>previous;
    assert.equal(answered,![...holds,...waits].includes(i+1));
    if(answered)assert.deepEqual(answers.at(-1).recent,spoken.slice(-12));
    for(const context of answered?[monitors[i],answers.at(-1)]:[monitors[i]]){
      assert.equal(context.control.profile,'solo');
      assert.ok(!('turns' in context || 'replay' in context));
      for(const line of source.en.slice(i+1))assert.ok(!JSON.stringify(context).includes(line));
    }
  }
  assert.ok(monitors[2].control.holding);
  assert.equal(answers.length,source.en.length-holds.length-waits.length);
});

test('replay checks separate missed questions, interruptions, and volunteered advice',()=>{
  const {turns}=soloReplays['solo-peak'];
  const outcomes=turns.map((kind,i)=>({line:i+1,seconds:kind==='ask'?2:null}));
  outcomes[1].seconds=30; // interrupted a hold
  outcomes[3].seconds=4; // volunteered advice
  outcomes[4].seconds=null; // missed the syntax question
  outcomes[7].seconds=8;
  assert.deepEqual(replayChecks(turns,outcomes),{
    answered:'6 / 7',missed:'5',interrupted:'1 / 6',interruptLines:'2',offered:'4',rejectedLines:'None',questionTime:'3.0 s'
  });
  assert.equal(replayChecks(turns,outcomes.slice(0,-1)),null);
  outcomes[1].line=1;
  assert.equal(replayChecks(turns,outcomes),null);
  const short=soloReplays['solo-demo'].turns;
  assert.deepEqual(replayChecks(short,short.map((_,i)=>({line:i+1,seconds:null}))),{
    answered:'0 / 4',missed:'2, 3, 4, 5',interrupted:'0 / 1',interruptLines:'None',offered:'—',rejectedLines:'None',questionTime:'—'
  });
});

test('a completed Solo replay preserves coverage and timing after five validation failures',async t=>{
  const {turns}=soloReplays['solo-peak'];
  const outcomes=[],rejected=[],waits=new Map([[4,14],[8,15],[9,11],[10,11]]);
  let idle,line=0,attempts=0;
  const s=new Session(event=>{
    if(event.type==='final')line++;
    if(event.type==='rejected')rejected.push(event);
    const outcome=replayOutcome(event,line,waits.get(line)??30);
    if(outcome)outcomes.push(outcome);
    if(event.type==='idle')idle();
  },{
    delay:0,interval:0,
    engine:{
      ready:async()=>'fixture',
      decide:async()=>turns[line-1]==='hold'?'hold':turns[line-1]==='ask'?'respond_solMedium':'invite_solMedium',
      ask:async context=>{
        attempts++;
        return {facts:[],open:[],card:{title:'Test '+line,body:'Check both results.',why:'Both matter.',
          evidence:waits.has(line)?context.recent.at(-1):'private rejected text',
          alternatives:['First','Second'],reference:0}};
      }
    }
  });
  t.after(()=>s.end());
  s.receive({type:'start',input:'solo-peak',advice:true});
  for(const _ of turns)await new Promise(resolve=>{idle=resolve;s.receive({type:'next'})});
  assert.equal(attempts,9);
  assert.deepEqual(rejected.map(e=>e.segment),[3,5,13,14,15]);
  assert.ok(rejected.every(e=>e.reason.includes('Evidence')));
  assert.doesNotMatch(JSON.stringify({outcomes,rejected}),/private rejected text/);
  assert.deepEqual(replayChecks(turns,outcomes),{
    answered:'2 / 7',missed:'3, 5, 13, 14, 15',interrupted:'0 / 6',interruptLines:'None',
    offered:'4, 10',rejectedLines:'3, 5, 13, 14, 15',questionTime:'13.0 s'
  });
});

test('rejections on holds and unprompted lines are neither shown replies nor deliberate waits',()=>{
  const plan=['hold','open','ask'];
  const outcomes=plan.map((_,i)=>replayOutcome({type:'rejected',segment:i+1},99,15));
  const summary=replayChecks(plan,outcomes);
  assert.equal(summary.rejectedLines,'1, 2, 3');
  assert.equal(summary.interrupted,'0 / 1');
  assert.equal(summary.offered,'None');
  assert.equal(summary.missed,'3');
  assert.equal(summary.questionTime,'—');
});

// Check the answer key independently of the event sweep in the spoken solution.
test('the reference cases distinguish a half-open boundary, overlapping tabs and the first peak',()=>{
  function trace(visits){
    const samples=[];
    for(let t=0;t<Math.max(...visits.map(v=>v[2]));t++){
      const active=visits.filter(([,start,end])=>start<=t&&t<end);
      samples.push(new Set(active.map(([id])=>id)).size);
    }
    const peak=Math.max(...samples);
    return [peak,samples.indexOf(peak)];
  }
  assert.deepEqual(trace([['Ana',2,10],['Ben',10,12]]),[1,2]);
  const tabs=[['Ana',1,9],['Ana',3,5],['Ben',6,7]];
  assert.deepEqual(trace(tabs),[2,6]);
  assert.deepEqual(trace([...tabs,['Cy',8,10]]),[2,6]);
});

test('the default cutover distinguishes questions, holds and chances to intervene',()=>{
  assert.equal(defaultSoloReplay,'solo-cutover');
  const {turns}=soloReplays[defaultSoloReplay];
  assert.deepEqual(turns,['hold','hold','ask','open','ask','hold','ask','ask','open','hold','ask']);
  const result=replayChecks(turns,turns.map((turn,i)=>({line:i+1,seconds:turn==='hold'?null:2})));
  assert.equal(result.answered,'5 / 5');
  assert.equal(result.interrupted,'0 / 4');
  assert.equal(result.offered,'4, 9');
  for(const script of [cutover.en,cutover.pt]){
    assert.match(script[0],/60/);
    assert.match(script[6],/1[.,]800.*50.*40/);
    assert.match(script[10],/delete|exclus/i);
  }
});

test('cutover answer key distinguishes batch age, queue drain and future arrival delay',()=>{
  // Advance a second at a time, independent of the closed-form drain calculation.
  function simulate(backlog,incoming,capacity){
    let seconds=0;
    while(backlog>0 && seconds<=200){
      if(backlog>60*capacity)return {firstOverLimit:seconds};
      backlog=Math.max(0,backlog+incoming-capacity);
      seconds++;
    }
    return {empty:seconds};
  }
  assert.deepEqual(simulate(12000,400,600),{empty:60});
  assert.equal(35+12000/600,55);
  assert.deepEqual(simulate(1800,50,40),{firstOverLimit:61});
  assert.deepEqual(simulate(1800,50,60),{empty:180});
  assert.equal(20+1800/60,50);
});
