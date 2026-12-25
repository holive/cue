import {parseArgs} from 'node:util';
import {appendFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {cases} from './cases.mjs';
import {MeasuredCodex} from './paths.mjs';
import {historical,scheduler,gates,plan,replay} from './replay.mjs';
import {blind,resources,score} from './score.mjs';

const str={type:'string'},flag={type:'boolean'};
const {values:args}=parseArgs({options:{
  live:flag,preflight:flag,help:flag,'dry-run':flag,packet:str,score:str,case:str,mode:str,split:str,
  repeat:str,variants:str,historical:str,'max-calls':str,'max-tokens':str
}});
if(args.help){
  console.log(`npm run eval:conversation -- [--dry-run | --preflight | --live | --packet DIR | --score DIR]
  [--split development|validation] [--case id,id] [--repeat 1..10] [--mode frozen|moving|both]
  [--variants ABC|ABCF|H] [--historical PATH] [--max-calls 75] [--max-tokens 120000]`);
  process.exit(0);
}
const save=(file,data)=>writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
const read=file=>JSON.parse(readFileSync(file,'utf8'));
if([args.live,args.preflight,args['dry-run'],args.packet,args.score].filter(Boolean).length>1)throw Error('Select one mode');
if(args.score||args.packet){
  const dir=args.score||args.packet;
  const {samples,trials}=read(dir+'/plan.json');
  const rows=readFileSync(dir+'/results.jsonl','utf8').trim().split('\n').map(line=>JSON.parse(line));
  if(args.packet){
    const {key,packets}=blind(rows,samples);
    save(dir+'/key.json',key);
    save(dir+'/blind.json',packets);
    process.exit(0);
  }
  const report=score(rows,samples,read(dir+'/key.json'),read(dir+'/ratings.json'));
  report.complete=rows.length===trials.length&&trials.every((trial,i)=>
    Object.entries(trial).every(([field,value])=>rows[i][field]===value));
  save(dir+'/report.json',report);
  console.log(JSON.stringify(report.groups,null,2));
  console.log('Review eligibility and paired comparisons before any decision. Complete:',report.complete);
  process.exit(0);
}

const git=(cwd,...params)=>execFileSync('git',['-C',cwd,...params],{encoding:'utf8'}).trim();
const variants=args.variants??'ABC';
const split=args.split??'development';
const modes=({frozen:['frozen'],moving:['moving'],both:['frozen','moving']})[args.mode??'both'];
const rounds=Number(args.repeat??1),limit=Number(args['max-calls']??75),budget=Number(args['max-tokens']??120000);
if(!['ABC','ABCF','H'].includes(variants)||!Array.isArray(modes)||
    ![rounds,limit,budget].every(x=>Number.isSafeInteger(x)&&x>0)||rounds>10)throw Error('Invalid plan. See --help');
const ids=args.case?.split(',');
const samples=cases.filter(c=>c.split===split&&(!ids||ids.includes(c.id)));
if(!samples.length||(ids&&samples.length!==ids.length))throw Error('Check case IDs and split');
const trials=plan(samples,variants,rounds,modes);
console.log({split,scenarios:samples.length,runs:trials.length,variants,modes,rounds,limit,budget});
if(!args.live&&!args.preflight){
  console.log(samples.map(c=>c.id).join(', '));
  console.log('Dry run. No requests or ratings.');
  process.exit(0);
}
let SessionClass;
if(variants==='H'){
  if(!args.historical||git(args.historical,'rev-parse','HEAD')!==historical||
      git(args.historical,'status','--porcelain','--untracked-files=no'))throw Error('Use a clean historical worktree');
  SessionClass=(await import(pathToFileURL(resolve(args.historical,'session.mjs')))).Session;
}
const client=new MeasuredCodex();
const infer=client.infer.bind(client);
let starts=0,tokens=0,stopped=false;
client.infer=(task,context,signal,usage,...rest)=>{
  if(starts>=limit||tokens>=budget||stopped)throw Error('Stopped');
  starts++;
  return infer(task,context,signal,(t,d)=>{tokens+=t;usage(t,d)},...rest);
};
process.once('SIGINT',()=>{stopped=true;client.close()});
const rows=[];
let dir;
try{
  const cli=execFileSync('codex',['--version'],{encoding:'utf8'}).trim();
  console.log(cli);
  await client.ready();
  console.log(client.routes,client.startups);
  if(args.live){
    dir='.local/conversation/'+new Date().toISOString().replaceAll(':','-');
    mkdirSync(dir,{recursive:true});
    const metadata={commit:git('.','rev-parse','HEAD'),dirty:!!git('.','status','--porcelain'),
      scheduler:variants==='H'?historical:scheduler,cli,node:process.version,input:'synthetic finalized text',
      routes:client.routes,startups:client.startups,gates,samples,trials,limit,budget};
    save(dir+'/plan.json',metadata);
    console.log(dir);
    for(const trial of trials){
      if(stopped||starts>=limit||tokens>=budget)break;
      const row=await replay(client,samples.find(c=>c.id===trial.id),trial,SessionClass);
      appendFileSync(dir+'/results.jsonl',JSON.stringify(row)+'\n');
      rows.push(row);
      console.log(rows.length,trial.mode,trial.id,trial.variant,starts,tokens,row.failures);
      if(row.failures.some(f=>f==='status'||f==='error'))break;
    }
  }
}catch{
  console.error('Run stopped. Check git checkout, Codex CLI 0.179.0 or 0.180.0, ChatGPT login and model access.');
  process.exitCode=1;
}finally{
  client.close();
  if(dir&&rows.length){
    const {key,packets}=blind(rows,samples);
    save(dir+'/key.json',key);
    save(dir+'/blind.json',packets);
    save(dir+'/usage.json',{starts,tokens,startups:client.startups,
      byMode:modes.map(mode=>({mode,...resources(rows.filter(r=>r.mode===mode))}))});
  }
  if(args.live&&rows.length!==trials.length){
    console.error('Incomplete. Do not rank variants.');
    process.exitCode=1;
  }
}
