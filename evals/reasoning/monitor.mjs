// Diagnostic only. Revisit three prior writer examples without generating bodies.
import {readFileSync} from 'node:fs';
import {Codex} from '../../codex.mjs';

if(process.argv[2]!=='--live')throw Error('Use --live for six subscription calls');
const samples=JSON.parse(readFileSync(new URL('../first-view/samples.json',import.meta.url)));
const client=new Codex();
const signal=new AbortController().signal;
let total=0;
try{
  await client.ready();
  for(const [index,id] of ['covered','delivery','deposit'].entries()){
    const {recent,control,memory,excerpts,freshCount}=samples.find(row=>row.id===id).context;
    const {facts,prior,open}=memory;
    for(const checks of index%2?[true,false]:[false,true]){
      if(total>=12000)throw Error('Stopped after 12,000 reported tokens');
      client.decisionChecks=checks;
      const row={id,checks,tokens:null};
      const start=performance.now();
      try{
        const result=await client.decide('monitor',{freshCount,facts,control,recent,prior,open,excerpts},
          signal,n=>{total+=n;row.tokens=n});
        row.decision=result.decision??result;
      }catch{row.failed=true}
      console.log(JSON.stringify({...row,ms:Math.round(performance.now()-start)}));
    }
  }
}finally{client.close()}
