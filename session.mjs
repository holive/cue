import { Anticipation } from './anticipation.mjs';
import { audience, checkout, cutover } from './solo-replay.mjs';
import { setTimeout as sleep } from 'node:timers/promises';
import { monitorModel, monitorEffort, tiers, reviewDrops } from './luna.mjs';
import { folders, select, createRetriever } from './knowledge.mjs';
import { randomUUID } from 'node:crypto';
import { ReplyValidationError, validate, validateDetail } from './advice.mjs';
import { Speech, isSoundOnly, model } from './audio.mjs';
import { isDeepStrictEqual } from 'node:util';
import { existsSync } from 'node:fs';
import { lines, modes } from './public/data.js';

export const script = lines.map(line => line[2].replaceAll('*', ''));
export const correction = ['We need everything Friday.', 'What is due Friday?', 'Only the trial is due Friday.'];
const soloScripts = new Map([['solo-cutover',cutover],['solo-peak',audience],['solo-demo',checkout]]);

// Resolve a quote only against the speech window that supplied it.
// A repeat on both inputs makes the channel ambiguous.
function channelOf(text,recent,channels){
  const matches=new Set(channels.filter((_,i)=>recent[i].includes(text)));
  return matches.size===1?[...matches][0]:'unknown';
}

export class Session {
  constructor(send, services = {}) {
    this.send = send;
    this.services = services;
    this.usageByModel=new Map();
    this.revision = 0;
    // Pausing invalidates in-flight work but does not make settled input new.
    this.settled = false;
    this.source = [];
    this.retrieve=createRetriever(this.source);
    this.memory = {facts:[],open:[],prior:[]};
    this.nextTime = -Infinity;
    this.jobs = new Set();
    this.details=new Map();
    this.expanding=new Set();
    this.recent = [];
    this.control = { direction: '', mode: 'Direct reply' };
    this.visible=false;
  }

  receive(event) {
    if (!event || this.closed) throw Error();
    if (event.type === 'end') return this.end();
    if (!this.input) {
      const programming=soloScripts.get(event.input);
      if (event.type !== 'start' || (!programming && !['live','script','correction'].includes(event.input))
          || typeof event.advice !== 'boolean') throw Error();
      const defaultProfile=programming || event.input==='live' ? 'solo' : 'conversation';
      const profile=event.profile===undefined?defaultProfile:event.profile;
      if(!['solo','conversation'].includes(profile))throw Error();
      if(programming && (profile!=='solo' || !['auto','pt','en'].includes(event.language??'auto')))throw Error();
      this.control.profile=profile;
      if(profile==='conversation' && ['solMedium','astraMedium'].includes(this.services.anticipate))
        this.anticipation=new Anticipation(this.services.anticipate);
      this.segments=this.checked=0;
      this.input = event.input;
      this.replay = programming ? programming[event.language==='pt'?'pt':'en'] : {script,correction}[this.input];
      this.index = 0;
      this.send({type:'started', input:this.input,profile,...(this.anticipation?{anticipate:true}:{}),total:this.replay?.length,folders:folders()});
      this.startServices(event);
      this.touch(true);
      return;
    }
    if(event.type==='detail'){
      if(typeof event.detailId!=='string' || event.detailId.length!==36)throw Error();
      this.touch(true);
      return this.expand(event.detailId);
    }
    if(Number.isSafeInteger(event.version)) this.version=event.version;
    if(['steer','source','keep','reply'].includes(event.type))this.touch(true);
    switch (event.type) {
      case 'tab':
        if(!this.channels || typeof event.active!=='boolean')throw Error();
        if(!this.paused)this.audio.setTab(event.active);
        return;
      case 'visibility':
        if(typeof event.visible!=='boolean')throw Error();
        this.visible=event.visible;
        if(!this.visible)this.confirmed=Date.now();
        this.armClock();
        return;
      case 'keep':return;
      case 'reply':
        if(!this.engine || this.paused || !this.recent.length || this.jobs.size || this.requested)return;
        this.setHolding(false);
        this.settled=false;
        this.anticipation?.cancel();
        this.requested=true;
        this.nextTime=-Infinity;
        this.schedule();
        return;
      case 'pause':
      case 'resume':
        this.paused = event.type === 'pause';
        clearTimeout(this.retire);
        if(this.paused){
          this.stopClock();
          clearTimeout(this.reconnect);
          this.connectionId=(this.connectionId||0)+1;
          this.connected=false;
          this.retire=setTimeout(()=>this.fail('Session ended after 15 minutes paused.'),this.services.retire ?? 900000).unref();
        }else{
          this.touch(true);
          if(this.engine)this.connect();
        }
        this.invalidate();
        this.audio?.reset();
        this.send({type:event.type});
        if (!this.paused) this.queue();
        break;
      case 'next':
        if (this.paused || this.input === 'live') return;
        if (this.index < this.replay.length) {
          const text = this.replay[this.index++];
          this.send({type:'partial', text});
          this.final(text);
          if (this.index === this.replay.length) this.send({type:'complete'});
        }
        break;
      case 'steer':
        if (!['Direct reply',...modes].includes(event.mode) || typeof event.direction !== 'string' || event.direction.length > 180) throw Error();
        if(event.mode===this.control.mode && event.direction===this.control.direction)return;
        this.control = {...this.control,mode:event.mode, direction:event.direction};
        this.changed();
        break;
      case 'source':
        return this.select(event);
      default: throw Error();
    }
  }

  stopClock(){
    clearTimeout(this.warning);
    clearTimeout(this.expiry);
  }

  touch(explicit=false){
    if(this.closed || this.paused)return;
    this.activity=Date.now();
    if(explicit)this.confirmed=this.activity;
    this.armClock();
  }

  armClock(){
    if(this.closed || this.paused)return;
    const now=Date.now();
    const idleAt=this.activity+(this.services.idle ?? 300000);
    const backgroundAt=this.visible?Infinity:this.confirmed+(this.services.limit ?? 3600000);
    const remaining=Math.min(idleAt,backgroundAt)-now;
    const lead=this.services.lead ?? 30000;
    if(this.warned && remaining<=lead)return;
    this.stopClock();
    if(this.warned)this.send({type:'active'});
    this.warned=false;
    this.warning=setTimeout(()=>{
      this.warned=true;
      this.send({type:'warning',seconds:Math.ceil(Math.min(remaining,lead)/1000)});
    },Math.max(0,remaining-lead)).unref();
    this.expiry=setTimeout(()=>{
      this.receive({type:'pause'});
      this.send({type:'inactive'});
    },remaining).unref();
  }

  samples(frame) {
    if (!this.audio || this.closed) throw Error();
    if(this.paused)return;
    if(frame.length===3201 && frame[0]===1)return this.audio.push(frame.subarray(1),true);
    this.audio.push(frame);
  }

  fail(text) {
    this.send({type:'error',text});
    this.end();
  }

  startServices(event) {
    if (this.input === 'live') {
      if (!['auto','en','pt'].includes(event.language)) throw Error();
      if (!this.services.recognize && !existsSync(model)) return this.fail(process.env.CUE_MODEL
        ? 'Whisper model missing. Check CUE_MODEL and restart Cue.'
        : 'Run sh scripts/install-model.sh in the Cue folder, then start Live again.');
      if(this.control.profile==='conversation')this.channels=[];
      this.audio = new Speech(event.language,(text,channel)=>this.final(text,channel),text=>this.fail(text),this.services.recognize,
        (text,gap,echo)=>this.send({type:echo?'echo':gap?'gap':'audio',text}));
    }
    if (event.advice && this.services.engine) {
      this.engine=this.services.engine;
      this.connect();
    } else if(event.advice) this.send({type:'status',failed:true,text:'Codex unavailable'});
    else this.send({type:'status',text:'Advice off'});
  }

  async connect(){
    const id=this.connectionId=(this.connectionId||0)+1;
    try {
      const model=await this.engine.ready();
      if(this.closed || id!==this.connectionId)return;
      this.connected=true;
      if(this.queueStart!=null)this.readyWait=performance.now()-this.queueStart;
      this.send({type:'status',text:model,model,monitor:monitorModel,monitorEffort});
      this.schedule();
    } catch(error) {
      if(this.closed || id!==this.connectionId)return;
      if(error.transient && !this.reconnected && !this.paused){
        this.reconnected=true;
        this.send({type:'retry',text:'Codex connection lost. Reconnecting…'});
        this.reconnect=setTimeout(()=>this.connect(),this.services.backoff ?? 3000);
      } else this.offline(error);
    }
  }

  offline(error) {
    this.anticipation?.cancel();
    const reason=error?.message;
    const fix=reason==='Unsupported protocol'?'Unsupported Codex version. Use CLI 0.180.0 or 0.179.0.'
      :reason==='ChatGPT login required'?'Run codex login and choose ChatGPT.'
      :reason?.startsWith('High effort unavailable for ')?'High effort unavailable. Check Astra access.'
      :reason==='Monitor unavailable'?'Monitor unavailable. Check GPT-6.2 Sol low effort access.'
      :error?.transient?'Codex lost connection. Start a new session.'
      :'Codex request failed. Start a new session.';
    clearTimeout(this.timer);
    for(const job of this.jobs)job.abort();
    this.cancelDetails(true);
    this.engine=null;
    if(!this.closed) this.send({type:'status',failed:true,text:fix+' Transcript still active.'});
  }

  select(event) {
    // Re-read folders even on reselection. The files may have changed.
    const source=select(event);
    if(this.folder===event.folder && isDeepStrictEqual(this.source,source))return;
    this.problem=this.objective=undefined;
    if(this.tracking){
      this.tracking=undefined;
      this.send({type:'memory',reset:true});
    }
    this.cancelDetails(true);
    this.folder=event.folder;
    this.source=source;
    this.retrieve=createRetriever(source);
    this.memory={facts:[],open:[],prior:[]};
    this.changed();
  }

  setHolding(holding){
    if(this.control.profile!=='solo' || !!this.control.holding===holding)return;
    this.control={...this.control,holding};
    this.send({type:'holding',holding});
  }

  queue() {
    if(this.settled || this.paused || !this.recent.length) return;
    // Count time spent connecting or finishing the previous turn toward this burst.
    this.queuedAt ??= this.activity;
    if(this.queueStart==null){
      this.queueStart=performance.now();
      this.readyWait=0;
    }
    this.lastInput=this.activity;
    this.schedule();
  }

  schedule() {
    if(this.settled || !this.connected || !this.engine || this.closed || this.paused || !this.recent.length) return;
    if(!this.requested && this.queuedAt==null)return;
    // Allow a fresh check beside a draft or review. Count even canceled
    // calls until they return. Give a replaced monitor one full attempt.
    const [active]=this.jobs;
    if(this.jobs.size>=2 || (active && (!active.automatic || active.signal.aborted ||
        (active.stage==='monitor' && active.replacement))))return;
    clearTimeout(this.timer);
    const now=Date.now();
    // A zero-delay replay can skip the idle wait, but do not interrupt
    // work for each individual fragment inside the same burst.
    const delay=active?1800:(this.services.delay ?? 1800);
    const debounce=this.requested?0:Math.min(this.lastInput+delay,this.queuedAt+6000)-now;
    const wait=Math.max(debounce,this.nextTime-now,0);
    if(soloScripts.has(this.input))this.gate={plannedMs:wait,
      gate:wait===0?'none':wait>debounce?'cooldown':'debounce'};
    this.send({type:'queued',wait});
    this.timer=setTimeout(()=>this.run(),wait);
  }

  snapshot() {
    const recent=this.recent.slice(-12);
    const excerpts=this.retrieve([...recent.slice(-3),this.control.direction]);
    const context={recent,control:{...this.control,requested:!!this.requested},memory:this.memory,excerpts:excerpts.map(e=>e.text)};
    if(this.channels){
      context.channels=this.channels.slice(-12);
      if(this.problem)context.problemChannel=this.tracking.problem.channel;
      if(this.objective)context.objectiveChannel=this.tracking.objective.channel;
    }
    if(this.problem)context.problem=this.problem;
    if(this.objective)context.objective=this.objective;
    return {context,recent,excerpts,profile:this.control.profile,revision:this.revision,segment:this.segments};
  }

  // A monitor can keep listening without ever generating a reply. Only
  // accept words from that check, never from notes, drafts or later speech.
  updateMemory(result,recent,freshCount,channels){
    if(!freshCount)return;
    const fresh=recent.slice(-freshCount);
    const tracking=this.tracking??={};
    for(const field of ['problem','objective']){
      const stats=tracking[field]??={segment:null,kept:0,replaced:0,cleared:0,ignored:0};
      const value=result[field];
      if(value==null || value===this[field]){
        if(this[field])stats.kept++;
      }else if(value===''){
        if(this[field])stats.cleared++;
        this[field]=undefined;
        stats.segment=null;
        delete stats.channel;
      }else{
        const index=typeof value==='string' && value.trim() && value.length<=160
          ? fresh.findLastIndex(line=>line.includes(value)) : -1;
        if(index<0){stats.ignored++;continue}
        if(this[field])stats.replaced++;
        this[field]=value;
        // Anchor to the monitor snapshot even if more speech has arrived.
        stats.segment=this.checked-freshCount+index+1;
        if(channels)stats.channel=channelOf(value,fresh,channels.slice(-freshCount));
      }
    }
    this.send({type:'memory',problem:{...tracking.problem},objective:{...tracking.objective}});
  }

  usage(stage,route){
    return (tokens,details)=>{
      if(this.closed)return;
      const counts=this.usageByModel.get(route.model)??{reports:0,complete:0};
      counts.reports++;
      const fields=['inputTokens','cachedInputTokens','outputTokens','reasoningOutputTokens'];
      // Use matching reports for the numerator and denominator.
      if(fields.every(k=>Number.isSafeInteger(details?.[k]) && details[k]>=0)
          && details.cachedInputTokens<=details.inputTokens){
        counts.complete++;
        for(const k of fields)counts[k]=(counts[k]??0)+details[k];
      }
      this.usageByModel.set(route.model,counts);
      this.send({type:'usage',stage,tokens,model:route.model,counts:{...counts,share:counts.inputTokens?counts.cachedInputTokens/counts.inputTokens:null}});
    };
  }

  // A card can outlive the transcript window. Retain only the original
  // speech and the cited note text, never retrieve again from a new source.
  rememberDetail(card,recent,tier,channels){
    if(this.details.size>=32)this.expireDetail(this.details.keys().next().value);
    const detailId=randomUUID();
    const insight={...card,note:card.note?.text};
    const context={recent,insight,...(channels?{channels}:{})};
    if(this.control.profile==='solo')context.control={profile:'solo'};
    this.details.set(detailId,{tier,context});
    return detailId;
  }

  expireDetail(detailId){
    const entry=this.details.get(detailId);
    entry?.job?.abort();
    this.details.delete(detailId);
    if(!this.closed && !entry?.detail)this.send({type:'detail',detailId,status:'expired'});
  }

  cancelDetails(expire=false){
    for(const [detailId,entry] of this.details){
      if(expire)this.expireDetail(detailId);
      else if(entry.job){
        entry.job.abort();
        entry.job=null;
        this.send({type:'detail',detailId,status:'canceled'});
      }
    }
  }

  // Never queue behind, cancel or retry an answer to expand a dialog.
  async expand(detailId){
    const entry=this.details.get(detailId);
    const send=(status,detail)=>this.send({type:'detail',detailId,status,detail});
    if(!entry)return send('expired');
    if(entry.detail)return send('ready',entry.detail);
    if(entry.job)return;
    if(this.paused || !this.connected || !this.engine)return send('canceled');
    if(this.expanding.size>=2)return send('busy');
    const job=entry.job=new AbortController();
    this.expanding.add(job);
    const start=performance.now();
    const {context}=entry;
    // A resumed connection may have to fall back to a supported higher tier.
    const tier=this.engine.routes?.[entry.tier]??entry.tier;
    send('loading');
    try{
      const result=await this.engine.detail(context,job.signal,this.usage('detail',tiers[tier]),tier);
      job.signal.throwIfAborted();
      const solo=context.control?.profile==='solo';
      entry.detail=validateDetail(result,solo);
      entry.context=null;
      // Enrich follow-ups only for the current Solo reply. Titles can repeat,
      // and the speaker may have dismissed this answer while details loaded.
      if(solo && this.lastDetailId===detailId && this.memory.lastReply)
        this.memory={...this.memory,lastReply:{...this.memory.lastReply,...entry.detail}};
      send('ready',entry.detail);
    }catch{
      if(!job.signal.aborted)send('failed');
    }finally{
      this.expanding.delete(job);
      if(entry.job===job)entry.job=null;
      if(!this.closed)this.send({type:'timing',stage:'detail',ms:performance.now()-start});
    }
  }

  // Each job owns its decision → reply → relevance sequence and retry budget.
  // Retrying a late review call must never launch another reply turn.
  async stage(job,stage,context,tier){
    job.stage=stage;
    const {signal}=job;
    const route=tier?tiers[tier]:{model:monitorModel,effort:monitorEffort};
    const usage=this.usage(stage,route);
    for(;;){
      signal.throwIfAborted();
      this.send({type:'thinking',stage,tier,...route,...(tier && job.selected?{selected:job.selected}:{})});
      const attempt=job.trace && {stage,...route};
      if(attempt)job.trace.calls.push(attempt);
      const report=attempt?(tokens,details)=>{
        // Never include text, raw protocol events, or IDs in the trace.
        for(const key of ['inputTokens','cachedInputTokens','outputTokens','reasoningOutputTokens']){
          if(Number.isSafeInteger(details?.[key]))attempt[key]=details[key];
        }
        usage(tokens,details);
      }:usage;
      const start=performance.now();
      try {
        const result=stage==='answer'
          ? await this.engine.ask(context,signal,report,tier,job.primary,attempt)
          : await this.engine.decide(stage,context,signal,report,attempt);
        signal.throwIfAborted();
        return result;
      } catch(error){
        if(signal.aborted || !error.transient || job.retried)throw error;
        job.retried=true;
      } finally {
        const ms=performance.now()-start;
        if(attempt)attempt.ms=ms;
        if(!this.closed)this.send({type:'timing',stage,ms});
      }
      this.send({type:'retry',text:'Temporary failure. Retrying once…'});
      const retry=performance.now();
      await sleep(this.services.backoff ?? 3000,undefined,{signal});
      if(attempt)attempt.retryWaitMs=performance.now()-retry;
    }
  }

  async discardReason(job,snapshot,card){
    // New words alone cannot invalidate an answer. Bound review work if
    // more audio arrives while the monitor is checking the candidate.
    for(let i=0;i<2;i++){
      const revision=this.revision;
      const count=revision-snapshot.revision;
      if(count>this.recent.length)return 'overflow';
      const verdict=await this.stage(job,'review',{
        control:this.control,
        earlier:snapshot.recent.slice(-2),
        ...(this.channels?{earlierChannels:snapshot.context.channels.slice(-2),newerChannels:this.channels.slice(-count)}:{}),
        candidate:{title:card.title,body:card.body,say:card.say,evidence:card.evidence},
        newer:this.recent.slice(-count)
      });
      job.signal.throwIfAborted();
      if(verdict==='hold')this.setHolding(true);
      if(reviewDrops.includes(verdict))return verdict.slice(5);
      if(verdict!=='show')return verdict==='hold'?'hold':'drop';
      if(this.revision===revision)return null;
    }
    return 'review_limit';
  }

  async run() {
    const queueMs=this.queueStart==null?null:performance.now()-this.queueStart;
    if(queueMs!=null)this.send({type:'timing',stage:'queue',ms:queueMs});
    this.queuedAt=this.queueStart=null;
    const [previous]=this.jobs;
    const job=new AbortController();
    const solo=this.control.profile==='solo';
    job.automatic=!solo && !this.requested;
    // Solo uses the serial scheduler even for spoken requests. Only the
    // Reply now button and engines without details need a full card upfront.
    job.primary=!this.requested && typeof this.engine.detail==='function';
    job.start=performance.now();
    if(soloScripts.has(this.input) && queueMs!=null && !this.requested)
      job.trace={line:this.segments,queueMs,readyWaitMs:this.readyWait,...this.gate,calls:[]};
    job.done=new Promise(resolve=>{job.finish=resolve});
    this.jobs.add(job);
    if(previous?.stage==='monitor'){
      previous.abort();
      job.replacement=true;
    }
    const started=Date.now();
    job.before=this.checked;
    let covered=this.revision;
    // Two starts can be close together. Under sustained speech replenish
    // one start every six seconds. Writing and display never spend a start.
    this.nextTime=job.automatic && this.services.interval==null
      ? Math.max(started,this.nextTime+6000)
      : started+(this.services.interval ?? 12000);
    try {
      if(job.automatic && this.services.combined)
        return await this.services.combined(this,job,previous);
      let directed=false;
      let tier='astraHigh'; // Manual replies bypass the monitor.
      if(!this.requested){
        const {context,segment}=this.snapshot();
        const freshCount=Math.min(5,this.segments-this.checked);
        const recent=context.recent.slice(-5);
        const channels=context.channels?.slice(-5);
        const result=await this.stage(job,'monitor',{
          freshCount,lastReply:context.memory.lastReply,
          ...(solo?{dismissed:context.memory.dismissed}
            :{facts:context.memory.facts.slice(0,2),problem:this.problem,objective:this.objective}),
          control:context.control,recent,
          ...(channels?{channels,problemChannel:context.problemChannel,objectiveChannel:context.objectiveChannel}:{}),
          prior:context.memory.prior,open:context.memory.open,
          excerpts:context.excerpts.slice(0,2)
        });
        job.signal.throwIfAborted();
        this.checked=segment;
        if(!solo)this.updateMemory(result,recent,freshCount,channels);
        const route=typeof result==='string'?result:result.decision;
        const [decision,requestedTier]=route.split('_');
        if(Object.hasOwn(tiers,requestedTier)){
          job.selected=requestedTier;
          tier=this.engine.routes?.[requestedTier]??'astraHigh';
        }
        if(solo){
          if(decision==='hold')this.setHolding(true);
          if(decision==='dismiss'){
            // Keep useful facts and a reminder of what the user ruled out.
            this.memory.dismissed={reply:this.memory.lastReply?.title,correction:context.recent.at(-1)};
            delete this.memory.lastReply;
          }
          directed=decision==='respond';
          if(directed)this.setHolding(false);
          // A newer segment can contain "wait" or a changed instruction.
          if(covered!==this.revision)return;
        }
        if(this.control.holding || (!directed && decision!=='invite')){
          if(this.anticipation?.item && covered>this.anticipation.item.revision)this.anticipation.cancel();
          this.settled=covered===this.revision;
          this.decision(job,{type:'wait'});
          return;
        }
      }
      // Filler leaves useful work alone. An invitation can preempt a slow
      // draft once. If invited again, let the replacement finish instead
      // of repeatedly restarting it. Refresh transcript and history below.
      if(previous && this.jobs.has(previous) && !previous.signal.aborted){
        if(previous.replacedDraft)await previous.done;
        else {
          previous.abort();
          job.replacedDraft=true;
          this.send({type:'superseded',reason:'replaced'});
        }
      }
      job.signal.throwIfAborted();
      clearTimeout(this.timer);
      const snapshot=this.snapshot();
      const early=job.primary && this.anticipation?.take(snapshot,covered,tier);
      covered=snapshot.revision;
      this.queuedAt=this.queueStart=null; // The answer includes any speech that arrived during monitoring.
      const requested=this.requested||directed;
      snapshot.context.control.requested=requested;
      // Include any answer the speakers supplied while the monitor was deciding.
      if(!solo && !requested)
        snapshot.context.freshCount=Math.min(snapshot.recent.length,this.segments-job.before);
      // Only the monitor can capture the problem and objective. Leave speech that arrived
      // mid-check or before Reply now fresh for the next ordinary monitor.
      if(solo)this.checked=this.segments;
      this.requested=false;
      if(!job.automatic)this.nextTime=Date.now()+(this.services.interval ?? (solo?12000:24000));
      if(early){
        job.early=true;
        const {facts,open}=this.memory;
        return await this.publish(job,snapshot,early.tier,false,null,{facts,open,card:early.card});
      }
      const result=await this.stage(job,'answer',snapshot.context,tier);
      job.signal.throwIfAborted();
      await this.publish(job,snapshot,tier,requested,result);
    } catch(error) {
      if(!job.signal.aborted)this.offline(error);
    } finally {
      this.jobs.delete(job);
      job.finish();
      if(!this.closed && !this.jobs.size)this.send({type:'idle'});
      if(covered!==this.revision && !this.closed && (!job.automatic || this.services.catchUp!=null))
        this.nextTime=Math.min(this.nextTime,started+(this.services.catchUp ?? (solo?6000:12000)));
      this.schedule();
    }
  }

  decision(job,event){
    if(job.trace)event.trace={...job.trace,workMs:performance.now()-job.start};
    this.send(event);
  }

  // Share the evidence, freshness and history gates with replay experiments.
  async publish(job,snapshot,tier,requested,result,validated) {
    const {revision:covered,profile}=snapshot;
    const solo=profile==='solo';
    const start=job.trace && performance.now();
    try {
      validated??=(this.services.validate??validate)(result,snapshot,{primary:job.primary});
    } catch(error) {
      // Later speech can arrive while the writer is working. Attribute a
      // failure to the last segment it received and never forward raw errors.
      const reason=error instanceof ReplyValidationError?error.message:'Unexpected validation error';
      if(job.trace)job.trace.validationMs=performance.now()-start;
      this.decision(job,{type:'rejected',segment:snapshot.segment,reason});
      return;
    }
    if(job.trace)job.trace.validationMs=performance.now()-start;
    const {facts,open,card}=validated;
    const {prior}=this.memory;
    if(card && (requested || !prior.includes(card.title))) {
      const reason=covered!==this.revision && await this.discardReason(job,snapshot,card);
      if(reason){
        if(!job.signal.aborted)this.send({type:'superseded',reason});
        return;
      }
      job.signal.throwIfAborted();
      const {channels}=snapshot.context;
      if(channels)card.channel=channelOf(card.evidence,snapshot.recent,channels);
      const detailId=job.primary?this.rememberDetail(card,snapshot.recent,tier,channels):undefined;
      this.decision(job,{type:'advice',card,detailId,...(job.early?{early:true}:{}),...tiers[tier],version:this.version??0,elapsed:performance.now()-job.start});
      // A review approves the card for display. Its older snapshot can
      // miss a correction, so only refresh Conversation facts when current.
      const {title,body,alternatives,why}=card;
      const lastReply=solo&&!job.primary?{title,body,alternatives,why}:{title,body};
      this.lastDetailId=detailId;
      this.memory={...this.memory,...(solo||covered===this.revision?{facts,open}:{}),
        prior:[...prior,title].slice(-8),lastReply};
    } else {
      this.decision(job,{type:'quiet',duplicate:!!card});
      if(covered===this.revision)this.memory={...this.memory,facts,open,prior};
    }
    if(covered===this.revision)this.settled=true;
  }

  final(text,channel='unknown') {
    if (this.closed || this.paused || !text) return;
    if(this.input==='live' && isSoundOnly(text))return this.send({type:'filtered'});
    this.touch();
    this.settled=false;
    this.segments++;
    this.recent.push(text.slice(-1500));
    this.recent = this.recent.slice(-24);
    if(this.channels){
      this.channels.push(channel);
      this.channels=this.channels.slice(-24);
    }
    this.send({type:'final',text:this.recent.at(-1),...(this.channels?{channel}:{})});
    this.revision++;
    this.queue();
    this.anticipation?.final(this);
  }

  invalidate() {
    this.anticipation?.cancel();
    this.cancelDetails(this.closed);
    this.revision++;
    this.queuedAt=this.queueStart=null;
    this.requested=false;
    for(const job of this.jobs){
      if(!job.signal.aborted){
        this.checked=Math.min(this.checked,job.before);
        this.settled=false;
        job.abort();
      }
    }
    clearTimeout(this.timer);
    this.send({type:'clear'});
  }

  changed() {
    this.settled=false;
    this.invalidate();
    this.queue();
  }

  end() {
    if (this.closed) return;
    this.closed = true;
    this.usageByModel.clear();
    this.stopClock();
    clearTimeout(this.reconnect);
    clearTimeout(this.retire);
    this.invalidate();
    this.audio?.reset();
    this.recent = [];
    this.channels=this.tracking=this.problem=this.objective=undefined;
    this.control = this.source = this.retrieve = this.memory = null;
    this.send({type:'ended'});
  }
}
