// Opt in explicitly. No variable inputs or user-selected notes.
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Codex} from '../../codex.mjs';
import {Session} from '../../session.mjs';
import {tasks,decisionMonitor,tiers} from '../../luna.mjs';
import {primaryInstructions,decisionInstructions,replySchema} from '../../advice.mjs';

export const cases=JSON.parse(readFileSync(new URL('cases.json',import.meta.url)));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const freeze=digest({cases,protocol:readFileSync(new URL('protocol.md',import.meta.url),'utf8'),
  monitor:tasks.monitor,decisionMonitor,primaryInstructions,decisionInstructions,schema:replySchema(false,[],true),tiers});

export async function replay(engine,{id,speech},checks){
  const row={id,checks,calls:[]};
  let start,done;
  const idle=new Promise(resolve=>{done=resolve});
  const session=new Session(e=>{
    if(e.type==='thinking'){
      const {stage,model,effort,tier,selected}=e;
      row.calls.push({stage,model,effort,tier,selected,tokens:null});
    }
    if(e.type==='usage')row.calls.at(-1).tokens=e.tokens;
    if(e.type==='timing'){
      if(e.stage==='queue')row.queueMs=Math.round(e.ms);
      else row.calls.at(-1).ms=Math.round(e.ms);
    }
    if(e.type==='advice'){
      row.displayMs=Math.round(performance.now()-start);
      row.card=e.card;
    }
    if(e.type==='rejected')row.rejected=e.reason;
    if(e.type==='quiet'||e.type==='wait')row.silence=e.duplicate?'duplicate':e.type;
    if(e.failed||e.type==='error'){row.failed=true;done()}
    if(e.type==='idle')done();
  },{engine:{
    ready:()=>engine.ready(),routes:engine.routes,
    decide:(...args)=>engine.decide(...args),
    ask:(context,...args)=>{
      row.writerInput=digest(context);
      return engine.ask(context,...args);
    },
    detail:()=>{throw Error('Unexpected expansion')}
  }});
  try{
    session.receive({type:'start',input:'script',profile:'conversation',advice:true});
    start=performance.now();
    for(const line of speech)session.final(line);
    await idle;
    row.elapsedMs=Math.round(performance.now()-start);
    return row;
  }finally{session.end()}
}

async function run(){
  let calls=0,tokens=0;
  const full=()=>calls>=60||tokens>=95000;
  const engine=new Codex();
  const infer=engine.infer.bind(engine);
  engine.infer=(task,context,signal,usage,...args)=>{
    if(full())throw Error('Budget exhausted');
    calls++;
    return infer(task,context,signal,(n,details)=>{tokens+=n;usage(n,details)},...args);
  };
  const start=performance.now();
  try{
    await engine.ready();
    console.log(JSON.stringify({freeze,startupMs:Math.round(performance.now()-start),routes:engine.routes,tiers}));
    for(const [index,item] of cases.entries()){
      for(const checks of index%2?[true,false]:[false,true]){
        if(full())throw Error('Incomplete comparison');
        engine.decisionChecks=checks;
        console.log(JSON.stringify(await replay(engine,item,checks)));
      }
    }
  }finally{engine.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv[2]==='--live')await run();
  else console.log({freeze,cases:cases.length,maxCalls:60,maxTokens:95000});
}
