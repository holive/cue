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
    this.noise=0.0045;
    this.job=null;
    this.frames=[];
    this.queue=[];
    this.voice=this.quiet=0;
    this.previous='';
    this.overlap=false;
  }

  startWorker() {
    return existsSync('.local/cue-whisper') ? resident(this.language) : null;
  }

  push(frame) {
    if(frame.length!==3200) throw Error();
    let energy=0;
    for(let i=0;i<3200;i+=2) energy+=(frame.readInt16LE(i)/32768)**2;
    this.frames.push(frame);
    const level=Math.sqrt(energy/1600);
    const voiced=level>Math.max(0.004,2*this.noise);
    // Learn only from quiet frames. Freeze the floor during speech.
    if(!voiced && !this.voice)this.noise+=0.12*(Math.min(level,0.012)-this.noise);
    if(voiced) {
      this.voice++;
      if(this.voice===2 && this.recognize===transcribe && !this.worker) {
        try { this.worker=this.startWorker(); }
        catch { return this.error(workerError); }
      }
      this.quiet=0;
    } else if(!this.voice) {
      if(this.frames.length> (this.overlap ? 15 : 3)) this.frames.shift();
      if(this.overlap && ++this.quiet>=10) { this.overlap=false; this.frames=[]; }
      return;
    } else this.quiet++;
    const long=this.frames.length>=150;
    if(!long && this.quiet<10) return;
    if(this.voice>=2 || this.overlap) {
      // A short utterance costs nearly as much to decode as a long one.
      // Batch only pending, non-overlapping clips within Whisper's context.
      const pcm=Buffer.concat(this.frames);
      const last=this.queue.at(-1);
      if(last && !this.overlap && last.pcm.length+pcm.length<=26*32000) {
        last.pcm=Buffer.concat([last.pcm,pcm]);
      } else {
        this.queue.push({pcm,overlap:this.overlap});
      }
      let bytes=this.queue.reduce((sum,clip)=>sum+clip.pcm.length,0);
      if(bytes>120*32000) {
        while(bytes>120*32000) bytes-=this.queue.shift().pcm.length;
        this.queue[0].overlap=false;
        this.status('Audio gap — older speech skipped to stay live.',true);
      }
      this.drain();
      if(this.queue.length)this.status("Catching up · "+Math.ceil(bytes/32000)+" s queued");
    }
    this.frames=long ? this.frames.slice(-15) : [];
    this.overlap=long;
    this.voice=this.quiet=0;
  }

  async drain() {
    if(this.job) return;
    const job=this.job=new AbortController();
    while(this.queue.length) {
      const {pcm,overlap}=this.queue.shift();
      this.status(this.queue.length ? "Catching up…" : "Transcribing…");
      try {
        const raw=this.worker ? await this.worker.read(pcm) : await this.recognize(pcm,this.language,job.signal);
        if(job.signal.aborted) return;
        const text=overlap ? dedup(this.previous,raw) : raw;
        this.previous=raw;
        if(text) this.final(text);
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
