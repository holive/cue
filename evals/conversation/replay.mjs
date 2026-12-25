import {Session} from '../../session.mjs';
import {services} from './paths.mjs';

export const scheduler='30755bb0a5f38e751a80f91b1bcd89cd8b14dbd9';
export const historical='bf0604925022f07351c5bef0c0ea044cb87af535';

// Preregister before looking at ratings. Percentage differences are absolute.
export const gates={
  minimum:'Three rotations of all held-out cases, both languages, both modes, matched routes, complete usage and independent ratings.',
  gain:'C vs EACH of A and B: ≥1500 ms lower paired median latency or ≥10 pp critical recall gain.',
  guardrails:'No loss >5 pp in precision, critical recall, depth, readability, appropriate silence, ownership or memory accuracy. No stale or cross-session updates.',
  budget:'Per quiet and active minute, ≤1.25× tokens and ≤1.10× calls of each comparator. No unreported usage.',
  uncertainty:'Require paired scenario bootstrap 95% intervals to clear the relevant bounds. Otherwise retain A. Prefer B to C on a tie only if B independently clears A.'
};

export function plan(samples,variants,rounds,modes){
  const rows=[];
  for(const mode of modes)for(let round=0;round<rounds;round++)for(const [i,sample] of samples.entries()){
    const snapshots=mode==='moving'?[null]:[...new Set(sample.opportunities.map(o=>o.at))];
    if(!snapshots.length)snapshots.push(sample.lines.at(-1)[0]);
    for(const [k,cut] of snapshots.entries())for(let j=0;j<variants.length;j++){
      const variant=variants[(round+i+j+k)%variants.length];
      rows.push({variant,mode,round:round+1,id:sample.id,cut});
    }
  }
  return rows;
}

export async function replay(client,sample,trial,SessionClass=Session){
  const frozen=trial.mode==='frozen';
  const lines=sample.lines.filter(([at])=>!frozen||at<=trial.cut);
  const run={...trial,origin:performance.now(),calls:[],validations:[],arrivals:[],events:[],cards:[],failures:[]};
  const now=()=>performance.now()-run.origin;
  const timers=[];
  let finish;
  const done=new Promise(resolve=>{finish=resolve});
  // The historical Session has one job and no completion promise.
  let lastRun;
  class HistoricalRun extends SessionClass {
    run(){return lastRun=super.run()}
  }
  const Runner=trial.variant==='H'?HistoricalRun:SessionClass;
  const session=new Runner(event=>{
    const {type,card,reason,stage,ms,tier,selected,failed,duplicate}=event;
    const at=now();
    // Never persist local folder names, process errors, or raw transport data.
    if(type==='advice')run.cards.push({at,card});
    if(failed||type==='error'||type==='rejected')run.failures.push(reason??type);
    if(type==='idle'||type==='memory')run.events.push({at,type,problem:session.problem,
      objective:session.objective,facts:session.memory.facts,open:session.memory.open});
    else if(!['started','final','usage','status'].includes(type))
      run.events.push({at,type,reason,stage,ms,tier,selected,duplicate});
    if(frozen && (type==='idle'||failed||type==='error'))finish();
  },services(client,trial.variant,run));
  try{
    session.receive({type:'start',input:'script',profile:'conversation',advice:true});
    if(sample.note)session.receive({type:'source',name:'Synthetic',body:sample.note});
    run.origin=performance.now();
    // Schedule from a common epoch. Never gate input on answer, idle, or a turn callback.
    for(const [at,text] of lines){
      const inject=()=>{
        run.arrivals.push({planned:at,at:now()});
        session.final(text);
      };
      if(frozen||!at)inject();
      else timers.push(setTimeout(inject,Math.max(0,at-now())));
    }
    timers.push(setTimeout(()=>{
      if(frozen)run.failures.push('timeout');
      finish();
    },(frozen?240000:sample.end)-now()));
    await done;
    run.duration=now();
    run.memory={problem:session.problem,objective:session.objective,...session.memory};
  }finally{
    for(const timer of timers)clearTimeout(timer);
    const pending=session.jobs?[...session.jobs].map(job=>job.done):[lastRun];
    session.end();
    await Promise.allSettled(pending);
    delete run.origin;
  }
  return run;
}
