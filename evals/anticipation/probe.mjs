import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {Codex} from '../../codex.mjs';
import {Session} from '../../session.mjs';
import {tasks,tiers,monitorModel,monitorEffort} from '../../luna.mjs';

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
export const cases=JSON.parse(read('cases.json'));
const modes={A:undefined,S:'solMedium',X:'astraMedium'};
const code=read('../../anticipation.mjs');
const digest=source=>createHash('sha256').update(JSON.stringify([
  cases,read('protocol.md'),source,read('../../session.mjs'),
  read('../../advice.mjs'),tasks,tiers,modes
])).digest('hex');

export const freeze=digest(code);
export function verifiedRevision(header){
  if(header.freeze===freeze)return 'current';
  // Digest the exact pre-fix source as data only. Never execute it, even on
  // the synthetic no-note replays. Reject unrelated drift in either digest.
  const release='20f137c55bac366f511c29689c78a5f9f4bc42f127417b79fc91ff8f15ebad5a';
  const pilot='895ba1bee296df5251bcb0133a07e39aff56da20ac77551b90605786af37fd02';
  const original=code.replace(/      \/\/ Keep the folder[^\n]*\n      const candidate=[^\n]*\n/,'')
    .replace('...context,candidate}', '...context,candidate:item.card}');
  if(freeze!==release || header.freeze!==pilot || digest(original)!==pilot)throw Error('Different trial revision');
  return 'pilot';
}

export async function replay(client,{id,lines,end},variant){
  const row={id,variant,arrivals:[],calls:[],cards:[],errors:[],retries:0};
  let origin;
  const now=()=>Math.round(performance.now()-origin);
  const pending=new Set();
  const session=new Session(event=>{
    const {type,card,stage,reason,failed}=event;
    if(type==='advice')row.cards.push({at:now(),card,heard:row.arrivals.length,
      early:!!event.early});
    if(type==='retry')row.retries++;
    if(failed || type==='rejected' || type==='error')row.errors.push(reason??type);
    if(type==='thinking' && stage==='answer')row.selected=event.selected;
  },{engine:client,anticipate:modes[variant]});
  const infer=client.infer;
  // One session at a time. Track by signal, never by most recently started call.
  client.infer=function(task,context,signal,usage,tier,prompt){
    const early=signal===session.anticipation?.item?.job.signal;
    const stage=early?(task?'verify':'draft'):task===tasks.monitor?'monitor':task?'review':'answer';
    const route=task?{model:monitorModel,effort:monitorEffort}:tiers[tier];
    const call={stage,at:now(),segment:row.arrivals.length,...route,tier,tokens:null};
    if(stage==='answer')call.selected=row.selected;
    row.calls.push(call);
    const work=infer.call(this,task,context,signal,(n,d)=>{call.tokens=n;usage(n,d)},tier,prompt)
      .then(result=>{
        call.result=early&&task?(result.approve?'approve':'drop'):result.decision??(result.card?'card':'null');
        return result;
      },error=>{
        call.result=signal.aborted?'canceled':'failed';
        throw error;
      }).finally(()=>{call.ms=now()-call.at;pending.delete(work)});
    pending.add(work);
    return work;
  };
  const timers=[];
  try{
    session.receive({type:'start',input:'script',profile:'conversation',advice:true});
    await client.ready();
    if(!session.connected)throw Error('Client unavailable');
    origin=performance.now();
    await new Promise(resolve=>{
      for(const [at,line] of lines)timers.push(setTimeout(()=>{
        row.arrivals.push(now());
        session.final(line);
      },at));
      timers.push(setTimeout(resolve,end));
    });
    row.duration=now();
    delete row.selected;
    return row;
  }finally{
    timers.forEach(clearTimeout);
    session.end();
    await Promise.allSettled([...pending,...Array.from(session.jobs,j=>j.done)]);
    client.infer=infer;
  }
}

async function run(){
  const client=new Codex();
  let calls=0,tokens=0;
  const full=()=>calls>=90||tokens>=130000;
  const infer=client.infer.bind(client);
  client.infer=async(task,context,signal,usage,...args)=>{
    if(full())throw Error('Budget exhausted');
    calls++;
    return infer(task,context,signal,(n,d)=>{tokens+=n;usage(n,d)},...args);
  };
  const start=performance.now();
  try{
    await client.ready();
    console.log(JSON.stringify({freeze,startupMs:Math.round(performance.now()-start),node:process.version,routes:client.routes}));
    for(const [i,sample] of cases.entries())for(let j=0;j<3;j++){
      if(full())throw Error('Incomplete comparison');
      console.log(JSON.stringify(await replay(client,sample,'ASX'[(i+j)%3])));
    }
  }finally{client.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv[2]==='--live')await run();
  else console.log({freeze,cases:cases.length,variants:Object.keys(modes),maxCalls:90,maxTokens:130000});
}
