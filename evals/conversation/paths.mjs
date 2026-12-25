import {AsyncLocalStorage} from 'node:async_hooks';
import {Codex} from '../../codex.mjs';
import {benchmarkInstructions as instructions,replySchema,validate} from '../../advice.mjs';
import {tasks,tiers,monitorModel,monitorEffort} from '../../luna.mjs';

// Change only requirements specific to the omitted fields. Revisit these edits
// if the production prompt changes instead of silently drifting from A.
export function compactPrompt(context,combined){
  const schema=replySchema(false,context.excerpts);
  const card=schema.properties.card.anyOf[1];
  for(const key of ['say','why','alternatives']){
    delete card.properties[key];
    card.required=card.required.filter(k=>k!==key);
  }
  let prompt=instructions;
  for(const [from,to] of [
    [/Short title\..*\n/,'Short title. Use one natural sentence for body without volunteering the user.\n'],
    [/ Keep explanations in why\./,''],
    [/body 520 .*?\. Give evidence/,'body 240. Give evidence'],
    [/ Give two distinct alternatives .*?\. Use reference/,' Use reference']
  ]){
    if(!from.test(prompt))throw Error('Check compact prompt against advice.mjs');
    prompt=prompt.replace(from,to);
  }
  if(combined){
    for(const key of ['problem','objective']){
      schema.properties[key]=tasks.monitor.schema.properties[key];
      schema.required.push(key);
    }
    prompt+='\nEvaluate relevance and write the reply together. Use card:null for silence. '+
      'Even on silence track problem (underlying difficulty) and objective (desired result) independently. '+
      'Quote each verbatim from one of the last min(5,freshCount) fresh segments (≤160 chars). '+
      'Use null to retain through plans, approvals, blockers, deadlines and metrics. Replace only a corrected '+
      'or redefined field. On abandonment or topic change replace or clear ("") obsolete fields.';
  }
  return {schema,instructions:prompt};
}

// One real monitor slot, one fresh thread. Do not retake the writer snapshot
// or swallow the timer for speech that arrived during the combined request.
async function combined(session,job,previous){
  const snapshot=session.snapshot();
  const {context,recent,segment,revision}=snapshot;
  const tier=session.engine.routes.solMedium;
  context.freshCount=Math.min(recent.length,segment-job.before);
  const result=await session.stage(job,'monitor',context,tier);
  job.signal.throwIfAborted();
  job.stage='answer';
  let validated;
  try{validated=session.services.validate(result,snapshot)}
  catch{ // Let Session emit the usual safe rejection without acting on bad data.
    return session.publish(job,snapshot,tier,false,result);
  }
  if(validated.card && !session.memory.prior.includes(validated.card.title) &&
      previous && session.jobs.has(previous) && !previous.signal.aborted){
    if(previous.replacedDraft)await previous.done;
    else{
      previous.abort();
      job.replacedDraft=true;
      session.send({type:'superseded',reason:'replaced'});
    }
  }
  job.signal.throwIfAborted();
  if(revision===session.revision){
    session.checked=segment;
    session.updateMemory(result,recent,Math.min(5,context.freshCount));
  }
  return session.publish(job,snapshot,tier,false,result,validated);
}

const trace=new AsyncLocalStorage();
const ms=()=>performance.now();

// The app-server multiplexes requests. Use per-call context for outbound RPCs
// and the returned ephemeral thread ID for inbound events. Never log RPC bodies.
export class MeasuredCodex extends Codex {
  // A, F and historical comparisons retain the same full prompt as the pilot.
  ask(context,signal,usage,tier){
    return this.infer(null,context,signal,usage,tier,{instructions,schema:replySchema(false,context.excerpts)});
  }
  observers=new Map();
  startups=[];
  async start(){
    const start=ms();
    try{return await super.start()}
    finally{this.startups.push({readyMs:ms()-start})}
  }
  async call(method,params){
    const row=trace.getStore();
    const field={'account/read':'login','thread/start':'thread','turn/start':'turn'}[method];
    if(!row || !field)return super.call(method,params);
    const start=ms();
    if(field==='turn')row.effort=params.effort;
    try{
      const result=await super.call(method,params);
      if(field==='thread'){
        row.model=result.model;
        this.observers.set(result.thread.id,row);
      }
      return result;
    }finally{row[field+'Ms']=ms()-start}
  }
  message(msg){
    const row=this.observers.get(msg.params?.threadId);
    if(row){
      const {method,params}=msg;
      if(method==='item/agentMessage/delta' && params.delta)row.firstOutputMs??=ms()-row.start;
      if(method==='thread/tokenUsage/updated')row.partialTokens=params.tokenUsage?.total?.totalTokens??null;
      if(method==='turn/completed')row.completionMs=ms()-row.start;
    }
    super.message(msg);
  }
  forget(row){
    for(const [id,other] of this.observers)if(other===row)this.observers.delete(id);
  }
}

export function services(client,variant,run){
  const compact=variant==='B'||variant==='C';
  const unified=variant==='C';
  const fixed=compact||variant==='F';
  const now=()=>ms()-run.origin;
  const engine={
    ready:()=>client.ready(),
    get routes(){
      return fixed?Object.fromEntries(Object.keys(tiers).map(k=>[k,client.routes.solMedium])):client.routes;
    },
    decide(stage,context,signal,usage){
      if(unified && stage==='monitor')return invoke('combined',context,signal,usage,client.routes.solMedium);
      return invoke(stage,context,signal,usage);
    },
    ask:(...args)=>invoke('answer',...args)
  };
  async function invoke(stage,context,signal,usage,tier){
    const route=tier?tiers[tier]:{model:monitorModel,effort:monitorEffort};
    const row={stage,at:now(),start:ms(),segment:run.arrivals.length,tier,route,
      fallback:fixed && !!tier && tier!=='solMedium',model:null,effort:null,loginMs:null,
      threadMs:null,turnMs:null,firstOutputMs:null,completionMs:null,tokens:null,partialTokens:null};
    run.calls.push(row);
    const report=(total,details)=>{row.tokens=total;usage(total,details)};
    try{
      const result=await trace.run(row,()=>{
        if(!tier)return client.decide(stage,context,signal,report);
        if(compact)return client.infer(null,context,signal,report,tier,compactPrompt(context,unified));
        return client.ask(context,signal,report,tier);
      });
      row.outcome=typeof result==='string'?result:result?.decision??(result?.card?'draft':'silent');
      return result;
    }catch(error){
      row.outcome=signal.aborted?'canceled':'failed';
      throw error;
    }finally{
      row.ms=ms()-row.start;
      delete row.start;
      client.forget?.(row);
    }
  }
  return {engine,combined:unified?combined:undefined,validate(result,snapshot){
    const start=ms();
    try{return validate(result,snapshot,{compact})}
    finally{run.validations.push({at:now(),ms:ms()-start,segment:snapshot.segment})}
  }};
}
