// Offline wall-clock replay. Reuse recorded durations, never run a model.
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {createDemoServer} from '../../server.mjs';
import {script} from '../../session.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const {live}=JSON.parse(readFileSync(new URL('samples.json',import.meta.url)));
const inputs=JSON.parse(readFileSync(new URL('../first-view/samples.json',import.meta.url)));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});

async function replay(row,mode){
  const split=mode!=='full';
  const writer=split?row.first:row.full;
  let pending;
  const engine={
    ready:async()=>'fixture',routes:{[row.tier]:row.tier},
    decide:async()=>'invite_'+row.tier,
    async ask(){
      await wait(writer.ms);
      // Ideal background start, no provider contention or interference.
      if(mode==='background')pending=wait(row.detail.ms,row.detail.result);
      return {facts:[],open:[],card:{...writer.result,reference:0}};
    }
  };
  if(split)engine.detail=()=>pending??wait(row.detail.ms,row.detail.result);
  // One final segment, no pacing between fragments. Keep the real debounce.
  const {context}=inputs.find(input=>input.id===row.id);
  script.splice(0,script.length,context.recent.join(' '));
  const server=createDemoServer({engine}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const page=await browser.newPage();
  try{
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.click('#replays');
    await page.selectOption('#input','script');
    const times=await page.evaluate(()=>new Promise(resolve=>{
      let start,first,click;
      const observer=new MutationObserver(()=>{
        if(!start&&document.querySelector('#feed .words'))start=performance.now();
        if(!first&&document.querySelector('.insight')){
          first=performance.now();
          setTimeout(()=>{
            click=performance.now();
            document.querySelector('.reply [data-open]').click();
          },2000);
        }
        if(click&&document.querySelector('#content .say')){
          observer.disconnect();
          resolve({first:Math.round(first-start),expand:Math.round(performance.now()-click)});
        }
      });
      observer.observe(document.body,{childList:true,subtree:true});
      document.querySelector('#begin').click();
      setTimeout(()=>resolve(null),25000);
    }));
    assert.ok(times);
    assert.equal(await page.textContent('.insight'),writer.result.body);
    assert.equal(await page.locator('.reply').count(),1);
    console.log(JSON.stringify({id:row.id,mode,...times}));
  }finally{
    await page.close();
    server.shutdown();
  }
}

try{
  for(const id of ['delivery','deposit','rollback-partial','handoff']){
    for(const mode of ['full','lazy','background'])await replay(live.find(r=>r.id===id),mode);
  }
}finally{await browser.close()}
