import {parseArgs} from 'node:util';
import {mkdirSync,writeFileSync,appendFileSync} from 'node:fs';
import {Codex} from '../codex.mjs';
import {monitorModel,monitorEffort} from '../luna.mjs';
import {cases} from './monitor-cases.mjs';
import {variants,prepare,measure,report} from './monitor-lab.mjs';

const {values:opts}=parseArgs({options:{
  repeat:{type:'string',default:'1'},lang:{type:'string'},case:{type:'string'},
  'dry-run':{type:'boolean'},help:{type:'boolean'}
}});
if(opts.help){
  console.log('npm run eval:monitor -- [--case peak-8] [--lang en|pt] [--repeat 1..20] [--dry-run]');
  process.exit(0);
}
const rounds=Number(opts.repeat);
if(!Number.isInteger(rounds)||rounds<1||rounds>20)throw Error('Use --repeat 1..20');
const samples=cases.filter(c=>(opts.lang===undefined||opts.lang===c.lang)&&(opts.case===undefined||opts.case===c.id));
if(!samples.length)throw Error('No cases matched. Use en or pt and a case ID from evals/monitor-cases.mjs.');
const total=samples.length*rounds*variants.length;
const header=monitorModel+' '+monitorEffort+' | '+samples.length+' cases x 4 variants x '+rounds+' rounds = '+total+' monitor calls';
console.log(header);
if(opts['dry-run']){
  for(const sample of samples)for(const v of variants)prepare(v,sample.context);
  console.log('Dry run. No model calls or scores.');
  process.exit(0);
}

const client=new Codex();
const controller=new AbortController();
process.once('SIGINT',()=>controller.abort());
const rows=[];
const dir='.local/monitor/'+new Date().toISOString().replaceAll(':','-');
mkdirSync(dir,{recursive:true});
console.log('Reports: '+dir);
writeFileSync(dir+'/run.json',JSON.stringify({monitorModel,monitorEffort,rounds,samples,
  prompts:variants.map(v=>[v,...[false,true].map(holding=>prepare(v,{recent:[],freshCount:0,control:{holding}}).task)])},null,2));
try{
  await client.ready();
  for(let round=1;round<=rounds;round++){
    for(const [i,sample] of samples.entries()){
      // Rotate the first variant to distribute ordering effects.
      for(let j=0;j<variants.length;j++){
        controller.signal.throwIfAborted();
        const variant=variants[(i+round-1+j)%variants.length];
        const row=await measure(client,variant,sample,round,controller.signal);
        appendFileSync(dir+'/results.jsonl',JSON.stringify(row)+'\n');
        rows.push(row);
        console.error('['+rows.length+'/'+total+']',variant,sample.lang,sample.id,row.decision,row.outcome,row.ms+'ms');
      }
    }
  }
}catch(error){
  console.error('Stopped:',error.message,'Check Codex CLI 0.179.0 or 0.180.0 and ChatGPT login.');
  process.exitCode=1;
}finally{
  client.close();
  const status=rows.length===total?'Complete':'INCOMPLETE '+rows.length+'/'+total+'; do not rank variants';
  const summary=[header,status,report(rows)].join('\n');
  writeFileSync(dir+'/summary.txt',summary+'\n');
  console.log(summary);
}
