import test from 'node:test';
import assert from 'node:assert/strict';
import { Speech, isSoundOnly } from '../audio.mjs';
import { Microphone } from '../public/mic.js';

test('resident Whisper starts on the second voiced frame and reads only complete clips',async()=>{
  const events=[];
  const speech=new Speech('en',text=>events.push(text),assert.fail);
  speech.startWorker=()=>{
    events.push('start');
    return {read:async pcm=>String(pcm.length/3200),close:()=>events.push('close')};
  };
  const voice=Buffer.alloc(3200,10), quiet=Buffer.alloc(3200);
  speech.push(quiet);
  speech.push(voice);
  assert.deepEqual(events,[]);
  speech.push(voice);
  assert.deepEqual(events,['start']);
  for(let i=0;i<10;i++)speech.push(quiet);
  await new Promise(setImmediate);
  speech.push(voice);
  speech.push(voice);
  speech.reset();
  assert.deepEqual(events,['start','13','close']);
});

test('silence, short pauses, overlap and cancellation', async()=>{
  const results=[], sizes=[];
  const speech=new Speech('pt',s=>results.push(s),assert.fail,async pcm=>{
    sizes.push(pcm.length/3200);
    return ['A reunião','Até sexta-feira.', 'sexta-feira com o time','late'][sizes.length-1];
  });
  const push=(count,value=0)=>{while(count--) speech.push(Buffer.alloc(3200,value))};
  push(500); push(6,10); push(7); push(8,10);
  assert.equal(sizes.length,0);
  push(10); push(160,10); push(10);
  await new Promise(setImmediate);
  assert.deepEqual(sizes,[34,150,35]);
  assert.deepEqual(results,['A reunião','Até sexta-feira.','com o time']);
  push(5,10);push(10);speech.reset();
  await new Promise(setImmediate);
  assert.equal(results.length,3);
  assert.equal(speech.frames.length,0);
});

test('permission denied and permission granted after End',async t=>{
  let stops=0, error;
  class Context {
    audioWorklet={addModule:async()=>{}};
    async resume(){}
    async close(){}
  }
  const devices={getUserMedia:async()=>{throw new DOMException('','NotAllowedError')}};
  Object.defineProperty(globalThis,'AudioContext',{value:Context,configurable:true});
  globalThis.navigator ??= {};
  Object.defineProperty(navigator,'mediaDevices',{value:devices,configurable:true});
  t.after(()=>{delete globalThis.AudioContext;delete navigator.mediaDevices});
  const mic=new Microphone();
  await mic.start(null,e=>error=e);
  assert.match(error,/blocked/);
  devices.getUserMedia=async()=>{mic.stop();return {getTracks:()=>[{stop:()=>stops++}]}};
  await mic.start(null,assert.fail);
  assert.equal(stops,1);
});

test('slow recognizer merges a burst of short clips without ending Live',async()=>{
  const jobs=[],results=[],status=[];
  const speech=new Speech('en',text=>results.push(text),assert.fail,
    pcm=>new Promise(resolve=>jobs.push({resolve,size:pcm.length/3200})),s=>status.push(s));
  function phrase(){
    for(let i=0;i<15;i++)speech.push(Buffer.alloc(3200,i<5?9:0));
  }
  for(let i=0;i<10;i++)phrase();
  assert.equal(jobs.length,1);
  assert.match(status.at(-1),/Catching up/);
  jobs[0].resolve('first');
  await new Promise(setImmediate);
  assert.equal(jobs[1].size,135);
  jobs[1].resolve('remaining');
  await new Promise(setImmediate);
  assert.deepEqual(results,['first','remaining']);
  assert.equal(status.at(-1),'');
  for(let i=0;i<100;i++)phrase();
  assert.ok(status.some(s=>s.includes('gap')));
  assert.ok(speech.queue.reduce((sum,c)=>sum+c.pcm.length,0)<=120*32000);
  speech.reset();
});

test('quiet rooms allow softer speech and gradual fan noise stays below the threshold',async()=>{
  const words=[];
  const speech=new Speech('en',text=>words.push(text),assert.fail,async()=>'soft');
  function frames(count,amplitude){
    const frame=Buffer.alloc(3200);
    for(let i=0;i<3200;i+=2)frame.writeInt16LE(i%4?amplitude:-amplitude,i);
    while(count--)speech.push(frame);
  }
  frames(30,20);
  frames(5,200);
  frames(10,20);
  await new Promise(setImmediate);
  assert.deepEqual(words,['soft']);
  speech.reset();
  for(let i=160;i<=420;i+=10)frames(10,i);
  frames(15,0);
  await new Promise(setImmediate);
  assert.deepEqual(words,['soft']);
});

test('sound captions alone are skipped while mixed speech, short answers and technical terms survive',()=>{
  for(const label of ['[BLANK_AUDIO]','[blank audio] ...','(keyboard typing)','[Background music]',
    '(bell dings)','[MUSIC PLAYING]','[Música de fundo]','(som de digitação)','♪ ♫','...', '[Music] (click) [Silêncio]']){
    assert.ok(isSoundOnly(label),label);
    assert.ok(!isSoundOnly(label+' Não.'),label);
  }
  for(const text of ['[API]','(retry)','Keyboard typing','Music','Espera!','A','2','[Music] Yes.','Hold on (typing)'])
    assert.ok(!isSoundOnly(text),text);
});
