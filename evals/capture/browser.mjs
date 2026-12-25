// No real sources. Generated MediaStreams exercise the actual worklet, WS,
// local VAD, clip queue, Session and UI. Decode marker frequencies, not words.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {createDemoServer} from '../../server.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
const clips=[],errors=[];
const server=createDemoServer({recognize:async pcm=>{
  const crossings=[];
  for(let i=2;i<pcm.length;i+=2)if(pcm.readInt16LE(i)>200 && pcm.readInt16LE(i-2)<=200)crossings.push(i);
  const tone=Math.round(16000*(crossings.length-1)*2/(crossings.at(-1)-crossings[0]));
  const text=tone>550?'Remote marker':'Local marker';
  clips.push({text,tone,at:performance.now()});
  return text;
}}).listen(0,'127.0.0.1');
await once(server,'listening');
const page=await browser.newPage({viewport:{width:480,height:800},reducedMotion:'reduce'});
page.setDefaultTimeout(6000);
page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>{
  const sources={},tracks=[];
  const context=new AudioContext({sampleRate:48000});
  function input(name){
    const sink=context.createMediaStreamDestination();
    sources[name]=sink;
    tracks.push(...sink.stream.getTracks());
    return sink.stream;
  }
  input('tab');
  window.tracks=tracks;
  navigator.mediaDevices.getUserMedia=async options=>{
    if(options.video || options.audio.channelCount!==1)throw Error();
    await context.resume();
    return input('mic');
  };
  window.play=(name,leak=false)=>{
    const osc=context.createOscillator();
    const hz=name==='mic'?440:660;
    osc.frequency.setValueAtTime(hz-100,context.currentTime);
    osc.frequency.linearRampToValueAtTime(hz+100,context.currentTime+0.65);
    const gain=context.createGain();
    gain.gain.value=0.25;
    osc.connect(gain).connect(sources[name]);
    if(leak){
      const echo=context.createGain();
      echo.gain.value=0.22;
      const delay=context.createDelay();
      delay.delayTime.value=0.12;
      gain.connect(delay).connect(echo).connect(sources.mic);
    }
    osc.start();
    osc.stop(context.currentTime+0.65);
    return new Promise(resolve=>osc.onended=()=>resolve());
  };
  window.shares=0;
  navigator.mediaDevices.getDisplayMedia=async options=>{
    window.shares++;
    if(!options.audio || options.systemAudio!=='exclude')throw Error();
    // A blank 1-pixel canvas stands in for the mandatory, discarded video.
    const video=document.createElement('canvas');
    video.width=video.height=1;
    const stream=video.captureStream();
    const [track]=stream.getTracks();
    tracks.push(track);
    const mode=window.mode;
    track.getSettings=()=>({displaySurface:mode==='window'?'window':'browser'});
    if(mode!=='noaudio')stream.addTrack(input('tab').getAudioTracks()[0]);
    if(mode==='pending')await new Promise(resolve=>window.resolveShare=resolve);
    return stream;
  };
});
try{
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.selectOption('#homeMode','conversation');
  await page.click('#localStart');
  await page.waitForFunction(()=>document.querySelector('#live').textContent==='Mic on');
  const play=(name,leak=false)=>page.evaluate(([name,leak])=>play(name,leak),[name,leak]);
  const waitFor=count=>page.waitForFunction(n=>document.querySelectorAll('#feed .line').length>=n,count);
  await play('tab');
  await page.waitForTimeout(1400);
  assert.equal(clips.length,0);
  await play('mic');
  const localEnd=performance.now();
  await waitFor(1);
  await play('tab',true);
  await waitFor(2);
  assert.deepEqual(clips.map(c=>c.text),['Local marker','Remote marker']);
  assert.equal(await page.evaluate(()=>shares),0);
  console.log('Chromium',browser.version(),'mic only: isolated tab 0/1, simulated leakage 1/1, local 1/1. Marker Hz',clips.map(c=>c.tone),'local end to clip ms',Math.round(clips[0].at-localEnd));
  const status=text=>page.waitForFunction(t=>document.querySelector('#connection').textContent.includes(t),text);
  const share=async mode=>{
    await page.evaluate(mode=>{window.mode=mode},mode);
    await page.click('#shareTab');
    await page.click('#consentTab');
  };
  const assertClosed=async()=>assert.ok(await page.evaluate(()=>tracks.slice(1).every(t=>t.readyState==='ended')));
  await page.click('#shareTab');
  await page.click('#close');
  assert.equal(await page.evaluate(()=>shares),0);
  for(const [mode,message] of [['window','Select the meeting tab'],['noaudio','No tab audio']]){
    await share(mode);
    await status(message);
    assert.ok(await page.evaluate(()=>tracks.slice(2).every(t=>t.readyState==='ended')));
  }
  await share('pending');
  await page.waitForFunction(()=>window.resolveShare);
  await page.click('#pause');
  await page.evaluate(()=>window.resolveShare());
  await assertClosed();
  await page.click('#pause');
  await status('Mic only');
  assert.equal(await page.evaluate(()=>shares),3);
  await share('tab');
  await status('Tab on');
  assert.ok(await page.evaluate(()=>tracks.filter(t=>t.kind==='video').every(t=>t.readyState==='ended')));
  await status('no recent sound');
  await play('tab');
  const remoteEnd=performance.now();
  await waitFor(3);
  assert.match(await page.locator('#feed .line').last().textContent(),/Meeting tab.*Remote marker/);
  await play('mic');
  const pairedEnd=performance.now();
  await waitFor(4);
  assert.match(await page.locator('#feed .line').last().textContent(),/Microphone.*Local marker/);
  await play('tab',true);
  await waitFor(5);
  await page.waitForTimeout(600);
  console.log('Detected markers',clips.map(c=>c.tone),'tab and paired mic end to clip ms',Math.round(clips[2].at-remoteEnd),Math.round(clips[3].at-pairedEnd));
  assert.equal(clips.length,5,'no second clip from the delayed mic copy');
  await page.evaluate(()=>Promise.all([play('mic'),play('tab')]));
  await waitFor(7);
  assert.deepEqual(clips.slice(5).map(c=>c.text).sort(),['Local marker','Remote marker']);
  await page.evaluate(()=>tracks.at(-1).dispatchEvent(new Event('ended')));
  await status('Tab audio lost');
  await share('tab');
  await status('Tab on');
  await page.click('#shareTab');
  await status('Tab off');
  await share('tab');
  await status('Tab on');
  await page.click('#pause');
  await assertClosed();
  await page.click('#pause');
  await status('Mic only');
  await share('tab');
  await status('Tab on');
  await page.evaluate(()=>tracks.at(-1).dispatchEvent(new Event('mute')));
  await status('Tab audio lost');
  await share('tab');
  await status('Tab on');
  // The last input acquired before the latest two shares was the microphone.
  await page.evaluate(()=>tracks.slice(1).find(t=>t.readyState==='live').dispatchEvent(new Event('ended')));
  await status('Resume to retry');
  await assertClosed();
  await page.click('#pause');
  await status('Mic only');
  assert.doesNotMatch(await page.locator('#connection').textContent(),/Resume to retry/);
  await share('tab');
  await status('Tab on');
  await page.click('#end');
  await assertClosed();
  assert.deepEqual(errors,[]);
  console.log('Passed consent, missing/wrong source, late permission, silence, source labels, simultaneous signals, stop/restart, pause/end.');

}finally{
  await browser.close();
  server.shutdown();
}
