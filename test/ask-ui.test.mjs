import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script=readFileSync(new URL('../public/ask.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/ask.html',import.meta.url),'utf8');
const choices=[{model:'gpt-6-luna',effort:'medium'},{model:'gpt-6.2-sol',effort:'high'}];

// Run the shipped page controller against a small DOM and a controlled socket.
// Keep layout, native file selection and rendering tests in evals/ask/browser.mjs.
async function page(){
  const nodes=new Map(), messages=[];
  function element(){
    return {
      children:[],style:{},dataset:{},textContent:'',value:'',scrollTop:0,
      get childElementCount(){return this.children.length},
      append(...args){this.children.push(...args)},replaceChildren(...args){this.children=args},
      add(option){this.append(option)},cloneNode:element,querySelector:$,querySelectorAll:()=>[],
      focus(){document.activeElement=this},click(){if(!this.disabled)return this.onclick?.({target:this})},
      addEventListener(k,fn){this['on'+k]=fn},setAttribute(){},removeAttribute(){}
    };
  }
  function $(key){
    if(!nodes.has(key))nodes.set(key,element());
    return nodes.get(key);
  }
  for(const [tag,id] of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g))$(id).hidden=tag.includes(' hidden');
  const document={...element(),getElementById:id=>nodes.get(id),createElement:element,hasFocus:()=>false};
  let socket;
  class WebSocket {
    static OPEN=1;
    constructor(){socket=this;this.readyState=1;queueMicrotask(()=>this.onopen())}
    close(){this.readyState=3}
    send(raw){
      const msg=JSON.parse(raw);
      messages.push(msg);
      if(msg.type==='start')queueMicrotask(()=>{receive({type:'ready'});receive({type:'models',choices})});
    }
  }
  const receive=msg=>socket.onmessage({data:JSON.stringify(msg)});
  const window={addEventListener(){},createCueCrop:()=>({release(){}}),readCueFile:async file=>file};
  runInNewContext(script,{window,document,WebSocket,location:{host:'localhost'},Option:class{},
    setTimeout,clearTimeout,requestAnimationFrame:setImmediate,cancelAnimationFrame:clearImmediate});
  const open=()=>window.cueAsk.prepare('open');
  assert((await open()).ok);
  async function upload(file){
    let opened=false;
    $('file').onclick=()=>{opened=true};
    $('upload').click();
    assert(opened);
    $('file').files=[file];
    await $('file').onchange();
  }
  function submit(){
    assert(!$('send').disabled);
    $('form').onsubmit({preventDefault(){}});
    return messages.at(-1);
  }
  function select(chat){
    $('chats').click();
    const find=node=>node.dataset?.chat===chat?node:node.children?.map(find).find(Boolean);
    const button=find($('chatList'));
    assert(button,'missing chat '+chat);
    button.click();
  }
  return {$,open,upload,submit,select,receive,messages,disconnect:()=>{socket.close();socket.onclose()},input:$('textarea'),model:$('select')};
}

test('switching chats preserves drafts, attachment, model and history until explicit send',async()=>{
  const {$,input,model,upload,submit,select,receive,messages}=await page();
  const file={name:'review.txt',content:'Some notes.'};
  input.value='Read these notes';
  input.oninput();
  model.value='0';
  model.onchange();
  await upload(file);
  $('reset').click();
  assert.equal(input.value,'');
  assert($('attachment').hidden);
  assert($('send').disabled);
  await upload({name:'image.png',width:20,height:15,url:'data:image/png;base64,abc',thumbnail:'img'});
  assert.deepEqual(messages.map(m=>m.type),['start']);
  const image=submit();
  assert.equal(image.pngBase64,'abc');
  assert.equal(image.text,'');
  assert.notEqual(image.chat,'main');
  receive({type:'done',id:image.id,text:''});
  select('main');
  assert.equal(input.value,'Read these notes');
  assert.equal(model.value,'0');
  assert(!$('attachment').hidden);
  assert.equal($('history').childElementCount,0);
  const notes=submit();
  assert.equal(notes.chat,'main');
  assert.deepEqual(notes.textFile,file);
  assert.equal(notes.model,choices[0].model);
  assert(!notes.pngBase64);
  receive({type:'done',id:notes.id,text:'Summary'});
  select(image.chat);
  assert.equal($('history').childElementCount,1);
});

test('an unsent file survives suspending Ask and a failed resume while Live owns the mode',async()=>{
  const {$,open,upload,submit,messages,receive}=await page();
  const file={name:'draft.md',content:'# Draft'};
  await upload(file);
  $('end').click();
  assert.equal(messages.at(-1).type,'suspend');
  receive({type:'suspended'});
  const denied=open();
  receive({type:'error',code:'MODE_BUSY'});
  assert.equal((await denied).code,'MODE_BUSY');
  assert(!$('idle').hidden);
  const resumed=open();
  assert.equal(messages.at(-1).type,'resume');
  receive({type:'resumed'});
  assert((await resumed).ok);
  assert.deepEqual(submit().textFile,file);
});

test('a failed file read preserves the original attachment and question',async()=>{
  const {$,input,upload,submit}=await page();
  const file={name:'report.csv',content:'name,count'};
  input.value='What data is here?';
  input.oninput();
  await upload(file);
  await upload(Promise.reject(Error('Could not read the file.')));
  assert.match($('notice').textContent,/Could not read/);
  assert(!$('attachment').hidden);
  const question=submit();
  assert.equal(question.text,'What data is here?');
  assert.deepEqual(question.textFile,file);
});

test('a late reply updates only the conversation that sent it',async()=>{
  const {$,input,submit,receive,select}=await page();
  input.value='First question';
  input.oninput();
  const question=submit();
  $('reset').click();
  assert(!$('background').hidden);
  input.value='Unrelated draft';
  input.oninput();
  assert($('send').disabled);
  receive({type:'delta',id:question.id,text:'Reply'});
  receive({type:'done',id:question.id,text:'Reply to first question'});
  assert.equal(input.value,'Unrelated draft');
  assert($('background').hidden);
  assert.equal($('history').childElementCount,0);
  assert(!$('send').disabled);
  select(question.chat);
  assert.equal($('history').children[0].children[1].textContent,'Reply to first question');
  assert.equal(input.value,'');
});

test('returning to a pending reply cannot transfer a file being read in another chat',async()=>{
  const {$,input,upload,submit,receive}=await page();
  input.value='First question';
  input.oninput();
  const question=submit();
  $('reset').click();
  const file={name:'private.txt',content:'Second chat only'};
  const reading=upload(file);
  $('background').click();
  await reading;
  receive({type:'done',id:question.id,text:'First answer'});
  assert.equal($('history').childElementCount,0);
  const next=submit();
  assert.notEqual(next.chat,question.chat);
  assert.deepEqual(next.textFile,file);
});

test('delayed Stop restores only the interrupted chat’s text and file',async()=>{
  const {$,input,upload,submit,receive,select}=await page();
  const file={name:'notes.txt',content:'Keep this'};
  await upload(file);
  input.value='Summarize';
  input.oninput();
  const {id,chat}=submit();
  receive({type:'delta',id,text:'Partial summary'});
  $('stop').click();
  $('reset').click();
  input.value='New topic';
  input.oninput();
  receive({type:'stopping',id});
  receive({type:'cancelled',id});
  assert.equal(input.value,'New topic');
  assert($('attachment').hidden);
  assert.equal($('notice').textContent,'');
  select(chat);
  assert.equal(input.value,'Summarize');
  assert.match($('notice').textContent,/Stopped/);
  assert.deepEqual(submit().textFile,file);
});

test('deleting a chat requires confirmation and leaves the other draft intact',async()=>{
  const {$,input,submit,receive,messages}=await page();
  input.value='First question';
  input.oninput();
  const question=submit();
  receive({type:'done',id:question.id,text:'First answer'});
  $('reset').click();
  input.value='Keep this draft';
  input.oninput();
  $('chats').click();
  const remove=$('chatList').children.at(-1).children[1];
  remove.click();
  assert.equal(remove.textContent,'Delete?');
  assert.equal(messages.at(-1).type,'send');
  remove.click();
  assert.deepEqual(messages.at(-1),{type:'deleteChat',chat:'main'});
  assert.equal($('chatList').children.length,1);
  assert.equal(input.value,'Keep this draft');
});

test('a connection loss leaves prior replies readable and recovers the draft separately',async()=>{
  const {$,input,submit,receive,select,open,disconnect}=await page();
  input.value='First topic';
  input.oninput();
  const question=submit();
  receive({type:'done',id:question.id,text:'Saved answer'});
  input.value='Unsent follow-up';
  input.oninput();
  disconnect();
  assert((await open()).ok);
  assert.equal(input.value,'Unsent follow-up');
  assert(!$('send').disabled);
  select(question.chat);
  assert.equal($('history').children[0].children[1].textContent,'Saved answer');
  assert($('send').disabled);
  assert.match($('notice').textContent,/offline/);
});
