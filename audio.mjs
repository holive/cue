import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

export const model = process.env.CUE_MODEL || 'models/ggml-base.bin';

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
    const child = spawn('whisper-cli',['-m',model,'-l',language,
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

// 100 ms frames of little-endian, mono 16 kHz PCM.
export class Speech {
  constructor(language, final, error, recognize=transcribe, status=()=>{}) {
    Object.assign(this,{language,final,error,recognize,status});
    this.reset();
  }

  reset() {
    this.job?.abort();
    this.job=null;
    this.frames=[];
    this.queue=[];
    this.voice=this.quiet=0;
    this.previous='';
    this.overlap=false;
  }

  push(frame) {
    if(frame.length!==3200) throw Error();
    let energy=0;
    for(let i=0;i<3200;i+=2) energy+=(frame.readInt16LE(i)/32768)**2;
    this.frames.push(frame);
    if(energy/1600 > 0.009**2) {
      this.voice++;
      this.quiet=0;
    } else if(!this.voice) {
      if(this.frames.length> (this.overlap ? 15 : 3)) this.frames.shift();
      if(this.overlap && ++this.quiet>=10) { this.overlap=false; this.frames=[]; }
      return;
    } else this.quiet++;
    const long=this.frames.length>=240;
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
        const raw=await this.recognize(pcm,this.language,job.signal);
        if(job.signal.aborted) return;
        const text=overlap ? dedup(this.previous,raw) : raw;
        this.previous=raw;
        if(text) this.final(text);
      } catch {
        if(!job.signal.aborted) this.error('Whisper failed. Check whisper-cli and the multilingual model.');
        return;
      }
    }
    this.job=null;
    this.status('');
  }
}
