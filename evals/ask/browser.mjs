// Real desktop routes, WebSocket, image validation and UI. Fake the display and Codex.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {createDemoServer} from '../../server.mjs';

const {chromium,webkit} = createRequire(import.meta.url)('playwright');
const calls = [], errors = [], frames = [];
const sol = {model:'gpt-6.2-sol',effort:'high'};
const other = {model:'gpt-6-luna',effort:'medium'};
const reply = [
  'The **green** area.', '', '| Name | Count |','|---|---|','| Foo | 123 |','',
  '```js','const x = 2;','```','','![blocked](https://example.org/image)',
  '<img src="https://example.org/test">','[bad](javascript:alert(1))'
].join('\n');
let choices = [other,sol], finishLong;
const long = 'Text\n\n'.repeat(90)+'```js\n'+'a'.repeat(200)+'\n```';
const server = createDemoServer({desktop:true,createAsk:()=>({
  scratch:true,network:true,project:'/tmp/'+'a-long-folder-name/'.repeat(8)+'Example Project',
  ready:async()=>{
    if(!choices)throw Error('Discovery failed');
    return choices;
  },
  async answer(event,signal,delta,onCommand) {
    calls.push(event);
    if(!event.text)return "";
    onCommand({status:'inProgress'});
    onCommand({status:'completed',exitCode:0});
    if(event.text==='fail')throw Error('Simulated model disconnect');
    if(event.text==='long') {
      delta(long);
      await new Promise(resolve=>{finishLong=resolve});
      return long+'\n\nFinal line';
    }
    delta('Provisional text\n\n```js\nconst');
    if(event.text==='hold')await once(signal,'abort');
    return reply;
  },
  close(){}
})});
const useWebKit = process.env.CUE_BROWSER==='webkit';
const browser = useWebKit ? await webkit.launch({executablePath:process.env.WEBKIT}) :
  await chromium.launch({executablePath:process.env.CHROMIUM});
try {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  let currentSocket;
  server.on('upgrade',(req,socket)=>{if(req.url==='/ask')currentSocket=socket;});
  const page = await browser.newPage({viewport:{width:880,height:660}});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('websocket',ws=>ws.on('framesent',e=>frames.push(JSON.parse(e.payload).type)));
  await page.goto('http://127.0.0.1:'+server.address().port+'/ask.html');
  const prepare = intent => page.evaluate(i=>window.cueAsk.prepare(i),intent);
  async function selectChat(id) {
    await page.click('#chats');
    await page.click('#chatList button[data-chat="'+id+'"]');
  }
  async function checkLayout(selectors) {
    const overflow = await page.evaluate(list=>{
      const bad = list.filter(selector=>{
        const r = document.querySelector(selector).getBoundingClientRect();
        return !r.width || !r.height || r.left < -1 || r.right > innerWidth+1 ||
          r.top < -1 || r.bottom > innerHeight+1;
      });
      if(document.documentElement.scrollWidth>innerWidth)bad.push('page width');
      const chat = document.querySelector('#scroll');
      if(chat.scrollWidth>chat.clientWidth)bad.push('chat width');
      return bad;
    },selectors);
    assert.deepEqual(overflow,[]);
  }
  async function capture() {
    assert((await prepare('capture')).ok);
    const result = await page.evaluate(()=>{
      const canvas = document.createElement('canvas');
      canvas.width=3360; canvas.height=2100;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='red'; ctx.fillRect(0,0,3360,2100);
      ctx.fillStyle='green'; ctx.fillRect(600,300,2200,1500);
      return window.cueAsk.preview({widthPx:3360,heightPx:2100,pngBase64:canvas.toDataURL().split(',')[1]});
    });
    assert(result.ok && result.controls);
    assert(await page.isVisible('#apply'));
    assert(await page.isDisabled('#apply'));
  }
  async function corner(x,y) {
    const [cx,cy]=await page.evaluate(([x,y])=>{
      const p=new DOMPoint(x,y).matrixTransform(document.querySelector('#surface').getScreenCTM());
      return [p.x,p.y];
    },[x,y]);
    await page.mouse.click(cx,cy);
  }
  assert.deepEqual(frames,[]);
  await page.setViewportSize({width:420,height:400});
  await capture();
  await checkLayout(['#end','#cancel','#clear','#surface','#full','#apply']);
  await page.click('#cancel');
  await page.waitForSelector('#idle');
  await page.setViewportSize({width:880,height:660});
  assert((await prepare('open')).ok);
  await page.waitForSelector('#project');
  assert.match(await page.textContent('#project'),/Temp sandbox · Network on · .*Example Project/);
  await page.fill('textarea','Look here');
  await capture();
  await corner(2500,1600);
  await page.setViewportSize({width:760,height:600});
  await corner(780,450);
  await page.click('#apply');
  await page.waitForSelector('#attachment');
  assert.equal(await page.inputValue('textarea'),'Look here');
  await page.setViewportSize({width:420,height:400});
  await checkLayout(['#project','#attachment','#remove','textarea','select','#send']);
  assert.equal(await page.inputValue('textarea'),'Look here');
  await capture();
  await page.click('#cancel');
  assert.deepEqual(frames,['start','end','start']);
  await page.click('#send');
  await page.waitForSelector('.answer table');
  await checkLayout(['#reset','#end','#scroll','#project','#send']);
  await page.setViewportSize({width:880,height:660});
  const thumbnail = await page.locator('.question img').evaluate(async img=>{
    await img.decode();
    return [img.naturalWidth,img.naturalHeight];
  });
  assert(thumbnail[0]<=480 && thumbnail[1]<=280);
  assert.equal(calls[0].model,sol.model);
  assert.equal(calls[0].effort,'high');
  const allGreen=await page.evaluate(async raw=>{
    const img=new Image();
    img.src='data:image/png;base64,'+raw;
    await img.decode();
    const c=document.createElement('canvas');
    c.width=img.width; c.height=img.height;
    if(Math.abs(c.width-1720)>8 || Math.abs(c.height-1150)>8)return false;
    const ctx=c.getContext('2d');
    ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    for(let i=0;i<data.length;i+=4)if(data[i]!==0 || data[i+1]!==128)return false;
    return true;
  },calls[0].pngBase64);
  assert(allGreen);
  assert.equal(await page.locator('.answer img,.answer a').count(),0);
  assert.equal(await page.innerText('.answer strong'),'green');
  assert.equal(await page.innerText('pre code'),'const x = 2;');
  if(!useWebKit) {
    await page.context().grantPermissions(['clipboard-read','clipboard-write']);
    await page.click('.codeBar button');
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'const x = 2;');
  }
  assert.doesNotMatch(await page.innerText('.answer'),/Provisional/);
  assert.match(await page.locator('.command').first().textContent(),/exit 0/);
  await page.selectOption('select','0');
  assert.equal(await page.innerText('option:checked'),'Luna 6 · Medium');
  await page.fill('textarea','Tell me more');
  await page.press('textarea','Enter');
  await page.waitForSelector('article:nth-child(2) table');
  assert.equal(calls[1].model,other.model);
  assert(!calls[1].pngBase64);
  await capture();
  await page.click('#full');
  await page.waitForSelector('#attachment');
  assert.match(await page.innerText('#attachment'),/3360 × 2100/);
  await page.fill('textarea','hold');
  await page.click('#send');
  await page.waitForSelector('article:nth-child(3) pre');
  assert.equal((await prepare('capture')).code,'BUSY');
  assert.deepEqual(await page.evaluate(async raw=>{
    const img=new Image();
    img.src='data:image/png;base64,'+raw;
    await img.decode();
    return [img.width,img.height];
  },calls[2].pngBase64),[3360,2100]);
  await page.click('#stop');
  await page.waitForSelector('#attachment');
  assert.match(await page.innerText('article:nth-child(3)'),/Partial reply/);
  assert.match(await page.innerText('article:nth-child(3) .answer'),/Provisional text/);
  assert(await page.isEnabled('#send'));
  assert.equal(await page.inputValue('textarea'),'hold');
  await page.click('#remove');
  await page.click('#reset');
  await page.waitForSelector('#empty');
  assert.equal(await page.locator('article').count(),0);
  const beforeFiles = calls.length;
  const content = 'Café & notes <img src="file:///private">';
  await page.setInputFiles('#file',{name:'notes.md',mimeType:'text/markdown',buffer:Buffer.from(content)});
  await page.waitForSelector('#attachment small');
  assert.equal(await page.innerText('#attachment small'),content);
  await selectChat('main');
  assert.equal(await page.inputValue('textarea'),'hold');
  assert.equal(await page.locator('article').count(),3);
  await selectChat('c2');
  assert.equal(calls.length,beforeFiles);
  await page.click('#end');
  assert((await prepare('open')).ok);
  await page.click('#send');
  await page.waitForSelector('.waiting');
  assert.deepEqual(calls.at(-1).textFile,{name:'notes.md',content});
  assert.equal(calls.at(-1).chat,'c2');
  assert.equal(calls.at(-1).text,'');
  const jpg=await page.evaluate(()=>document.createElement('canvas').toDataURL('image/jpeg').split(',')[1]);
  await page.setInputFiles('#file',{name:'sample.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpg,'base64')});
  await page.waitForSelector('#attachment img');
  assert.equal(calls.length,beforeFiles+1);
  await page.fill('textarea','Compare this with the notes');
  await page.click('#send');
  await page.waitForSelector('article:nth-child(2) table');
  assert.match(calls.at(-1).pngBase64,/^iVBOR/);
  assert(!calls.at(-1).textFile);
  await page.click('#reset');
  await page.click('#chats');
  const remove=page.locator('[data-chat="c2"] + .deleteChat');
  await remove.click();
  assert.equal(await remove.innerText(),'Delete?');
  await remove.click();
  assert.equal(await remove.count(),0);
  await page.click('#chats');
  await page.fill('textarea','long');
  await page.click('#send');
  await page.waitForSelector('pre');
  await page.setViewportSize({width:420,height:560});
  await page.waitForFunction(()=>{
    const s=document.querySelector('#scroll');
    return s.scrollHeight-s.scrollTop-s.clientHeight<2;
  });
  await checkLayout(['#scroll','#project','#stop']);
  await page.focus('#chats');
  await page.evaluate(()=>{
    document.querySelector('#scroll').scrollTop=40;
    document.querySelector('pre').scrollLeft=68;
  });
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.setViewportSize({width:880,height:660});
  finishLong();
  await page.waitForSelector('#send');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'chats');
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('#scroll').scrollTop,
    document.querySelector('pre').scrollLeft]),[40,68]);
  assert((await prepare('open')).ok);
  assert.match(await page.innerText('.answer'),/Final line/);
  await page.click('#end');

  // A failed screenshot retry must not keep a hidden session after a disconnect.
  await capture();
  await page.click('#full');
  await page.waitForSelector('#attachment');
  await page.fill('textarea','Keep this draft');
  currentSocket.destroy();
  await page.waitForSelector('#idle');
  assert((await prepare('capture')).ok);
  await page.evaluate(()=>window.cueAsk.abortCapture());
  await page.waitForSelector('#idle');
  assert((await prepare('open')).ok);
  assert.equal(await page.inputValue('textarea'),'Keep this draft');
  assert(await page.isVisible('#attachment'));
  await page.fill('textarea','fail');
  await page.click('#send');
  await page.waitForSelector('#notice:not(:empty)');
  assert(await page.isDisabled('#send'));
  await page.click('#reset');
  await page.waitForFunction(()=>!document.querySelector('#send').disabled);
  assert.equal(await page.inputValue('textarea'),'fail');
  assert(await page.isVisible('#attachment'));
  await page.fill('textarea','hold');
  await page.click('#send');
  await page.waitForSelector('pre');
  await page.click('#reset');
  await page.waitForSelector('#empty');
  assert.equal(await page.inputValue('textarea'),'');
  assert(await page.isHidden('#attachment'));
  await page.click('#background');
  await page.click('#stop');
  await page.waitForSelector('#attachment');
  await page.click('#reset');
  await page.click('#end');

  assert((await prepare('open')).ok);
  await page.waitForSelector('#project');
  assert(await page.isDisabled('#send'));
  for(const count of [1,2]){
    await capture();
    await page.click('#full');
    await page.waitForSelector('#attachment');
    if(count===1){
      await page.click('#remove');
      assert(await page.isDisabled('#send'));
      await capture();
      await page.click('#full');
      await page.waitForSelector('#attachment');
    }
    await page.click('#send');
    await page.waitForSelector('article:nth-child('+count+') .waiting');
    assert.equal(calls.at(-1).text,'');
    assert(calls.at(-1).pngBase64);
    assert(await page.isDisabled('#send'));
  }
  await page.fill('textarea','Compare the screenshots');
  await page.click('#send');
  await page.waitForSelector('article:nth-child(3) table');
  assert.equal(await page.locator('.question img').count(),2);
  await page.click('#end');

  for(choices of [null,[]]) {
    await page.reload();
    assert((await prepare('open')).ok);
    await page.waitForSelector('#notice:not(:empty)');
    assert(await page.isDisabled('#reset'));
    assert(await page.isDisabled('select'));
    assert.match(await page.innerText('option:checked'),/unavailable/);
    await page.click('#end');
  }
  choices=[other];
  await page.reload();
  assert((await prepare('open')).ok);
  await page.waitForSelector('#notice:not(:empty)');
  await page.fill('textarea','Question');
  assert(await page.isDisabled('#send'));
  await page.click('#end');
  assert.deepEqual(errors,[]);
  // A failed parser download must never block the native screenshot bridge.
  await page.route('**/marked.js',route=>route.abort());
  await page.reload();
  await capture();
  await page.click('#cancel');
  console.log('Ask browser checks passed');
} finally {
  await browser.close();
  server.shutdown();
}
