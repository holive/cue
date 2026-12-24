import { soloTasks } from '../luna.mjs';

export const variants=['A','B','C','D'];
const baseline=soloTasks.monitor;
const precedence='Use the latest explicit request in fresh speech. A direct question or request to you resumes replies even after a hold. A later request to wait takes precedence. Quoted questions alone do not resume replies.';
const firstLine='Interpret the last freshCount segments in context.';
const splitLine='Interpret newSpeech in context. history contains older speech.';

export function prepare(variant,context){
  if(!variants.includes(variant))throw Error('Unknown variant');
  if(variant==='A')return {task:baseline,input:context};
  const task=structuredClone(baseline);
  if(variant==='B'){
    task.instructions+='\n'+precedence;
    return {task,input:context};
  }
  const {recent,freshCount,...rest}=context;
  const start=recent.length-freshCount;
  const input={...rest,history:recent.slice(0,start),newSpeech:recent.slice(start)};
  if(!task.instructions.includes(firstLine))throw Error('Review split-context prompt after monitor changes');
  task.instructions=task.instructions.replace(firstLine,splitLine);
  if(variant==='D' && context.control.holding){
    const end=task.instructions.indexOf('For replies choose by difficulty');
    if(end<0)throw Error('Review the effort instructions');
    // Preserve the production safety and routing instructions.
    task.instructions=task.instructions.slice(0,task.instructions.indexOf(splitLine))+
      splitLine+' Replies are paused. '+precedence+
      ' Choose respond with an effort when asked to resume or give input. Otherwise choose hold.\n'+
      task.instructions.slice(end);
    const decision=task.schema.properties.decision;
    decision.enum=decision.enum.filter(x=>x==='hold'||x.startsWith('respond_'));
  }
  return {task,input};
}

// Mirror the automatic Solo gate in Session.run. A blocked invite is not a reply.
export function score(expected,held,decision){
  const action=decision.split('_')[0];
  const holding=action==='hold'||(held&&action!=='respond');
  const generated=!holding&&(action==='respond'||action==='invite');
  const outcome=expected==='ask'?(generated?'TP':'FN'):(generated?'FP':'TN');
  const stateError=holding!==(expected==='hold');
  return {holding,generated,outcome,stateError,directMiss:expected==='ask'&&action!=='respond'};
}

export async function measure(client,variant,sample,round,signal){
  const {task,input}=prepare(variant,sample.context);
  const held=!!input.control.holding;
  const start=performance.now();
  let tokens=null;
  const {decision}=await client.infer(task,input,signal,total=>{tokens=total});
  const ms=Math.round(performance.now()-start);
  if(!task.schema.properties.decision.enum.includes(decision))throw Error('Invalid monitor decision');
  const {id,lang,expected}=sample;
  return {variant,round,id,lang,expected,held,decision,...score(expected,held,decision),ms,tokens};
}

export function report(rows){
  const lines=['Variant group   right    FP FN directMiss stateErr  heldAsk  unstable  meanMs p95Ms tokens (reports)'];
  for(const variant of variants){
    const all=rows.filter(r=>r.variant===variant);
    for(const group of ['all','en','pt']){
      const data=all.filter(r=>group==='all'||r.lang===group);
      if(!data.length)continue;
      const timings=data.map(r=>r.ms).sort((a,b)=>a-b);
      const usage=data.filter(r=>r.tokens!=null);
      const count=fn=>data.filter(fn).length;
      const fp=count(r=>r.outcome==='FP'),fn=count(r=>r.outcome==='FN');
      const held=data.filter(r=>r.held&&r.expected==='ask');
      const repeats=new Map();
      for(const r of data){
        const key=r.lang+'/'+r.id;
        if(!repeats.has(key))repeats.set(key,[]);
        repeats.get(key).push(r.generated);
      }
      const repeated=[...repeats.values()].filter(x=>x.length>1);
      const fraction=(n,d)=>d?n+'/'+d:'-';
      const values=[variant,group,fraction(data.length-fp-fn,data.length),fp,fn,count(r=>r.directMiss),
        count(r=>r.stateError),fraction(held.filter(r=>r.generated).length,held.length),
        fraction(repeated.filter(x=>new Set(x).size>1).length,repeated.length),
        Math.round(timings.reduce((a,b)=>a+b,0)/data.length),timings[Math.ceil(.95*timings.length)-1],
        usage.length?usage.reduce((n,r)=>n+r.tokens,0):'-','('+usage.length+'/'+data.length+')'];
      lines.push(values.map((v,i)=>String(v).padEnd([8,8,9,3,3,11,10,9,10,7,6,7,0][i])).join(''));
    }
  }
  lines.push('Exceptions (round, variant, case, expectation, raw decision, gate result)');
  for(const r of rows){
    if(r.outcome==='FP'||r.directMiss||r.stateError)
      lines.push([r.round,r.variant,r.lang+'/'+r.id,r.expected,r.decision,r.outcome,r.stateError?'wrong hold state':''].join(' ').trim());
  }
  return lines.join('\n');
}
