// Opt-in. Synthetic text only. Uses the signed-in ChatGPT subscription.
import {readFileSync} from 'node:fs';
import {Codex} from '../../codex.mjs';
import {ReplyValidationError,validate,validateDetail} from '../../advice.mjs';
import {cases} from '../conversation/cases.mjs';

const samples=JSON.parse(readFileSync(new URL('../first-view/samples.json',import.meta.url)));
for(const id of ['clearance','door']){
  const recent=cases.find(c=>c.id===id).lines.slice(0,2).map(line=>line[1]);
  samples.push({id,tier:'solLow',context:{...samples[0].context,recent}});
}
const client=new Codex();
const signal=new AbortController().signal;
let total=0;
async function measure(fn){
  const start=performance.now();
  let tokens=null;
  try{
    const result=await fn(n=>{tokens=n;total+=n});
    return {ms:Math.round(performance.now()-start),tokens,result};
  }catch(error){
    return {ms:Math.round(performance.now()-start),tokens,error:error instanceof ReplyValidationError?error.message:'Generation failed'};
  }
}
try{
  await client.ready();
  for(const [index,{id,tier,context}] of samples.entries()){
    if(process.argv.includes('--note')&&id!=='with-note')continue;
    if(total>41500)break;
    const row={id,tier:client.routes[tier]};
    const {recent,excerpts}=context;
    const snapshot={recent,profile:'conversation',excerpts:excerpts.map(text=>({text,line:1,name:'Synthetic'}))};
    for(const primary of process.argv.includes('--note')?[true]:index%2?[true,false]:[false,true]){
      row[primary?'first':'full']=await measure(async usage=>{
        const reply=await client.ask(context,signal,usage,tier,primary);
        return validate(reply,snapshot,{primary}).card;
      });
    }
    const card=row.first.result;
    if(card){
      const insight={...card,note:card.note?.text};
      row.detail=await measure(async usage=>
        validateDetail(await client.detail({recent,insight},signal,usage,tier)));
    }
    console.log(JSON.stringify(row));
  }
}finally{client.close()}
