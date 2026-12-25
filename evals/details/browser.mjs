// Real loopback server and WebSocket. Only the model is a fixture.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {createDemoServer} from '../../server.mjs';
import {script} from '../../session.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
const pending=[],errors=[];
const engine={
  ready:async()=>'fixture',
  decide:async()=>'invite_solLow',
  ask:async({recent},signal,usage)=>{
    usage(10);
    const evidence=recent.at(-1);
    return {facts:[],open:[],card:{title:'Check '+recent.length,body:'Insight '+recent.length,evidence,reference:0}};
  },
  detail:(context,signal,usage)=>new Promise(resolve=>{
    pending.push({signal,complete:result=>{usage(5);resolve(result)}});
  })
};
const server=createDemoServer({engine,delay:0,interval:0}).listen(0,'127.0.0.1');
await once(server,'listening');
const page=await browser.newPage({viewport:{width:320,height:650},reducedMotion:'reduce'});
page.setDefaultTimeout(5000);
page.on('pageerror',e=>errors.push(e.message));
const key=k=>page.keyboard.press(k);
const visible=selector=>page.waitForSelector(selector);
async function requests(count){
  for(let i=0;i<100 && pending.length<count;i++)await wait(10);
  assert.equal(pending.length,count);
}
const shows=text=>page.waitForFunction(value=>document.querySelector('#content').innerText.includes(value),text);
try{
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.click('#replays');
  await page.selectOption('#input','script');
  await page.click('#begin');
  await visible('.insight');
  assert.equal(pending.length,0);
  await page.focus('#suggestion');
  await key('Tab');
  await key('Enter');
  await shows(script[0]);
  await shows('Loading details');
  await key('Tab');
  await key('Enter');
  await visible('#content [data-open]');
  await page.click('#content [data-save]');
  await key('Escape');
  await visible('.reply [data-open]:focus');
  await requests(1);
  await page.click('#focus');
  await page.click('#next');
  await visible('.reply:nth-child(2) [data-alt]');
  await page.click('.reply:nth-child(2) [data-alt]');
  await shows(script[1]);
  await page.focus('#content [data-open]');
  await requests(2);
  pending[1].complete({why:'Second explanation',say:'<img src=x>',alternatives:['Two A','Two B']});
  await shows('Two B');
  await visible('#content [data-open]:focus');
  assert.equal(await page.locator('#content img').count(),0);
  pending[0].complete({why:'First explanation',say:'One',alternatives:['One A','One B']});
  await key('Enter');
  await shows('Second explanation');
  await key('Escape');
  await page.click('#saved');
  await page.focus('#feed .open');
  await key('Enter');
  await shows('First explanation');
  assert.equal(await page.locator('.reply').count(),2);
  await requests(2);
  assert.ok(await page.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1));
  await key('Escape');
  await page.click('#talk');
  await page.click('#next');
  await page.click('.reply:nth-child(3) [data-open]');
  await shows(script[2]);
  await requests(3);
  pending[2].complete({why:'incomplete'});
  await shows('Couldn’t load details');
  await shows(script[2]);
  await key('Escape');
  await page.click('#diagnostics');
  const stat=name=>page.textContent('[data-stat="'+name+'"]');
  assert.equal(await stat('details'),'3');
  assert.equal(await stat('detailUsage'),'15');
  assert.equal(await stat('replyUsage'),'30');
  assert.equal(await stat('total'),'45');
  await key('Escape');
  await page.click('.reply:nth-child(3) [data-open]');
  await shows('Loading details');
  await key('Escape');
  await page.click('#pause');
  await visible('#pause:has-text("Resume")');
  assert.ok(pending[3].signal.aborted);
  pending[3].complete({why:'Late',say:'Late',alternatives:['A','B']});
  await page.click('.reply:nth-child(3) [data-open]');
  await shows('Resume the session');
  await key('Escape');
  await page.click('#pause');
  await visible('#pause:has-text("Pause")');
  await page.click('#diagnostics');
  await page.click('#sources');
  await page.click('[data-source="1"]');
  await page.click('.reply:nth-child(3) [data-open]');
  await shows('no longer available');
  await shows(script[2]);
  await requests(4);
  await key('Escape');
  await page.click('#end');
  await visible('#newSession');
  assert.equal(await page.locator('.reply').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Chromium',browser.version(),'passed. Real transport, focus, saved history, out-of-order details, retries, diagnostics, pause and end.');
}finally{
  await browser.close();
  server.shutdown();
}
