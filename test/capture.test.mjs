import test from 'node:test';
import assert from 'node:assert/strict';
import {Speech} from '../audio.mjs';
import {Session} from '../session.mjs';
import {Microphone} from '../public/mic.js';

const start={type:'start',profile:'conversation',input:'live',language:'pt',advice:false};
const tick=()=>new Promise(setImmediate);
const silence=Buffer.alloc(3200);
function marker(seed){
  const signal=Buffer.alloc(3200);
  for(let i=0;i<signal.length;i+=2){
    seed=(1664525*seed+1013904223)>>>0;
    signal.writeInt16LE((seed>>>17)-16384,i);
  }
  return signal;
}
function phrase(speech,tab,mic){
  for(let i=0;i<15;i++){
    speech.push(i<5&&tab?tab:silence,true);
    speech.push(i<5&&mic?mic:silence);
  }
}

test('tab frames require explicit Live Conversation opt-in for each capture',()=>{
  for(const opts of [{profile:'solo'},{input:'script'},{}]){
    const session=new Session(()=>{},{recognize:async()=>''});
    try{
      session.receive({...start,...opts});
      const frame=Buffer.alloc(3201);
      frame[0]=1;
      const enable=()=>session.receive({type:'tab',active:true});
      assert.throws(()=>session.samples(frame));
      if(Object.keys(opts).length){assert.throws(enable);continue}
      enable();
      assert.throws(()=>session.samples(Buffer.alloc(3201,2)));
      session.samples(frame);
      assert.equal(session.audio.tab.history.length,1);
      session.receive({type:'pause'});
      enable();
      assert.equal(session.audio.tab,null);
      session.receive({type:'resume'});
      assert.throws(()=>session.samples(frame));
      enable();
      session.receive({type:'tab',active:false});
      assert.throws(()=>session.samples(frame));
    }finally{session.end()}
  }
});

test('suppress duplicated PCM but keep simultaneous speech, even identical text',async()=>{
  const finals=[],echoes=[];
  const speech=new Speech('pt',(...args)=>finals.push(args),assert.fail,async()=>'Sim.',
    (text,gap,echo)=>{if(echo)echoes.push(1)});
  speech.setTab(true);
  const a=marker(15),b=marker(10);
  phrase(speech,a,a);
  await tick();
  assert.deepEqual(finals,[['Sim.','tab']]);
  assert.equal(echoes.length,1);
  phrase(speech,a,b);
  await tick();
  assert.deepEqual(finals.slice(1),[['Sim.','tab'],['Sim.','mic']]);
  speech.reset();
});

test('one queue never mixes channels or publishes stale decodes on detach, restart, pause or end',async()=>{
  const jobs=[],finals=[];
  const speech=new Speech('en',(...args)=>finals.push(args),assert.fail,
    (pcm,language,signal)=>new Promise(resolve=>jobs.push({resolve,pcm,signal})));
  speech.setTab(true);
  const mic=marker(10),tab=marker(3);
  phrase(speech,tab,mic);
  phrase(speech,tab,mic);
  assert.equal(jobs.length,1);
  assert.equal(speech.queue.length,3);
  speech.setTab(false);
  assert.ok(jobs[0].signal.aborted);
  assert.equal(speech.queue.length,1);
  speech.setTab(true);
  phrase(speech,tab,null);
  jobs[0].resolve('old tab');
  await tick();
  for(const i of [1,2]){
    assert.ok(jobs[i].pcm.includes(mic));
    assert.ok(!jobs[i].pcm.includes(tab));
    jobs[i].resolve('mic '+i);
    await tick();
  }
  assert.deepEqual(finals,[['mic 1','mic'],['mic 2','mic']]);
  assert.ok(jobs[3].pcm.includes(tab));
  speech.reset();
  jobs[3].resolve('late');
  await tick();
  assert.equal(finals.length,2);
  assert.equal(speech.tab,null);
  assert.equal(speech.queue.length,0);
});

test('speaker metadata stays aligned across rolling windows, memory, review, evidence and original details',async()=>{
  const quote='A Joana vai medir o vão amanhã. Eu falo com a fábrica hoje.';
  const earlier='A entrega depende da medição.';
  const next='Preciso da medida.';
  const events=[],calls={};
  let done;
  const idle=new Promise(resolve=>{done=resolve});
  const engine={
    async ready(){return 'fixture'},
    async decide(stage,context){
      calls[stage]=context;
      return stage==='monitor'?{decision:'invite_solLow',problem:earlier,objective:quote}:'show';
    },
    async ask(context){
      calls.answer=context;
      session.final(next,'mic');
      return {facts:[],open:[],card:{title:'Vão',body:'Medida pendente.',evidence:quote,reference:0}};
    },
    async detail(context){
      calls.detail=context;
      return {say:'Quem vai falar com a fábrica?',why:'Ainda não sabemos o nome.',alternatives:['Pergunte.','Espere.']};
    }
  };
  const session=new Session(e=>{events.push(e);if(e.type==='idle')done()},{engine,delay:0,recognize:()=>{}});
  try{
    session.receive({...start,advice:true});
    for(let i=0;i<30;i++)session.final('Linha '+i,i%2?'tab':'mic');
    session.final(earlier,'mic');
    session.final(quote,'tab');
    await idle;
    const {monitor,answer,review}=calls;
    assert.deepEqual(monitor.channels,['tab','mic','tab','mic','tab']);
    assert.equal(monitor.recent.at(-1),quote);
    assert.equal(answer.recent.length,12);
    assert.equal(answer.problemChannel,'mic');
    assert.equal(answer.objectiveChannel,'tab');
    assert.deepEqual(review.earlierChannels,['mic','tab']);
    assert.deepEqual(review.newerChannels,['mic']);
    const {card,detailId}=events.find(e=>e.type==='advice');
    assert.equal(card.channel,'tab');
    assert.equal(card.evidence,quote);
    await session.receive({type:'detail',detailId});
    assert.deepEqual(calls.detail.channels,answer.channels);
    assert.equal(calls.detail.recent.at(-1),quote);
    assert.equal(calls.detail.insight.channel,'tab');
    assert.deepEqual(session.channels.length,24);
  }finally{session.end()}
});

test('same exact quote on both channels is ambiguous and source labels are never evidence',async()=>{
  const events=[];
  const text='I will call.';
  const session=new Session(e=>events.push(e),{recognize:()=>{}});
  try{
    session.receive(start);
    session.final(text,'tab');
    session.final(text,'mic');
    const job=new AbortController();
    job.start=performance.now();
    job.primary=true;
    for(const evidence of ['tab',text]){
      await session.publish(job,session.snapshot(),'solLow',false,
        {facts:[],open:[],card:{title:'Owner',body:'Who?',evidence,reference:0}});
    }
    assert.equal(events.filter(e=>e.type==='rejected').length,1);
    assert.equal(events.find(e=>e.type==='advice').card.channel,'unknown');
  }finally{session.end()}
});

test('late display grant, transient mute, persistent loss and stale callbacks cannot reopen capture',async t=>{
  globalThis.navigator??={};
  const devices={};
  Object.defineProperty(navigator,'mediaDevices',{value:devices,configurable:true});
  globalThis.MediaStream=class{};
  t.after(()=>{delete globalThis.MediaStream;delete navigator.mediaDevices});
  const states=[],mic=new Microphone();
  mic.node={close(){}};
  mic.capture=()=>mic.node;
  const track=()=>({stop(){this.stopped=true},getSettings:()=>({displaySurface:'browser'})});
  const stream=()=>{
    const video=track(),audio=track();
    return {video,audio,getVideoTracks:()=>[video],getAudioTracks:()=>[audio],getTracks:()=>[video,audio]};
  };
  const share=()=>mic.share(assert.fail,(active,message)=>states.push([active,message]));
  await share();
  assert.match(states.pop()[1],/unavailable/);
  devices.getDisplayMedia=async()=>{throw new DOMException('','NotAllowedError')};
  await share();
  assert.match(states.pop()[1],/blocked/);
  let finish;
  devices.getDisplayMedia=()=>new Promise(resolve=>{finish=resolve});
  const pending=share();
  const old=stream();
  mic.stopTab();
  const current=stream();
  current.audio.muted=true;
  devices.getDisplayMedia=async()=>current;
  await share();
  current.audio.onunmute();
  finish(old);
  await pending;
  assert.ok(old.video.stopped&&old.audio.stopped&&current.video.stopped);
  assert.ok(!current.audio.stopped);
  assert.deepEqual(states,[[true,undefined]]);
  current.audio.onended();
  assert.equal(states.at(-1)[0],false);
  assert.ok(current.audio.stopped);
  devices.getDisplayMedia=()=>new Promise(resolve=>{finish=resolve});
  const late=share();
  mic.stop();
  const final=stream();
  finish(final);
  await late;
  assert.ok(final.audio.stopped&&final.video.stopped);
  assert.equal(states.length,2);
});
