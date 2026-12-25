import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Codex} from '../codex.mjs';
import {tasks,decisionMonitor,soloTasks} from '../luna.mjs';
import {primaryInstructions,decisionInstructions,detailPrompt} from '../advice.mjs';
import {cases,replay} from '../evals/reasoning/probe.mjs';
import {mask} from '../evals/reasoning/mask.mjs';
import {score} from '../evals/reasoning/score.mjs';

test('checks affect only the automatic Conversation monitor and first writer',async()=>{
  for(const checks of [false,true]){
    const engine=checks?new Codex({decisionChecks:true}):new Codex();
    const context={control:{profile:'conversation'},excerpts:['Synthetic condition']};
    const captured={decision:'wait',problem:'Test problem',objective:null};
    let task;
    engine.infer=(input,_,signal,usage,tier,prompt)=>{
      task=input;
      return input?captured:prompt;
    };
    assert.deepEqual(await engine.decide('monitor',context),captured);
    assert.equal(task,checks?decisionMonitor:tasks.monitor);
    assert.deepEqual(task.schema,tasks.monitor.schema);
    const first=engine.ask(context,null,null,'solLow',true);
    assert.ok(first.instructions.startsWith(checks?decisionInstructions:primaryInstructions));
    assert.match(first.instructions,/never from excerpts/);
    assert.match(first.instructions,/8–25 words/);
    assert.equal(engine.ask(context),undefined);
    assert.equal(engine.detail(context),detailPrompt);
    captured.decision='show';
    assert.equal(await engine.decide('review',context),'show');
    assert.equal(task,tasks.review);
    captured.decision='wait';
    context.control.profile='solo';
    assert.equal(await engine.decide('monitor',context),'wait');
    assert.equal(task,soloTasks.monitor);
    assert.equal(engine.ask(context),undefined);
  }
});

test('arithmetic control distinguishes second firings from lost tiles and prepaid cost from monthly savings',()=>{
  const kiln=cases.find(c=>c.id==='kiln'),license=cases.find(c=>c.id==='licenca');
  const [required,capacity]=kiln.speech[0].match(/\d+/g).map(Number);
  assert.match(kiln.speech[1],/one tile in five needs a second firing/);
  const firings=required+required/5;
  assert.equal(firings,108);
  assert.ok(firings>capacity);
  const [monthly,annual]=license.speech[0].replaceAll('.','').match(/\d+/g).map(Number);
  assert.equal(annual/monthly,9);
  assert.equal(6*monthly,3600);
  assert.equal(12*monthly-annual,1800);
});

test('archived bodies contain the correct capacity threshold and monthly break-even result',()=>{
  const file=new URL('../evals/reasoning/run.jsonl',import.meta.url);
  const [, ...rows]=readFileSync(file,'utf8').trim().split('\n').map(line=>JSON.parse(line));
  for(const checks of [false,true]){
    const body=id=>rows.find(r=>r.id===id&&r.checks===checks).card.body;
    assert.match(body('kiln'),/\b108\b.*\b100\b/);
    assert.match(body('licenca'),/R\$ 1\.800.*(?:dez|10) meses/);
  }
});

test('a fresh replay transmits only speech, preserves waits, validates the new risk and never expands',async()=>{
  const engine=new Codex({decisionChecks:true});
  engine.ready=async()=>'fixture';
  engine.routes={solLow:'solLow'};
  engine.infer=async(task,context,signal,usage,tier,prompt)=>{
    assert.ok(!('id' in context||'target' in context||'deadline' in context));
    assert.deepEqual(context.recent.length,2);
    usage(10);
    if(task){
      assert.equal(task,decisionMonitor);
      return {decision:context.recent[1].startsWith('The index')?'wait':'invite_solLow',
        problem:null,objective:null};
    }
    assert.equal(prompt.instructions,decisionInstructions);
    return {facts:[],open:[],card:{title:'Order',body:'An older price can overwrite a newer one despite different event IDs.',
      evidence:'They can arrive out of order.',reference:0}};
  };
  const [open,closed]=await Promise.all(['log','log-ok'].map(id=>replay(engine,cases.find(c=>c.id===id),true)));
  assert.equal(closed.silence,'wait');
  assert.equal(closed.calls.length,1);
  assert.equal(open.calls.length,2);
  assert.equal(open.calls[1].tier,'solLow');
  assert.equal(open.card.title,'Order');
  assert.ok(open.queueMs>=1700);
});

test('masked comparison guards against timing, invented facts, disturbed silence and non-matched routes',()=>{
  const rows=[],key={},ratings=[];
  for(const [i,{id,speech,deadline}] of cases.entries()){
    key[id]=i%2===0;
    const card={body:'A synthetic first line for this grader test.',evidence:speech[0]};
    for(const checks of [false,true]){
      const show=deadline!==null||i===4&&checks;
      const tier=i===1&&checks?'astraMedium':'solLow';
      rows.push({id,checks,calls:[{stage:'monitor',tokens:1},...(show?[{stage:'answer',tier,tokens:2}]:[])],
        ...(show?{writerInput:'same',card,displayMs:i===0&&checks?12001:2000}:{silence:'wait'})});
    }
    const marks=checks=>deadline===null?(i===4&&checks?'1001':null):i===2&&checks?'0111':'1111';
    ratings.push({id,reason:'Fixture',left:marks(key[id]),right:marks(!key[id]),prefer:i===1?'right':'tie'});
  }
  const packet=mask(rows,key);
  assert.equal(packet[4].right,null);
  assert.equal(packet[4].left,rows[9].card.body);
  assert.deepEqual(Object.keys(packet[4]),['id','speech','target','left','right']);
  const result=score(rows,key,ratings);
  assert.equal(result.base.hits,8);
  assert.equal(result.trial.hits,6);
  assert.equal(result.trial.quietInterruptions,1);
  assert.equal(result.trial.late,1);
  assert.equal(result.trial.wins,1);
  assert.equal(result.matchedNetWins,0);
  assert.equal(result.recommendDefault,false);
});
