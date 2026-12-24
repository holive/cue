import {Session} from '../session.mjs';
import {tasks, monitorModel, lunaEffort, tiers} from '../luna.mjs';

export const arms={
  lunaHigh:{model:monitorModel,effort:lunaEffort},
  solLow:tiers.solLow,
  solMedium:tiers.solMedium
};

// Uncached scenario based on the rates implied by the supplied Cue diagnostics.
// USD per million input/output tokens. Reasoning is included in output.
const prices={'gpt-6-luna':[0.10,0.50],'gpt-6.2-sol':[2,10]};

export function grade({context,decision,memory},answer){
  const schema=tasks.monitor.schema;
  const valid=schema.properties.decision.enum.includes(answer?.decision)
    && Object.keys(answer).length===schema.required.length
    && ['problem','objective'].every(k=>answer[k]===null || typeof answer[k]==='string');
  const failures=[];
  if(!valid)failures.push('schema');
  const {problem,objective,recent,freshCount}=context;
  const s=new Session(()=>{});
  Object.assign(s,{problem,objective,checked:recent.length});
  if(valid)s.updateMemory(answer,recent,freshCount);
  for(const [key,expected] of Object.entries(memory)){
    const matches=expected==='keep'?s[key]===context[key]
      :expected==='clear'?s[key]===undefined:s[key]?.includes(expected);
    if(!valid || !matches)failures.push(key);
  }
  const invited=valid && answer.decision!=='wait';
  if(decision==='invite' && !invited)failures.push('missed');
  if(decision==='wait' && invited)failures.push('unnecessary');
  if(s.tracking?.problem.ignored || s.tracking?.objective.ignored)failures.push('invalid quote');
  return {invited,failures};
}

// Each checkpoint uses a fixed starting state. An error in an earlier case
// cannot silently give one model a different input for a later case.
export async function measure(client,arm,item){
  const route=arms[arm];
  let usage;
  const report=(tokens,details)=>{usage={...details,totalTokens:tokens}};
  const start=performance.now();
  let answer;
  try{
    answer=await client.runTurn(tasks.monitor,item.context,new AbortController().signal,report,route);
  }catch(error){
    if(!(error instanceof SyntaxError))throw error;
    answer=null;
  }
  return {arm,answer,ms:Math.round(performance.now()-start),usage};
}

export async function compare(client,checks,rounds,onCase){
  await client.ready();
  for(const name of ['solLow','solMedium']){
    if(client.routes[name]!==name)throw Error(name+' unavailable. No fallback allowed in this comparison.');
  }
  const names=Object.keys(arms);
  for(let round=0;round<rounds;round++){
    for(const [index,item] of checks.entries()){
      const rows=[];
      for(let offset=0;offset<names.length;offset++){
        const arm=names[(index+round+offset)%names.length];
        rows.push(await measure(client,arm,item));
      }
      onCase(item,round+1,rows);
    }
  }
}

export function summarize(arm,rows){
  const runs=rows.filter(r=>r.arm===arm);
  const scores=runs.map(r=>grade(r.item,r.answer));
  const count=label=>scores.filter(s=>s.failures.includes(label)).length;
  const ratio=(n,total)=>total?n+'/'+total:'—';
  const memory=runs.filter(r=>Object.keys(r.item.memory).length).length;
  const memoryFailures=scores.filter(s=>s.failures.includes('problem')||s.failures.includes('objective')).length;
  const summary={
    arm,cases:runs.length,invites:scores.filter(s=>s.invited).length,
    memory:ratio(memory-memoryFailures,memory),
    missed:ratio(count('missed'),runs.filter(r=>r.item.decision==='invite').length),
    unnecessary:ratio(count('unnecessary'),runs.filter(r=>r.item.decision==='wait').length),
    invalid:count('schema')+count('invalid quote')
  };
  const times=runs.map(r=>r.ms).filter(Number.isFinite).sort((a,b)=>a-b);
  if(!times.length)return summary;
  const reports=runs.map(r=>r.usage).filter(u=>Number.isSafeInteger(u?.totalTokens));
  const sum=key=>reports.reduce((total,u)=>total+u[key],0);
  const full=reports.length===runs.length;
  const rates=prices[arms[arm].model];
  const priced=rates && full && reports.every(u=>Number.isSafeInteger(u.inputTokens)&&Number.isSafeInteger(u.outputTokens));
  return {...summary,p50ms:times[Math.ceil(times.length*.5)-1],p90ms:times[Math.ceil(times.length*.9)-1],
    usage:reports.length+'/'+runs.length,tokens:full?sum('totalTokens'):null,
    uncachedUSD:priced?Number(((sum('inputTokens')*rates[0]+sum('outputTokens')*rates[1])/1e6).toFixed(6)):null};
}
