// Feed generated PCM through the real Session at virtual 100 ms intervals.
// Match an exact interior waveform to the corresponding frozen local ASR
// result. This tests routing, not another Whisper run or speaker recognition.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Session} from '../../session.mjs';

const rows=readFileSync(new URL('./asr.jsonl',import.meta.url),'utf8').trim().split('\n').map(s=>JSON.parse(s));
const times=[];
const totals={};
for(const language of ['pt','en']){
  const clips=rows.filter(row=>row.language===language).map(({i,heard})=>{
    const pcm=readFileSync('.local/capture/'+language+i+'.pcm');
    const at=Math.floor(pcm.length/4)*2;
    return {pcm,key:pcm.subarray(at,at+1600),text:heard[0]};
  });
  for(const count of [2,3]){
    const remote=clips.slice(0,count-1);
    for(const mode of ['mic','separate','echo','simultaneous']){
      const result=totals[mode]??={meetings:0,tab:0,remote:0,mic:0,echo:0};
      result.meetings++;
      result.remote+=remote.length;
      const finals=[];
      const session=new Session(e=>{
        if(e.type==='error')assert.fail(e.text);
        if(e.type==='echo')result.echo++;
        if(e.type==='final')finals.push([e.text,e.channel]);
      },{recognize:async pcm=>{
        const owners=clips.filter(c=>pcm.includes(c.key));
        assert.equal(owners.length,1,'unknown or mixed channels reached the recognizer');
        return owners[0].text;
      }});
      session.receive({type:'start',profile:'conversation',input:'live',language,advice:false});
      if(mode!=='mic')session.receive({type:'tab',active:true});
      async function feed(tab,local){
        let mic=local?.pcm;
        if(mode==='echo'&&tab){
          // Attenuated copy delayed by 137 ms.
          mic=Buffer.alloc(tab.pcm.length+4384);
          for(let i=0;i<tab.pcm.length;i+=2)mic.writeInt16LE(tab.pcm.readInt16LE(i)*.24,i+4384);
        }
        for(let i=0;i<Math.max(tab?.pcm.length||0,mic?.length||0)+48000;i+=3200){
          const a=Buffer.alloc(3200),b=Buffer.alloc(3201);
          b[0]=1;
          tab?.pcm.subarray(i,i+3200).copy(b,1);
          mic?.subarray(i,i+3200).copy(a);
          const start=performance.now();
          if(mode!=='mic')session.samples(b);
          session.samples(a);
          times.push(performance.now()-start);
          await Promise.resolve();
        }
      }
      try{
        // Voice 2 joins the same tab and leaves again. No roster is supplied.
        for(const clip of remote)await feed(clip,mode==='simultaneous'&&clip===remote.at(-1)?clips[2]:null);
        if(mode!=='simultaneous')await feed(null,clips[2]);
        const expected=mode==='mic'?[]:remote.map(c=>[c.text,'tab']);
        expected.push([clips[2].text,'mic']);
        assert.deepEqual(finals.sort(),expected.sort(),language+' '+count+' '+mode);
        result.tab+=finals.filter(([,source])=>source==='tab').length;
        result.mic+=finals.filter(([,source])=>source==='mic').length;
      }finally{session.end()}
    }
  }
}
assert.equal(totals.echo.echo,6);
console.log(totals);
console.log('Worst synchronous frame processing (ms), excluding decode',Math.max(...times).toFixed(2));
