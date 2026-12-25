// Synthetic first bodies only. No private notes, monitor, audio or follow-up.
import {readFileSync} from 'node:fs';
import {Codex} from '../../codex.mjs';
import {validate,primaryInstructions,replySchema} from '../../advice.mjs';
import {retrieve as before} from './overlap.mjs';
import {retrieve as after} from '../../knowledge.mjs';

const projects=JSON.parse(readFileSync(new URL('projects.json',import.meta.url)));
const ids=['deposit','retry','unknown','conflict','scope','billing','retry-alone','deposit-alone'];
const confirm=process.argv.includes('--confirm');

if(process.argv[2]!=='--live'){
  console.log({ids,maxCalls:ids.length*2});
}else{
  const engine=new Codex();
  try{
    await engine.ready();
    const tier='solMedium';
    if(engine.routes[tier]!==tier)throw Error('Fixed comparison tier unavailable');
    for(const [i,id] of ids.entries()){
      const key=id.replace('-alone','');
      const project=projects.find(p=>p.cases.some(c=>c[0]===key));
      const [,query]=project.cases.find(c=>c[0]===key);
      const source=[{name:project.name,body:key===id?project.notes.join('\n'):project.notes[0]}];
      for(const variant of i%2?['after','before']:['before','after']){
        if(confirm && (variant!=='after'||!['deposit','retry'].includes(id)))continue;
        const excerpts=(variant==='before'?before:after)(source,query);
        const context={recent:[query],control:{profile:'conversation',mode:'Direct reply',direction:'',requested:false},
          memory:{facts:[],open:[],prior:[]},freshCount:1,excerpts:excerpts.map(e=>e.text)};
        const row={id,variant,tier,lines:excerpts.map(e=>e.line)};
        const start=performance.now();
        const signal=new AbortController().signal;
        const usage=n=>{row.tokens=n};
        // Preserve the exact Step 5 guidance for note-backed controls.
        const result=variant==='before' && excerpts.length
          ?await engine.infer(null,context,signal,usage,tier,{
            instructions:primaryInstructions+'\nCopy evidence only from recent, never from excerpts. Cite the supporting note separately in reference.',
            schema:replySchema(false,context.excerpts,true)
          })
          :await engine.ask(context,signal,usage,tier,true);
        row.ms=Math.round(performance.now()-start);
        try{
          row.card=validate(result,{...context,profile:'conversation',excerpts},{primary:true}).card;
        }catch(error){
          row.rejected=error.message;
        }
        console.log(JSON.stringify(row));
      }
    }
  }finally{engine.close()}
}
