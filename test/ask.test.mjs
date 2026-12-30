import test from 'node:test';
import assert from 'node:assert/strict';
import { once, on } from 'node:events';
import WebSocket from 'ws';
import { createDemoServer } from '../server.mjs';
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
  async call(method,params){
    this.calls.push({method,params});
    if(method==='account/read')return {account:{type:'chatgpt'}};
    if(method==='thread/start')return {thread:{id:'chat',ephemeral:true},model:params.model,modelProvider:'openai'};
    if(method==='turn/interrupt'){
      this.notify('turn/completed',{turn:{id:params.turnId,status:'interrupted'}});
      return {};
    }
    assert.equal(method,'turn/start');
    const turnId=String(this.calls.length);
    this.notify('item/agentMessage/delta',{turnId:'stale',delta:'bad'});
    this.notify('turn/completed',{turn:{id:'stale',status:'failed'}});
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
  assert.deepEqual(threads[0].dynamicTools,[]);
  const [first,second]=calls('turn/start');
  assert.equal(first.input[1].url,'data:image/png;base64,'+pngBase64);
  assert.deepEqual(second,{threadId:'chat',input:[{type:'text',text:send.text}],model:'other',effort:'high'});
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
    {pngBase64:pngBase64.slice(0,-4)},{path:'file'},{text:' '},{text:'a'.repeat(16001)}]){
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
