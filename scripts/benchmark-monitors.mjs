// Usage: node scripts/benchmark-monitors.mjs [--live] [--focus] [--rounds=1] [--json]
import {readFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {Codex} from '../codex.mjs';
import {cases,stress} from './monitor-cases.mjs';
import {arms,compare,grade,summarize} from './monitor-comparison.mjs';

const {values:options}=parseArgs({options:{
  live:{type:'boolean'},focus:{type:'boolean'},json:{type:'boolean'},rounds:{type:'string'}
}});
const rounds=Number(options.rounds??1);
if(!Number.isSafeInteger(rounds)||rounds<1||(!options.live&&rounds!==1))
  throw Error('Use a positive integer for --rounds with --live.');
const all=[...cases,...stress];
const checks=options.focus?cases.filter(c=>['handoff approval','handoff approval alone','handoff success measure'].includes(c.name)):all;
const names=Object.keys(arms);
const rows=[];
function record(item,round,results){
  for(const row of results)rows.push({...row,item,round});
}

const source=options.live?'Live Codex monitor turns':'Recorded model agents, grouped inputs';
if(options.live){
  const client=new Codex();
  console.error('Planned monitor calls:',checks.length*rounds*names.length);
  try{
    await compare(client,checks,rounds,(item,round,results)=>{
      record(item,round,results);
      console.error('Completed round %d, %s',round,item.name);
    });
  }catch(error){
    console.error('Stopped after %d matched cases. %s',rows.length/names.length,error.message);
    process.exitCode=1;
  }finally{
    client.close();
  }
}else{
  const data=JSON.parse(await readFile(new URL('../experiments/monitor-agent-run.json',import.meta.url),'utf8'));
  for(const item of checks)record(item,1,names.map(arm=>({arm,answer:data[item.name][arm]})));
}

if(rows.length){
  const summary=names.map(arm=>summarize(arm,rows));
  const results=rows.map(({item,...row})=>({name:item.name,...row,...grade(item,row.answer)}));
  if(options.json)console.log(JSON.stringify({source,summary,results},null,2));
  else{
    console.log(source);
    console.table(summary);
    for(const row of results){
      if(row.failures.length)console.log('%s / %s / round %d — %s',row.arm,row.name,row.round,row.failures.join(', '));
    }
    if(options.live)console.log('Uncached USD is an illustrative estimate using the replay rates. Missing reports leave totals unknown.');
  }
}
