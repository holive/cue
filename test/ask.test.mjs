import test from 'node:test';
import assert from 'node:assert/strict';
import { once, on } from 'node:events';
import WebSocket from 'ws';
import { createDemoServer } from '../server.mjs';
import { Codex } from '../codex.mjs';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { AskCodex } from '../ask-codex.mjs';
import { pngError } from '../ask-png.mjs';

const pngBase64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const sol={model:'gpt-6.2-sol',effort:'high'};
const send={type:'send',id:'t1',text:'Read it',...sol};
const start={type:'start'},live={...start,input:'script',advice:false};

class Fake extends AskCodex {
  calls=[];
  child={};
  ready(){
    return this.selectModel(['other',sol.model,'hidden','text'].map(model=>({
      model,hidden:model==='hidden',inputModalities:model==='text'?['text']:['text','image'],
      supportedReasoningEfforts:[{reasoningEffort:'high'}]
    })));
  }
  notify(method,params){
    this.message({method,params:{threadId:'chat',...params}});
  }
  write({id:turnId,result}){
    this.toolResult=result;
    this.notify('item/agentMessage/delta',{turnId,delta:'part'});
    this.notify('item/completed',{turnId,item:{type:'agentMessage',text:'answer'}});
    this.notify('turn/completed',{turn:{id:turnId,status:'completed'}});
  }
  async call(method,params){
    this.calls.push({method,params});
    if(method==='account/read')return {account:{type:'chatgpt'}};
    if(method==='thread/start')return {isolatedDynamicTools:true,thread:{id:'chat',ephemeral:true},model:params.model,modelProvider:'openai'};
    if(method==='turn/interrupt'){
      this.notify('turn/completed',{turn:{id:params.turnId,status:'interrupted'}});
      return {};
    }
    if(method==='command/exec')return {exitCode:1,stdout:'private',stderr:'error'};
    assert.equal(method,'turn/start');
    const turnId=String(this.calls.length);
    this.notify('item/agentMessage/delta',{turnId:'stale',delta:'bad'});
    this.notify('turn/completed',{turn:{id:'stale',status:'failed'}});
    if(params.input[0].text==='wait'){
      this.notify('turn/completed',{turn:{id:turnId,status:'completed'}});
      return {turn:{id:turnId}};
    }
    if(params.input[0].text==='run tests'){
      this.message({method:'item/tool/call',id:turnId,params:{threadId:'chat',turnId,
        tool:'run_local',arguments:{command:'node --test'},callId:'a'}});
      return {turn:{id:turnId}};
    }
    this.notify('item/agentMessage/delta',{turnId,delta:'part'});
    if(params.input[0].text!=='hold'){
      this.notify('item/completed',{turnId,item:{type:'agentMessage',text:'answer'}});
      this.notify('turn/completed',{turn:{id:turnId,status:'completed'}});
    }
    return {turn:{id:turnId}};
  }
}

async function fixture(t,services={}){
  const clients=[];
  const server=createDemoServer({desktop:true,createAsk:()=>{
    const client=new Fake();
    clients.push(client);
    return client;
  },...services}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.shutdown());
  const host='127.0.0.1:'+server.address().port;
  const origin='http://'+host;
  async function connect(path='/ask',options={}){
    const ws=new WebSocket('ws://'+host+path,{origin,...options});
    await once(ws,'open');
    const events=on(ws,'message',{signal:AbortSignal.timeout(5000)});
    return {ws,send:event=>ws.send(JSON.stringify(event)),async next(type){
      for(;;){
        const event=JSON.parse((await events.next()).value[0]);
        if(!type || event.type===type)return event;
      }
    }};
  }
  return {connect,origin,clients,server};
}

test('desktop only, same origin and host, separate Live payload limit',async t=>{
  const plain=await fixture(t,{desktop:false});
  await assert.rejects(plain.connect());
  assert.equal((await fetch(plain.origin+'/ask.html')).status,404);
  const {connect,origin}=await fixture(t);
  await assert.rejects(connect('/ask',{origin:'https://example.org'}));
  await assert.rejects(connect('/ask',{headers:{host:'localhost'}}));
  const page=await fetch(origin+'/ask.html');
  assert.equal(page.status,200);
  assert.match(page.headers.get('content-security-policy'),/default-src 'none'/);
  const tab=await connect('/session');
  tab.ws.send('x'.repeat(420001));
  assert.equal((await once(tab.ws,'close'))[0],1009);
});

test('one isolated thread, image then text, model change, stale notifications and reset',async t=>{
  const {connect,clients}=await fixture(t);
  const ask=await connect(),idle=await connect('/session');
  ask.send(start);
  assert.equal((await ask.next()).type,'ready');
  assert.deepEqual((await ask.next()).choices,[sol,{model:'other',effort:'high'}]);
  idle.ws.close();
  await once(idle.ws,'close');
  ask.send({...send,pngBase64});
  assert.deepEqual(await ask.next(),{type:'delta',id:'t1',text:'part'});
  assert.deepEqual(await ask.next(),{type:'done',id:'t1',text:'answer'});
  ask.send({...send,id:'t2',model:'other'});
  assert.equal((await ask.next()).type,'delta');
  assert.equal((await ask.next()).type,'done');
  const calls=method=>clients[0].calls.filter(c=>c.method===method).map(c=>c.params);
  const threads=calls('thread/start');
  assert.equal(threads.length,1);
  assert(threads[0].ephemeral && threads[0].isolatedDynamicTools);
  assert.deepEqual(threads[0].environments,[]);
  const [first,second]=calls('turn/start');
  assert.equal(first.input[1].url,'data:image/png;base64,'+pngBase64);
  assert.equal(second.model,'other');
  assert.deepEqual(second.input,[{type:'text',text:send.text}]);
  assert.equal(second.threadId,'chat');
  assert.equal(second.effort,'high');
  assert.deepEqual(second.sandboxPolicy,first.sandboxPolicy);
  ask.send({...send,id:'t3',text:'hold'});
  await ask.next('delta');
  ask.send({type:'cancel',id:'t2'});
  ask.send({...send,id:'t4'});
  assert.equal((await ask.next()).code,'BUSY');
  ask.send({type:'cancel',id:'t3'});
  assert.deepEqual(await ask.next(),{type:'cancelled',id:'t3'});
  assert.equal(calls('turn/interrupt').length,1);
  ask.send({...send,id:'t5',text:'hold'});
  await ask.next('delta');
  ask.send({type:'reset'});
  assert.equal((await ask.next()).type,'cancelled');
  assert.equal((await ask.next()).type,'resetDone');
  assert.equal(clients[0].child,null);
  ask.send({...send,id:'t6'});
  assert.equal((await ask.next('done')).id,'t6');
  assert.equal(clients[1].threadId,'chat');
  ask.send({type:'end'});
  await ask.next('ended');
  assert.equal(clients[1].child,null);
});

test('a long Ask reply keeps the screenshot, active turn and thread until completion',async t=>{
  const {connect,clients}=await fixture(t);
  const ask=await connect();
  ask.send(start);
  await ask.next('models');
  ask.send({...send,pngBase64,text:''});
  await ask.next('done');
  const client=clients[0];
  t.mock.timers.enable({apis:['setTimeout']});
  ask.send({...send,id:'slow',text:'hold'});
  await ask.next('delta');
  const {turnId,signal}=client.threads.get('chat');
  t.mock.timers.tick(170000);
  client.notify('item/agentMessage/delta',{turnId,delta:'progress'});
  assert.equal((await ask.next()).text,'progress');
  t.mock.timers.tick(170000);
  ask.send({...send,id:'busy'});
  assert.equal((await ask.next()).code,'BUSY');
  t.mock.timers.tick(10000);
  assert.deepEqual(await ask.next(),{type:'waiting',id:'slow'});
  t.mock.timers.tick(3600000);
  assert.equal(signal.aborted,false);
  assert(client.child);
  client.notify('item/completed',{turnId,item:{type:'agentMessage',text:'full result'}});
  client.notify('turn/completed',{turn:{id:turnId,status:'completed'}});
  assert.deepEqual(await ask.next(),{type:'done',id:'slow',text:'full result'});
  ask.send({...send,id:'followup'});
  assert.equal((await ask.next('done')).text,'answer');
  assert.equal(client.calls.filter(c=>c.method==='thread/start').length,1);
  assert.equal(client.calls.filter(c=>c.method==='turn/start').length,3);
  assert(!client.calls.some(c=>c.method==='turn/interrupt'));
});

test('a failed turn on a live Codex thread permits manual retry without a reset',async t=>{
  const {connect,clients}=await fixture(t);
  const ask=await connect();
  ask.send(start);
  await ask.next('models');
  ask.send({...send,text:'hold'});
  await ask.next('delta');
  const client=clients[0];
  const {turnId}=client.threads.get('chat');
  client.notify('turn/completed',{turn:{id:turnId,status:'failed',error:{message:'private'}}});
  const error=await ask.next();
  assert.equal(error.code,'TURN_FAILED');
  assert.doesNotMatch(error.message,/New Chat|private/);
  assert.equal(client.calls.filter(c=>c.method==='turn/start').length,1);
  ask.send({...send,id:'retry'});
  assert.equal((await ask.next('done')).text,'answer');
  assert.equal(client.calls.filter(c=>c.method==='thread/start').length,1);
});

test('a delayed Stop waits for the interrupted turn before reusing the same thread',async t=>{
  class SlowStop extends Fake {
    write(){} // Lose the interrupt RPC reply, but still deliver turn/completed.
    async call(method,...args){
      if(method==='turn/interrupt')return Codex.prototype.call.call(this,method,...args);
      return super.call(method,...args);
    }
  }
  const client=new SlowStop();
  const {connect}=await fixture(t,{createAsk:()=>client});
  const ask=await connect();
  ask.send(start);
  await ask.next('models');
  t.mock.timers.enable({apis:['setTimeout']});
  ask.send({...send,text:'hold'});
  await ask.next('delta');
  const {turnId}=client.threads.get('chat');
  ask.send({type:'cancel',id:send.id});
  ask.send({...send,id:'tooSoon'});
  assert.equal((await ask.next()).code,'BUSY');
  t.mock.timers.tick(6000);
  assert.deepEqual(await ask.next(),{type:'stopping',id:send.id});
  client.notify('turn/completed',{turn:{id:turnId,status:'interrupted'}});
  assert.equal((await ask.next()).type,'cancelled');
  assert.equal(client.pending.size,1);
  t.mock.timers.tick(30000);
  assert.equal(client.pending.size,0);
  assert(client.child);
  ask.send({...send,id:'retry'});
  assert.equal((await ask.next('done')).text,'answer');
  assert.equal(client.calls.filter(c=>c.method==='thread/start').length,1);
});

test('two screenshots without questions and a silent completion keep the same Ask thread',async t=>{
  const {connect,clients}=await fixture(t);
  const ask=await connect();
  ask.send(start);
  await ask.next('models');
  for(const [id,text] of [['one',''],['two','   '],['three','wait']]){
    ask.send({...send,pngBase64,id,text});
    assert.deepEqual(await ask.next(),{type:'done',id,text:''});
  }
  ask.send({...send,text:'Compare the screenshots'});
  assert.equal((await ask.next()).type,'delta');
  assert.equal((await ask.next()).text,'answer');
  assert.equal(clients.length,1);
  const {calls}=clients[0];
  assert.equal(calls.filter(c=>c.method==='thread/start').length,1);
  const turns=calls.filter(c=>c.method==='turn/start').map(c=>c.params);
  assert.deepEqual(turns.map(p=>p.threadId),Array(4).fill('chat'));
  for(const turn of turns.slice(0,2)){
    assert.match(turn.input[0].text,/context for my next question/);
    assert.equal(turn.input[1].url,'data:image/png;base64,'+pngBase64);
  }
  assert.deepEqual(turns[3].input,[{type:'text',text:'Compare the screenshots'}]);
});

test('a screenshot alone cannot authorize local commands',async()=>{
  const client=new Fake({local:true,project:'test'});
  const call=client.call.bind(client);
  client.call=(method,params)=>method==='turn/start' ?
    call(method,{...params,input:[{type:'text',text:'run tests'}]}) : call(method,params);
  const answer=await client.answer({...send,text:'',pngBase64},new AbortController().signal,
    ()=>assert.fail('unexpected assistant text'));
  assert.equal(answer,'');
  assert.equal(client.toolResult.success,false);
  assert(!client.calls.some(c=>c.method==='command/exec'));
});

test('paused replay holds Live, Ask blocks starts and resumes, disconnect releases Ask',async t=>{
  const {connect,clients}=await fixture(t);
  const replay=await connect('/session');
  replay.send(live);
  replay.send({type:'pause'});
  await replay.next('pause');
  const denied=await connect();
  denied.send(start);
  assert.equal((await denied.next()).code,'MODE_BUSY');
  replay.send({type:'resume'});
  await replay.next('resume');
  replay.send({type:'end'});
  await replay.next('ended');
  const ask=await connect();
  ask.send(start);
  await ask.next('ready');
  for(const event of [live,{type:'resume'}]){
    const tab=await connect('/session');
    tab.send(event);
    assert.match((await tab.next('error')).text,/End Ask/);
  }
  ask.send({...send,text:'hold'});
  await ask.next('delta');
  ask.ws.close();
  await once(ask.ws,'close');
  const next=await connect('/session');
  next.send(live);
  await next.next('started');
  assert.equal(clients[0].child,null);
});

test('reject paths, malformed images, oversized dimensions and unavailable models locally',async t=>{
  const {connect,clients}=await fixture(t);
  const ask=await connect();
  ask.send(start);
  await ask.next('models');
  for(const extra of [{pngBase64:'/tmp/screen.png'},{pngBase64:'https://example.org'},
    {project:'/'},{cwd:'/'},{local:true},{sandboxPolicy:{}},{pngBase64:pngBase64.slice(0,-4)},{path:'file'},{text:' '},{text:'',pngBase64:'invalid'},{text:'a'.repeat(16001)}]){
    ask.send({...send,...extra});
    assert.equal((await ask.next()).code,'INVALID_INPUT');
  }
  ask.send({...send,model:'text'});
  assert.equal((await ask.next()).code,'MODEL_UNAVAILABLE');
  assert.deepEqual(clients[0].calls,[]);
  const huge=Buffer.from(pngBase64,'base64');
  huge.writeUInt32BE(32000001,16);
  assert.equal(await pngError(huge.toString('base64')),'IMAGE_TOO_LARGE');
  assert.equal(await pngError('a'.repeat(28*1024*1024)),'IMAGE_TOO_LARGE');
});

test('competing starts grant exactly one mode before discovery finishes',async t=>{
  const {connect}=await fixture(t,{createAsk:()=>({ready:()=>new Promise(()=>{}),close(){}})});
  const [ask,tab]=await Promise.all([connect(),connect('/session')]);
  ask.send(start);
  tab.send(live);
  const granted=(await ask.next()).type==='ready';
  assert.equal((await tab.next()).type,granted?'error':'started');
  const second=await connect();
  second.send(start);
  assert.equal((await second.next()).code,'MODE_BUSY');
});

test('failed discovery preserves preview until End and hides internal errors',async t=>{
  const {connect}=await fixture(t,{createAsk:()=>({
    async ready(){throw Error('private details')},close(){}
  })});
  const ask=await connect();
  ask.send(start);
  assert.equal((await ask.next()).type,'ready');
  const error=await ask.next();
  assert.equal(error.code,'CODEX_ERROR');
  assert.doesNotMatch(error.message,/private details/);
  ask.send({type:'end'});
  await ask.next('ended');
  const tab=await connect('/session');
  tab.send(live);
  await tab.next('started');
});

test('missing heartbeats and shutdown close Ask workers',async t=>{
  const {connect,clients,server}=await fixture(t,{heartbeat:100});
  const ask=await connect('/ask',{autoPong:false});
  ask.send(start);
  await ask.next('ready');
  await once(ask.ws,'close',{signal:AbortSignal.timeout(3000)});
  assert.equal(clients[0].child,null);
  const next=await connect();
  next.send(start);
  await next.next('models');
  next.send({...send,text:'hold'});
  await next.next('delta');
  server.shutdown();
  assert.equal(clients[1].child,null);
});

test('Ask defaults to local read-only tests across turns and reset, Live stays isolated',async t=>{
  assert.deepEqual(new Codex().serverOptions,[]);
  const env={...process.env};
  t.after(()=>{process.env=env});
  process.env={...env};
  delete process.env.CUE_ASK_LOCAL;
  delete process.env.CUE_ASK_PROJECT;
  const {connect,clients}=await fixture(t);
  const ask=await connect();
  ask.send(start);
  const root=realpathSync(process.cwd());
  assert.equal((await ask.next('models')).project,root);
  for(const id of ['first','followup','fresh']){
    if(id==='fresh'){
      ask.send({type:'reset'});
      await ask.next('resetDone');
    }
    ask.send({...send,id,text:'run tests'});
    assert.deepEqual(await ask.next(),{type:'command',id,status:'inProgress'});
    assert.deepEqual(await ask.next(),{type:'command',id,status:'failed',exitCode:1});
    assert.equal((await ask.next()).type,'delta');
    assert.deepEqual(await ask.next(),{type:'done',id,text:'answer'});
    const client=clients.at(-1);
    assert(client.shellEnabled);
    const thread=client.calls.find(c=>c.method==='thread/start').params;
    assert.deepEqual(thread.environments,[]);
    assert(thread.isolatedDynamicTools);
    assert.deepEqual(thread.dynamicTools.map(tool=>tool.name),['run_local']);
    assert.equal(thread.approvalPolicy,'never');
    assert(client.serverOptions.includes('shell_environment_policy.inherit="none"'));
    assert(client.serverOptions.includes('permissions.cue_ask_read.network.enabled=false'));
    assert(client.serverOptions.some(arg=>arg.includes(JSON.stringify(root)+'="read"')));
    assert(!client.serverOptions.some(arg=>arg.includes('="write"')));
    const turn=client.calls.find(c=>c.method==='turn/start').params;
    assert.equal(turn.sandboxPolicy,undefined);
    const exec=client.calls.at(-1);
    assert.equal(exec.method,'command/exec');
    assert.equal(exec.params.cwd,root);
    assert.equal(exec.params.permissionProfile,'cue_ask_read');
    assert.deepEqual(exec.params.command,['/bin/sh','-c','node --test']);
    assert.equal(client.toolResult.success,false);
    assert.equal(JSON.parse(client.toolResult.contentItems[0].text).stdout,'private');
  }
  assert.equal(clients.length,2);
});

test('Ask can use a selected project or disable local tools entirely',async t=>{
  const custom=new Fake({local:true,project:'test'});
  assert.equal(custom.project,realpathSync('test'));
  assert.throws(()=>new Fake({local:true,project:'/'}));
  assert.throws(()=>new Fake({local:true,project:homedir()}));
  assert.throws(()=>new Fake({local:true,project:'package.json'}));
  const before=process.env;
  t.after(()=>{process.env=before});
  process.env={...before,CUE_ASK_LOCAL:'0'};
  const client=new Fake();
  const {connect}=await fixture(t,{createAsk:()=>client});
  const ask=await connect();
  ask.send(start);
  assert.equal((await ask.next('models')).project,undefined);
  ask.send(send);
  assert.equal((await ask.next('done')).text,'answer');
  assert.equal(client.shellEnabled,false);
  const thread=client.calls.find(c=>c.method==='thread/start').params;
  assert.deepEqual(thread.environments,[]);
  assert.deepEqual(thread.dynamicTools,[]);
  assert.match(thread.baseInstructions,/Never use tools/);
  assert.equal(thread.cwd,undefined);
  assert.equal(client.calls.at(-1).params.sandboxPolicy,undefined);
});

test('Ask reports the failed RPC stage and code without disclosing raw input',async t=>{
  for(const method of ['thread/start','turn/start']){
    class Rejected extends Fake {
      async call(name,params){
        if(name===method)throw Object.assign(Error('private input'),{rpcCode:-32602});
        return super.call(name,params);
      }
    }
    const {connect}=await fixture(t,{createAsk:()=>new Rejected()});
    const ask=await connect();
    ask.send(start);
    await ask.next('models');
    ask.send(send);
    const error=await ask.next('error');
    assert.match(error.message,method==='thread/start'?/start the chat/:/rejected the request/);
    assert.match(error.message,/-32602/);
    assert.doesNotMatch(error.message,/private input/);
  }
});

test('local commands use the server project, reject stale turns and stop on cancel',async()=>{
  const client=new Fake({local:true,project:'test'});
  const job=new AbortController();
  const events=[];
  const running=client.answer({...send,text:'hold'},job.signal,()=>{},item=>events.push(item));
  await new Promise(resolve=>setImmediate(resolve));
  const turnId=client.threads.get('chat').turnId;
  const event={method:'item/tool/call',id:77,params:{threadId:'chat',turnId:'stale',tool:'run_local',
    arguments:{command:'node --test',cwd:'/',permissionProfile:'other'}}};
  client.write=()=>{};
  client.message(event);
  assert(!client.calls.some(c=>c.method==='command/exec'));
  const call=client.call.bind(client);
  client.call=(method,params)=>{
    if(method!=='command/exec' && method!=='command/exec/terminate')return call(method,params);
    client.calls.push({method,params});
    return method==='command/exec'?new Promise(()=>{}):Promise.resolve({});
  };
  client.message({...event,params:{...event.params,turnId}});
  assert.equal(events.at(-1).status,'inProgress');
  const cmd=client.calls.at(-1).params;
  assert.equal(cmd.cwd,client.project);
  assert.equal(cmd.permissionProfile,'cue_ask_read');
  job.abort();
  await assert.rejects(running,/interrupted/);
  const stop=client.calls.find(c=>c.method==='command/exec/terminate');
  assert.equal(stop.params.processId,cmd.processId);
});
