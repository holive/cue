// Offline, resident whisper.cpp. Decode fixed synthetic clips only once.
// Feed the VAD without wall-clock sleeps. Duration includes cold start per language.
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {Speech} from '../../audio.mjs';

function mixture(language){
  const [a,b]=[0,1].map(i=>readFileSync('.local/capture/'+language+i+'.pcm'));
  const mix=Buffer.alloc(Math.max(a.length,b.length));
  for(let i=0;i<mix.length;i+=2){
    const sample=pcm=>i<pcm.length?pcm.readInt16LE(i):0;
    mix.writeInt16LE((sample(a)+sample(b))/2,i);
  }
  return mix;
}

for(const language of ['pt','en']){
  const heard=[];
  const speech=new Speech(language,text=>heard.push(text),message=>{throw Error(message)});
  try{
    for(const i of process.argv.includes('--mix')?['mixed']:[0,1,2]){
      const pcm=i==='mixed'?mixture(language):readFileSync('.local/capture/'+language+i+'.pcm');
      const start=performance.now();
      for(let offset=-6400;offset<pcm.length+41600;offset+=3200){
        const frame=Buffer.alloc(3200);
        if(offset>=0)pcm.subarray(offset,offset+3200).copy(frame);
        speech.push(frame);
      }
      while(speech.job)await sleep(10);
      console.log(JSON.stringify({language,i,ms:Math.round(performance.now()-start),heard:heard.splice(0)}));
    }
  }finally{speech.reset()}
}
