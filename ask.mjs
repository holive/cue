import { AskCodex } from './ask-codex.mjs';
import { pngError } from './ask-png.mjs';

const errors={
  MODE_BUSY:'End Live or the other Ask session first.',
  BUSY:'Wait for the current answer.',
  INVALID_INPUT:'Check your question and attachment.',
  CHATS_FULL:'Delete a chat before sending in another one. You can keep up to 12 chats open.',
  IMAGE_TOO_LARGE:'Try a smaller crop.',
  MODEL_UNAVAILABLE:'Choose an available image model and effort.',
  TURN_FAILED:'Codex could not finish this reply. You can retry in this chat.',
  CODEX_ERROR:'Codex lost the chat. Start a New Chat.'
};
// Only surface known stages and numeric codes. RPC error text may contain inputs.
function failureMessage(error){
  const code=Number.isInteger(error?.rpcCode) ? ' ('+error.rpcCode+')' : '';
  const hint=' Start a New Chat to retry.';
  if(error?.stage==='thread/start')return 'Codex could not start the chat'+code+'.'+hint;
  if(error?.stage==='turn/start')return 'Codex rejected the request'+code+'.'+hint;
  if(error?.message==='Unexpected thread')return 'Codex did not confirm the requested isolated chat.'+hint;
  if(error?.transient)return 'Codex became unavailable.'+hint;
  return errors.CODEX_ERROR;
}

const allowed=new Set(['type','text','id','chat','model','effort','pngBase64','textFile']);
const validId=id=>typeof id==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);

function validTextFile(file){
  if(!file || typeof file!=='object' || Object.keys(file).length!==2)return false;
  const {name,content}=file;
  return typeof name==='string' && name.length<=255 && name.trim() &&
    name!=='.' && name!=='..' && !/[\/\\\x00-\x1f\x7f-\x9f]/.test(name) && name.isWellFormed() &&
    typeof content==='string' && Buffer.byteLength(content)<=256*1024 && content.trim() &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(content) && content.isWellFormed();
}

export class AskSession {
  constructor(send,claim,create=()=>new AskCodex()){
    this.send=send;
    this.claim=claim;
    this.create=create;
    // Each client owns one ephemeral thread. Never evict an older conversation.
    this.clients=new Map();
  }

  error(code,id,message=errors[code]){
    this.send({type:'error',code,id,message});
  }

  async start(){
    if(!this.claim()){
      this.error('MODE_BUSY');
      return this.end(false);
    }
    this.started=true;
    this.send({type:'ready'});
    try {
      const client=this.create();
      this.clients.set('main',client);
      this.choices=await client.ready();
      if(!this.closed)this.send({type:'models',choices:this.choices,project:client.project,scratch:client.scratch,network:client.network});
    } catch {
      if(!this.closed){
        this.clients.get('main')?.close();
        this.clients.delete('main');
        this.error('CODEX_ERROR',undefined,'Check CUE_ASK_PROJECT, Codex and your ChatGPT login, then end and reopen Ask.');
      }
    }
  }

  receive(event){
    if(this.closed)return;
    if(event?.type==='end')return this.end();
    if(!this.started && event?.type==='start')return this.start();
    if(!this.started || !event)return this.error('INVALID_INPUT');
    const {id,chat='main'}=event;
    if(this.suspended){
      if(event.type!=='resume' || !this.claim())return this.error('MODE_BUSY',id);
      this.suspended=false;
      return this.send({type:'resumed'});
    }
    if(event.type==='suspend'){
      if(this.job)return this.error('BUSY');
      this.suspended=true;
      return this.send({type:'suspended'});
    }
    if(event.type==='deleteChat' || event.type==='reset'){
      const reset=event.type==='reset';
      if(!validId(reset?chat:event.chat))return this.error('INVALID_INPUT');
      if(!reset && (this.job?.chat===chat || (chat==='main' && !this.choices)))return this.error('BUSY');
      // Legacy reset may interrupt its own chat but must not erase other threads.
      // Leave the discovery client alone until model selection is available.
      if(this.choices)this.discard(chat);
      if(reset)this.send({type:'resetDone'});
      return;
    }
    if(event.type==='cancel'){
      const job=this.job;
      if(job && job.id===id && !job.signal.aborted){
        job.abort();
        clearTimeout(job.timer);
        job.timer=setTimeout(()=>{
          if(this.job===job)this.send({type:'stopping',id});
        },5000);
      }
      return;
    }
    if(event.type!=='send' || !validId(id))
      return this.error('INVALID_INPUT');
    if(this.job)return this.error('BUSY',id);
    if(!validId(chat) || typeof event.text!=='string' || event.text.length>16000 ||
      (event.textFile!==undefined && (event.pngBase64!==undefined || !validTextFile(event.textFile))) ||
      (!event.text.trim() && event.pngBase64===undefined && event.textFile===undefined) ||
      Object.keys(event).some(key=>!allowed.has(key)))return this.error('INVALID_INPUT',id);
    if(!this.choices?.some(c=>c.model===event.model && c.effort===event.effort))
      return this.error('MODEL_UNAVAILABLE',id);
    if(this.clients.get(chat)===null)return this.error('CODEX_ERROR',id);
    if(!this.clients.has(chat) && this.clients.size>=12)return this.error('CHATS_FULL',id);
    this.run(event);
  }

  async run(event){
    const {id,chat='main'}=event;
    const job=this.job=new AbortController();
    job.id=id;
    job.chat=chat;
    // Closing the client would destroy the ephemeral thread and all its images.
    // Silence is only a UI hint. Only Stop, reset or end may interrupt this turn.
    const waiting=()=>{
      if(this.job===job && !job.signal.aborted)this.send({type:'waiting',id});
    };
    const progress=message=>{
      if(this.job!==job || job.signal.aborted)return;
      clearTimeout(job.timer);
      job.timer=setTimeout(waiting,180000);
      if(message)this.send(message);
    };
    progress();
    let result;
    try {
      const code=event.pngBase64===undefined?null:await pngError(event.pngBase64,job.signal);
      job.signal.throwIfAborted();
      if(code)return this.error(code,id);
      if(!this.clients.has(chat))this.clients.set(chat,this.create());
      const text=await this.clients.get(chat).answer(event,job.signal,text=>{
        progress({type:'delta',id,text});
      },item=>{
        // Keep raw commands, project contents and output out of status events.
        progress({type:'command',id,status:item.status,exitCode:item.exitCode});
      });
      // A successful turn can intentionally end without a final message.
      result={type:'done',id,text:text?.trim()?text:''};
    } catch(error){
      if(this.job!==job)return;
      if(!job.signal.aborted){
        if(error.code==='MODEL_UNAVAILABLE' || error.code==='TURN_FAILED')return this.error(error.code,id);
        return this.lost(job,failureMessage(error));
      }
    } finally {
      clearTimeout(job.timer);
      if(this.job===job){
        this.job=null;
        if(job.signal.aborted)this.send({type:'cancelled',id});
        else if(result)this.send(result);
      }
    }
  }

  lost(job,message){
    if(this.job!==job)return;
    this.job=null;
    clearTimeout(job.timer);
    job.abort();
    this.clients.get(job.chat)?.close();
    // A lost thread must never silently restart without its history.
    this.clients.set(job.chat,null);
    this.error('CODEX_ERROR',job.id,message);
  }

  discard(chat){
    if(this.job && (!chat || this.job.chat===chat)){
      clearTimeout(this.job.timer);
      this.job.abort();
      this.send({type:'cancelled',id:this.job.id});
      this.job=null;
    }
    if(chat){
      this.clients.get(chat)?.close();
      this.clients.delete(chat);
    } else {
      for(const client of this.clients.values())client?.close();
      this.clients.clear();
    }
  }

  end(notify=true){
    if(this.closed)return;
    this.closed=true;
    this.discard();
    if(notify)this.send({type:'ended'});
  }
}
