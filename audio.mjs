import { owned } from './owned.mjs';
import { existsSync } from 'node:fs';

export const model = process.env.CUE_MODEL || 'models/ggml-medium-q5_0.bin';

const workerError='Whisper stopped. Rebuild with sh scripts/build-whisper.sh and restart Live.';

function wav(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF');
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ',8);
  h.writeUInt32LE(16,16);
  h.writeUInt16LE(1,20);
  h.writeUInt16LE(1,22);
  h.writeUInt32LE(16000,24);
  h.writeUInt32LE(32000,28);
  h.writeUInt16LE(2,32);
  h.writeUInt16LE(16,34);
  h.write('data',36);
  h.writeUInt32LE(pcm.length,40);
  return Buffer.concat([h,pcm]);
}

export function transcribe(pcm, language, signal) {
  return new Promise((resolve,reject)=>{
    if (!existsSync(model)) return reject(Error('Missing model'));
    const child = owned('whisper-cli',['-m',model,'-l',language,
      ...(process.env.CUE_CPU==='1'?['-ng']:[]),'-bs','1','-bo','1','-nt','-np','-otxt','-of','-','-f','-'],
      {signal,timeout:60000,stdio:['pipe','pipe','ignore']});
    let text='';
    child.on('error',reject);
    child.stdin.on('error',reject);
    child.stdout.setEncoding('utf8').on('data',chunk=>text+=chunk);
    child.on('close',code=>code !== 0 ? reject(Error('Whisper failed')) : resolve(text.trim().replace(/\s+/g,' ')));
    child.stdin.end(wav(pcm));
  });
}

export function dedup(previous, text) {
  const words = text.split(/\s+/);
  const norm = s=>s.toLowerCase().replace(/\p{P}/gu,'');
  const before = ' '+norm(previous);
  for(let n=Math.min(14,words.length); n>0; n--)
    if(before.endsWith(' '+norm(words.slice(0,n).join(' ')))) return words.slice(n).join(' ');
  return text;
}

// Whisper can return sound captions as ordinary text. Only ignore known,
// delimited captions when nothing spoken remains. Preserve mixed clips verbatim.
const sounds=new Set([
  'blank audio','silence','silêncio','inaudible','inaudível','background noise','ruído de fundo',
  'typing','keyboard typing','typing on keyboard','keyboard clicking','keyboard clacking',
  'keyboard tapping','typing sounds','sound of typing','keys clacking','keyboard clicks',
  'keyboard sounds','click','clicking','mouse clicking','bell dings','beeping',
  'digitação','digitando','teclando','som de digitação','som de teclado','cliques','digitando no teclado',
  'music','music playing','background music','background music playing','instrumental music','upbeat music',
  'música','música tocando','música de fundo','música ao fundo','música instrumental'
]);

export function isSoundOnly(text){
  const remaining=text.replace(/\[[^\]\n]{1,64}\]|\([^()\n]{1,64}\)/gu,caption=>{
    const name=caption.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    return sounds.has(name)?'':caption;
  });
  return !/[\p{L}\p{N}]/u.test(remaining);
}

// A microphone can pick up the tab through speakers. Compare waveforms,
// never words: two people can independently say the same thing. Search
// short windows because independent capture clocks can skip a few samples.
function isEcho(pcm,history){
  const mic=new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2);
  const buffer=Buffer.concat(history);
  const tab=new Int16Array(buffer.buffer,buffer.byteOffset,buffer.length/2);
  const end=tab.length-mic.length;
  let good=0,misses=0,streak=0,lag;
  for(let i=0;i<mic.length;i+=320){
    let energy=0;
    for(let j=i;j<i+320;j++)energy+=mic[j]**2;
    if(energy<320*130**2)continue;
    // Up to 500 ms playback delay plus one frame of scheduling skew.
    // Once aligned, allow 20 ms drift. Require a near copy of the clip.
    const start=lag==null?end-9600:lag-320;
    const stop=lag==null?end+3200:lag+320;
    let best=.96,offset;
    for(let d=start;d<=stop;d++){
      let xx=0,yy=0,xy=0;
      for(let j=i;j<i+320;j+=11){
        const x=mic[j],y=tab[j+d]??0;
        xx+=x*x;
        yy+=y*y;
        xy+=x*y;
      }
      const score=xy/Math.sqrt(xx*yy);
      if(score>best){best=score;offset=d}
    }
    if(offset!=null){
      good++;
      streak=0;
      lag=offset;
    }else if(++misses>6 || ++streak>2)return false;
  }
  return good>=5 && good>=5*misses;
}

function channel(name){
  return {name,noise:.0045,voice:0,quiet:0,frames:[],previous:'',overlap:false};
}

// 100 ms frames of little-endian, mono 16 kHz PCM.
export class Speech {
  constructor(language, final, error, recognize=transcribe, status=()=>{}) {
    Object.assign(this,{language,final,error,recognize,status});
    this.reset();
  }

  reset() {
    this.job?.abort();
    this.worker?.close();
    this.worker=null;
    this.job=null;
    this.queue=[];
    this.mic=channel('mic');
    this.tab=null;
  }

  setTab(active){
    if(active){
      if(!this.tab)this.tab={...channel('tab'),history:[]};
      return;
    }
    if(!this.tab)return;
    const old=this.tab;
    this.tab=null;
    this.queue=this.queue.filter(clip=>clip.input!==old);
    // Release only a decoder currently working on the detached input.
    // Preserve any queued mic clips and ignore a late completion.
    if(this.job?.input===old){
      this.job.abort();
      this.worker?.close();
      this.job=this.worker=null;
      if(this.queue.length)this.drain();
      else this.status('');
    }
  }

  startWorker() {
    return existsSync('.local/cue-whisper') ? resident(this.language) : null;
  }

  get frames(){return this.mic.frames}

  push(frame,remote=false) {
    const input=remote?this.tab:this.mic;
    if(!input)throw Error();
    if(frame.length!==3200) throw Error();
    if(remote){
      input.history.push(frame);
      if(input.history.length>160)input.history.shift();
    }
    let energy=0;
    for(let i=0;i<3200;i+=2) energy+=(frame.readInt16LE(i)/32768)**2;
    input.frames.push(frame);
    const level=Math.sqrt(energy/1600);
    const voiced=level>Math.max(0.004,2*input.noise);
    // Learn only from quiet frames. Freeze the floor during speech.
    if(!voiced && !input.voice)input.noise+=0.12*(Math.min(level,0.012)-input.noise);
    if(voiced) {
      input.voice++;
      if(remote && input.voice===2)input.heard=true;
      if(input.voice===2 && this.recognize===transcribe && !this.worker) {
        try { this.worker=this.startWorker(); }
        catch { return this.error(workerError); }
      }
      input.quiet=0;
    } else if(!input.voice) {
      if(input.frames.length> (input.overlap ? 15 : 3)) input.frames.shift();
      if(input.overlap && ++input.quiet>=10) { input.overlap=false; input.frames=[]; }
      return;
    } else input.quiet++;
    const long=input.frames.length>=150;
    if(!long && input.quiet<10) return;
    if(input.voice>=2 || input.overlap) {
      const pcm=Buffer.concat(input.frames);
      if(!remote && this.tab?.heard && isEcho(pcm,this.tab.history))
        this.status('',false,true);
      else this.enqueue(input,pcm);
    }
    input.frames=long ? input.frames.slice(-15) : [];
    input.overlap=long;
    input.voice=input.quiet=0;
  }

  enqueue(input,pcm){
    // A short utterance costs nearly as much to decode as a long one.
    // Batch only pending, non-overlapping clips within Whisper's context.
    const last=this.queue.at(-1);
    if(last?.input===input && !input.overlap && last.pcm.length+pcm.length<=26*32000) {
      last.pcm=Buffer.concat([last.pcm,pcm]);
    } else {
      this.queue.push({pcm,input,overlap:input.overlap});
    }
    let bytes=this.queue.reduce((sum,clip)=>sum+clip.pcm.length,0);
    if(bytes>120*32000) {
      while(bytes>120*32000) bytes-=this.queue.shift().pcm.length;
      for(const source of [this.mic,this.tab]){
        const first=this.queue.find(clip=>clip.input===source);
        if(first)first.overlap=false;
      }
      this.status('Audio gap — older speech skipped to stay live.',true);
    }
    this.drain();
    if(this.queue.length)this.status("Catching up · "+Math.ceil(bytes/32000)+" s queued");
  }

  async drain() {
    if(this.job) return;
    const job=this.job=new AbortController();
    while(this.queue.length) {
      const {pcm,input,overlap}=this.queue.shift();
      job.input=input;
      this.status(this.queue.length ? "Catching up…" : "Transcribing…");
      try {
        const raw=this.worker ? await this.worker.read(pcm) : await this.recognize(pcm,this.language,job.signal);
        if(job.signal.aborted) return;
        const text=overlap ? dedup(input.previous,raw) : raw;
        input.previous=raw;
        if(text) this.final(text,input.name);
      } catch {
        if(!job.signal.aborted) this.error(this.worker?workerError:'Whisper failed. Check whisper-cli and the multilingual model.');
        return;
      }
    }
    this.job=null;
    this.status('');
  }
}

// Speech.drain serializes requests. Pause and End release the model.
export function resident(language) {
  const child=owned('./.local/cue-whisper',[model,language,process.env.CUE_CPU==='1'?'cpu':'gpu']);
  let pending,closed=false;
  function close(){
    if(closed)return;
    closed=true;
    clearTimeout(pending?.timer);
    pending?.reject(Error('Whisper stopped'));
    pending=null;
    if(child.connected)child.disconnect();
  }
  child.on('error',close).once('close',close);
  child.stdin.on('error',close);
  child.stdout.on('data',chunk=>{
    if(!pending)return close();
    const data=pending.data=Buffer.concat([pending.data,chunk]);
    if(data.length<4)return;
    const size=data.readUInt32LE();
    if(size>65536 || data.length>4+size)return close();
    if(data.length<4+size)return;
    clearTimeout(pending.timer);
    pending.resolve(data.toString('utf8',4).trim().replace(/\s+/g,' '));
    pending=null;
  });
  return {close,read(pcm){
    return new Promise((resolve,reject)=>{
      if(closed||pending)return reject(Error('Whisper unavailable'));
      pending={resolve,reject,data:Buffer.alloc(0),timer:setTimeout(close,60000)};
      const header=Buffer.alloc(4);
      header.writeUInt32LE(pcm.length);
      child.stdin.write(header);
      child.stdin.write(pcm);
    });
  }};
}
