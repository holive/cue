import { folders, select, retrieve } from './knowledge.mjs';
import { validate } from './advice.mjs';
import { Speech, model } from './audio.mjs';
import { existsSync } from 'node:fs';
import { lines, modes } from './public/data.js';

export const script = lines.map(line => line[2].replaceAll('*', ''));
export const correction = ['We need everything Friday.', 'What is due Friday?', 'Only the trial is due Friday.'];

export class Session {
  constructor(send, services = {}) {
    this.send = send;
    this.services = services;
    this.revision = 0;
    this.source = [];
    this.memory = {facts:[],open:[],prior:[]};
    this.nextTime = 0;
    this.recent = [];
    this.control = { direction: '', mode: modes[0] };
  }

  receive(event) {
    if (!event || this.closed) throw Error();
    if (event.type === 'end') return this.end();
    if (!this.input) {
      if (event.type !== 'start' || !['live','script','correction'].includes(event.input)
          || typeof event.advice !== 'boolean') throw Error();
      this.input = event.input;
      this.replay = event.input === 'script' ? script : correction;
      this.index = 0;
      this.send({type:'started', input:this.input,folders:folders()});
      this.startServices(event);
      return;
    }
    if(Number.isSafeInteger(event.version)) this.version=event.version;
    switch (event.type) {
      case 'pause':
      case 'resume':
        this.paused = event.type === 'pause';
        this.invalidate();
        this.audio?.reset();
        this.send({type:event.type});
        if (!this.paused) this.schedule();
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
        if (!modes.includes(event.mode) || typeof event.direction !== 'string' || event.direction.length > 180) throw Error();
        this.control = {mode:event.mode, direction:event.direction};
        this.changed();
        break;
      case 'source':
        this.select(event);
        this.changed();
        break;
      default: throw Error();
    }
  }

  samples(frame) {
    if (!this.audio || this.closed) throw Error();
    if (!this.paused) this.audio.push(frame);
  }

  fail(text) {
    this.send({type:'error',text});
    this.end();
  }

  startServices(event) {
    if (this.input === 'live') {
      if (!['auto','en','pt'].includes(event.language)) throw Error();
      if (!this.services.recognize && !existsSync(model)) return this.fail('Install the Whisper model before starting Live.');
      this.audio = new Speech(event.language, text=>this.final(text), text=>this.fail(text), this.services.recognize,
        (text,gap)=>this.send({type:gap?'gap':'audio',text}));
    }
    if (event.advice && this.services.engine) {
      this.engine=this.services.engine;
      this.engine.ready().then(model=>{
        if(!this.closed) this.send({type:'status',text:model});
      }).catch(()=>this.offline());
    } else this.send({type:'status',text:event.advice?'Codex unavailable':'Advice off'});
  }

  offline() {
    this.engine=null;
    if(!this.closed) this.send({type:'status',text:'Advice unavailable. Check Codex ChatGPT login and model access.'});
  }

  select(event) {
    this.source=select(event);
    this.memory={facts:[],open:[],prior:[]};
  }

  schedule() {
    if(!this.engine || this.closed || this.paused || !this.recent.length || this.job) return;
    clearTimeout(this.timer);
    const now=Date.now();
    this.queuedAt ??= now;
    const debounce=Math.min(this.services.delay ?? 4500, this.queuedAt+12000-now);
    const wait=Math.max(debounce,this.nextTime-now,0);
    this.send({type:'queued',wait});
    this.timer=setTimeout(()=>this.run(),wait);
  }

  snapshot() {
    const recent=this.recent.slice(-12);
    const excerpts=retrieve(this.source,[...recent.slice(-3),this.control.direction].join(' '));
    const context={recent,control:this.control,memory:this.memory,excerpts:excerpts.map(e=>e.text)};
    return {context,recent,excerpts,revision:this.revision};
  }

  // Only speech may enter an existing turn. A source or direction change
  // always starts over. Never publish an answer ahead of a steer acknowledgement.
  updateTurn(job) {
    if(!job.steer || job.updating || job.sent || job.signal.aborted ||
       job!==this.job || job.snapshot.revision===this.revision) return;
    job.updating=true;
    job.timer=setTimeout(async()=>{
      if(job!==this.job || job.signal.aborted)return;
      job.sent=true;
      const next=this.snapshot();
      try {
        await job.steer({recent:next.recent,excerpts:next.context.excerpts});
        job.snapshot=next;
      } catch {
        // The turn may have finished before the update reached Codex.
        // Keep the old revision so run() discards it and schedules a fresh check.
      }
    },this.services.delay===0 ? 0 : 600);
  }

  async run() {
    this.queuedAt=null;
    const job=this.job=new AbortController();
    job.snapshot=this.snapshot();
    const started=Date.now();
    this.nextTime=started+(this.services.interval ?? 45000);
    this.send({type:'thinking'});
    try {
      const result=await this.engine.ask(job.snapshot.context,job.signal,tokens=>{
        if(!this.closed) this.send({type:'usage',tokens});
      },steer=>{
        job.steer=steer;
        this.updateTurn(job);
      });
      const {revision,recent,excerpts}=job.snapshot;
      if(revision!==this.revision) return;
      let validated;
      try {
        validated=validate(result,{recent,excerpts});
      } catch {
        this.send({type:'rejected'});
        return;
      }
      const {facts,open,card}=validated;
      const {prior}=this.memory;
      if(card && !prior.includes(card.title)) {
        prior.push(card.title);
        this.send({type:'advice',card,version:this.version??0});
      } else this.send({type:'quiet',duplicate:!!card});
      this.memory={facts,open,prior:prior.slice(-8)};
    } catch {
      if(job.snapshot.revision===this.revision) this.offline();
    } finally {
      clearTimeout(job.timer);
      this.job=null;
      if(!this.closed) this.send({type:'idle'});
      if(job.snapshot.revision!==this.revision && !this.closed) {
        // Allow one earlier catch-up per normal interval, never a retry loop.
        if(started >= (this.retryAfter ?? 0)) {
          this.retryAfter=this.nextTime;
          this.nextTime=Math.min(this.nextTime,started+(this.services.catchUp ?? 12000));
        }
        this.schedule();
      }
    }
  }

  final(text) {
    if (this.closed || this.paused || !text) return;
    this.recent.push(text.slice(-1500));
    this.recent = this.recent.slice(-24);
    this.send({type:'final',text:this.recent.at(-1)});
    this.revision++;
    this.send({type:'clear',speech:true});
    if(this.job)this.updateTurn(this.job);
    else this.schedule();
  }

  invalidate() {
    this.revision++;
    this.queuedAt=null;
    this.job?.abort();
    clearTimeout(this.timer);
    this.send({type:'clear'});
  }

  changed() {
    this.invalidate();
    this.schedule();
  }

  end() {
    if (this.closed) return;
    this.closed = true;
    this.invalidate();
    this.audio?.reset();
    this.recent = [];
    this.control = this.source = this.memory = null;
    this.send({type:'ended'});
  }
}
