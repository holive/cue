// Optional offline rendering check. See README for Playwright setup.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {createDemoServer} from '../../server.mjs';
import {validate} from '../../advice.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const samples=JSON.parse(readFileSync(new URL('samples.json',import.meta.url)));
const {CUE_BEFORE,CUE_SHOTS,CHROMIUM}=process.env;
const browser=await chromium.launch({executablePath:CHROMIUM});
const server=createDemoServer().listen(0,'127.0.0.1');
await once(server,'listening');
const errors=[];
const byId=id=>samples.find(s=>s.id===id);

function cardOf(sample,version){
  const {recent,excerpts}=sample.context;
  return validate({facts:[],open:[],card:sample[version]},{
    recent,profile:'conversation',excerpts:excerpts.map(text=>({name:'Synthetic',line:1,text}))
  }).card;
}

async function open(version,width,height,profile='conversation'){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  page.on('pageerror',error=>errors.push(error.message));
  if(version==='before'){
    for(const file of ['app.js','style.css'])
      await page.route('**/'+file,route=>route.fulfill({path:join(CUE_BEFORE,'public',file)}));
  }
  let send;
  const received=[];
  await page.routeWebSocket('**/session',ws=>{
    send=data=>ws.send(JSON.stringify(data));
    ws.onMessage(data=>{
      const msg=JSON.parse(data);
      received.push(msg.type);
      if(msg.type==='start'){
        assert.equal(msg.profile,profile);
        send({type:'started',profile,folders:[]});
        send({type:'status',model:'gpt-6.2-sol'});
      }
    });
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.click('#replays');
  if(profile==='conversation')await page.selectOption('#input','script');
  await page.click('#begin');
  await page.waitForSelector('#pause:enabled');
  await page.evaluate(()=>document.fonts.ready);
  let count=0;
  async function show(card){
    send({type:'advice',model:'gpt-6.2-sol',card,version:0});
    await page.locator('.reply').nth(count++).waitFor();
  }
  return {page,show,send,received};
}

async function fits(page){
  assert.ok(await page.evaluate(()=>[document.documentElement,document.querySelector('#suggestion'),
    ...document.querySelectorAll('.reply, dialog[open], .open')].every(e=>e.scrollWidth<=e.clientWidth+1)));
}

async function compare(sample,version){
  const {id}=sample;
  const [width,height]=id==='deposit'?[390,844]:[980,650];
  const {page,show,send}=await open(version,width,height);
  const card=cardOf(sample,version);
  for(const text of sample.context.recent)send({type:'final',text});
  await show(card);
  await fits(page);
  const visible=await page.locator('.reply h3, .reply .analysis, .reply .say div').allInnerTexts();
  if(version==='after')assert.deepEqual(visible,[card.body]);
  else assert.deepEqual(visible,[card.title,card.body,'“'+card.say+'”']);
  console.log(id,version,visible.join(' ').trim().split(/\s+/).length,'generated words');
  if(CUE_SHOTS&&!['covered','with-note'].includes(id))
    await page.screenshot({path:join(CUE_SHOTS,id+'-'+version+'.png')});
  await page.close();
}

async function keyboardAndHistory(){
  const {page,show,send,received}=await open('after',320,568);
  const card=cardOf(byId('with-note'),'after');
  send({type:'final',text:card.evidence});
  send({type:'wait'});
  await page.waitForSelector('#feed .words',{state:'attached'});
  assert.equal(await page.locator('.reply').count(),0);
  await show(card);
  await fits(page);
  const key=k=>page.keyboard.press(k);
  const focused=sel=>page.locator(sel+':focus').waitFor();
  await page.focus('#suggestion');
  await key('Tab');
  await focused('.reply [data-open]');
  await key('Enter');
  for(const value of [card.title,card.body,card.say,card.why,card.evidence,card.note.text]){
    assert.ok((await page.innerText('#content')).includes(value));
  }
  await focused('#close');
  await key('Tab');
  await key('Enter');
  await focused('#close');
  assert.deepEqual(await page.locator('#content li').allInnerTexts(),card.alternatives);
  await fits(page);
  await key('Escape');
  await focused('.reply [data-open]');
  await key('Tab');
  await focused('.reply [data-alt]');
  await key('Tab');
  await key('Space');
  await page.waitForSelector('.reply .mark[aria-pressed=true]');
  await key('Escape');
  await page.click('#saved');
  assert.equal(await page.innerText('#feed .open'),card.body);
  await page.focus('#feed .open');
  await key('Enter');
  await page.waitForSelector('#content .reference');
  await key('Escape');
  await page.click('#focus');
  await page.click('#steerToggle');
  await page.click('#replyNow');
  const identifier='process_RETRY_'+'idempotency_'.repeat(16)+'V2';
  const body='Before rollback, confira '+identifier+'.\nSe houver um retry, confirme se a gravação foi concluída antes de repetir a operação. Preserve o valor <pendente> até receber a confirmação do servidor.';
  await show({...card,body});
  assert.ok(received.includes('reply'));
  assert.equal(await page.locator('.insight').last().textContent(),body);
  await fits(page);
  // A new reply should not move someone reading a long qualification.
  const log=page.locator('#suggestion');
  await log.evaluate(el=>el.scrollTop+=60);
  const reading=await log.evaluate(el=>el.scrollTop);
  await show(card);
  assert.equal(await log.evaluate(el=>el.scrollTop),reading);
  await page.click('#latest');
  for(const sample of samples)await show(cardOf(sample,'after'));
  await page.focus('#suggestion');
  await key('Home');
  await page.waitForFunction(()=>document.querySelector('#suggestion').scrollTop===0);
  await show(card);
  await page.waitForSelector('#latest:visible');
  assert.equal(await page.locator('#suggestion').evaluate(el=>el.scrollTop),0);
  await page.click('#latest');
  await page.waitForSelector('#latest',{state:'hidden'});
  await fits(page);
  await page.close();
}

async function solo(){
  const {page,show}=await open('after',390,690,'solo');
  const {say,...card}=cardOf(byId('rollback-partial'),'before');
  card.body+='\nSELECT order_id FROM orders WHERE status IS NULL;';
  await show(card);
  assert.equal(await page.innerText('.reply h3'),card.title);
  assert.equal(await page.innerText('.reply .analysis'),card.body);
  await fits(page);
  await page.close();
}

try{
  console.log('Chromium',browser.version());
  for(const sample of samples){
    if(CUE_BEFORE)await compare(sample,'before');
    await compare(sample,'after');
  }
  await keyboardAndHistory();
  await solo();
  assert.deepEqual(errors,[]);
  console.log('First view, evidence, keyboard, focus, saved history, scrolling, Reply now and Solo passed.');
}finally{
  await browser.close();
  server.shutdown();
}
