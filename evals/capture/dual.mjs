// Real dual-source Session and default local decoder. No model advice or
// hardware. Pace speech at real time to expose backlog on slow machines.
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {Session} from '../../session.mjs';

for(const language of ['pt','en']){
  let failure;
  const start=performance.now();
  const log=event=>console.log(JSON.stringify({language,ms:Math.round(performance.now()-start),...event}));
  const session=new Session(event=>{
    if(event.type==='error')failure=Error(event.text);
    if(['final','gap','echo'].includes(event.type))log(event);
  });
  try{
    session.receive({type:'start',profile:'conversation',input:'live',language,advice:false});
    session.receive({type:'tab',active:true});
    let clock=0;
    for(const i of [0,1,2]){
      const pcm=readFileSync('.local/capture/'+language+i+'.pcm');
      for(let offset=0;offset<pcm.length+44800;offset+=3200){
        const mic=Buffer.alloc(3200),tab=Buffer.alloc(3201);
        tab[0]=1;
        if(i===2)pcm.subarray(offset,offset+3200).copy(mic);
        else pcm.subarray(offset,offset+3200).copy(tab,1);
        await sleep(start+(clock+=100)-performance.now());
        if(failure)throw failure;
        session.samples(tab);
        session.samples(mic);
        if(offset<pcm.length&&offset+3200>=pcm.length)log({type:'clipEnd',i});
      }
    }
    while(session.audio.job&&!failure)await sleep(20);
    if(failure)throw failure;
  }finally{session.end()}
}
