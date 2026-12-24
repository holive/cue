import test from 'node:test';
import assert from 'node:assert/strict';
import { replySchema, validate, ReplyValidationError } from '../advice.mjs';
import { Session } from '../session.mjs';

const context={recent:['The first line.', 'Two open tabs.'],excerpts:[],profile:'solo'};
const card={
  title:'Test',body:'Check the count.',why:'One user has two tabs.',say:'Can we check?',
  evidence:'Two open tabs.',alternatives:['Check the totals','Count distinct IDs'],reference:0
};
const result={facts:[],open:[],card};

test('validation identifies the field, item and failed rule without echoing the input',()=>{
  const cases=[
    [null,/reply object/],
    [{...result,card:undefined},/card object/],
    [{...result,facts:null},/Facts must be a list/],
    [{...result,open:Array(9).fill('private'),card:null},/Open questions.*at most 8.*received 9/],
    [{...result,facts:['valid','private'.padEnd(161)]},/Fact 2.*161.*160/],
    [{...result,open:['  ']},/Open question 1 is blank/]
  ];
  for(const [patch,pattern] of [
    [{title:'private'.padEnd(101)},/Title.*101.*100/],
    [{body:'private'.padEnd(521)},/Body.*521.*520/],
    [{why:42},/Explanation must be text/],
    [{why:'private'.padEnd(321)},/Explanation.*321.*320/],
    [{evidence:'private'.padEnd(201)},/Evidence.*201.*200/],
    [{evidence:'line. Two'},/Evidence.*exact quote/],
    [{evidence:'private'},/Evidence.*exact quote/],
    [{alternatives:['private']},/Alternatives.*exactly 2.*received 1/],
    [{alternatives:['valid','private'.padEnd(201)]},/Alternative 2.*201.*200/],
    [{reference:0.5},/Reference must be an integer/],
    [{reference:1},/Reference must be 0/]
  ])cases.push([{...result,card:{...card,...patch}},pattern]);
  for(const [input,pattern] of cases){
    assert.throws(()=>validate(input,context),err=>{
      assert.ok(err instanceof ReplyValidationError);
      assert.match(err.message,pattern);
      assert.doesNotMatch(err.message,/private/);
      return true;
    });
  }
});

test('field limits, evidence, reference indexing and Solo wording stay strict',()=>{
  const quote='q'.repeat(200),note={text:'note'};
  const conversation={profile:'conversation',recent:[quote],excerpts:[note]};
  const reply={facts:Array(8).fill('a'.repeat(160)),open:[],card:{
    ...card,title:'t'.repeat(100),body:'b'.repeat(520),why:'w'.repeat(320),say:'s'.repeat(240),
    evidence:quote,alternatives:['a'.repeat(200),'b'.repeat(200)],reference:1
  }};
  assert.equal(validate(reply,conversation).card.note,note);
  reply.card.reference=2;
  assert.throws(()=>validate(reply,conversation),/Reference.*0–1/);
  reply.card.reference=0;
  reply.card.say+='!';
  assert.throws(()=>validate(reply,conversation),/Suggested wording.*241.*240/);
  assert.ok(!('say' in validate(reply,{...conversation,profile:'solo'}).card));
});

test('a late rejection names the last segment the writer saw, not the newest speech',async t=>{
  const events=[];
  let finish;
  const idle=new Promise(resolve=>{finish=resolve});
  const s=new Session(event=>{
    events.push(event);
    if(event.type==='idle')finish();
  },{delay:0,engine:{
    ready:async()=>'fixture',
    decide:async()=>'invite_solLow',
    ask:async()=>{
      s.receive({type:'next'});
      return {...result,card:{...card,title:'x'.repeat(101)}};
    }
  }});
  t.after(()=>s.end());
  s.receive({type:'start',input:'correction',advice:true});
  s.receive({type:'next'});
  await idle;
  assert.equal(s.segments,2);
  assert.deepEqual(events.find(e=>e.type==='rejected'),{
    type:'rejected',segment:1,reason:'Title has 101 characters (limit 100)'
  });
  assert.ok(!events.some(e=>e.type==='advice'));
  assert.deepEqual(s.memory,{facts:[],open:[],prior:[]});
});

test('reply schemas and validation require a nonblank body even for one-line answers',()=>{
  const code='[...changes.keys()].sort((a, b) => a - b)';
  for(const profile of ['solo','conversation']){
    const schema=replySchema(profile==='solo');
    const {body}=schema.properties.card.anyOf[1].properties;
    const pattern=new RegExp(body.pattern);
    const reply=text=>({...result,card:{...card,title:'Numeric order',body:text}});
    const ctx={...context,profile};
    for(const blank of ['','   ','\n\t']){
      assert.equal(pattern.test(blank),false);
      assert.throws(()=>validate(reply(blank),ctx),/Body is blank/);
    }
    for(const text of [code,'First line\nSecond line']){
      assert.ok(pattern.test(text));
      assert.equal(validate(reply(text),ctx).card.body,text);
    }
  }
});
