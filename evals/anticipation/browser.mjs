// Offline Chromium. Real app and sockets with a two-segment script.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {createDemoServer} from '../../server.mjs';
import {script} from '../../session.mjs';
import {tiers} from '../../luna.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
script.splice(0,script.length,'The tank holds 30 liters and the order requires 42 liters.','Will one tank suffice?');
const engine={
  ready:async()=>'fixture',routes:{astraMedium:'astraMedium',solMedium:'solMedium'},
  async ask(context,signal,usage){
    usage(21);
    return {facts:[],open:[],card:{title:'Capacity',body:'One tank is 12 liters short.',evidence:script[0],reference:0}};
  },
  async decide(stage,context,signal,usage){
    usage(10);
    return context.recent.length===1?'wait':'invite_solMedium';
  },
  async infer(task,context,signal,usage){
    usage(17);
    return {approve:true,quote:'one tank'};
  },
  detail(){throw Error('Unexpected request')}
};
const server=createDemoServer({engine,anticipate:'astraMedium',interval:0,delay:0}).listen(0,'127.0.0.1');
await once(server,'listening');
const page=await browser.newPage({viewport:{width:480,height:800},reducedMotion:'reduce'});
page.setDefaultTimeout(4500);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.click('#replays');
  await page.selectOption('#input','script');
  await page.click('#begin');
  await page.click('#focus');
  await page.click('#diagnostics');
  const stat=key=>page.locator('[data-stat="'+key+'"]');
  await page.waitForFunction(()=>document.querySelector('[data-stat="coverage"]')?.textContent==='2 of 2');
  assert.doesNotMatch(await page.locator('body').textContent(),/12 liters short/);
  await page.keyboard.press('Escape');
  await page.click('#next');
  await page.waitForSelector('.insight');
  assert.match(await page.locator('#suggestion').textContent(),/12 liters short/);
  await page.click('#diagnostics');
  for(const [name,value] of Object.entries({coverage:'4 of 4',background:'2',backgroundUsage:'38',total:'58',
    replyModel:tiers.astraMedium.model,replyEffort:'medium',astraMedium:'0',solMedium:'0'})){
    assert.equal(await stat(name).textContent(),value,name);
  }
  assert.deepEqual(errors,[]);
  console.log('Chromium',browser.version(),'passed private draft, display, model and usage diagnostics.');
}finally{
  await browser.close();
  server.shutdown();
}
