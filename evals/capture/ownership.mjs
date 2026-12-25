// Fixed synthetic text only. --live uses the signed-in subscription.
import {readFileSync} from 'node:fs';
import {Codex} from '../../codex.mjs';
import {Session} from '../../session.mjs';
const lines=JSON.parse(readFileSync(new URL('./lines.json',import.meta.url)));
const asr=readFileSync(new URL('./asr.jsonl',import.meta.url),'utf8').trim().split('\n').map(line=>JSON.parse(line));
const manual=process.argv.includes('--reply');
const cases=['pt','en'].flatMap(language=>{
  const [[,first],[,second],[,question]]=lines[language];
  const tab=text=>['tab',text],mic=text=>['mic',text];
  if(manual){
    const [a,b,q]=asr.filter(row=>row.language===language).map(row=>row.heard[0]);
    return [[tab(a),tab(b),mic(q)]];
  }
  return [
    [tab(first),mic(question)],
    [tab(first),tab(second),mic(language==='pt'?'Quem ficou de enviar o desenho e quem vai falar com a fábrica?':'Who promised to send the invoice, and who will call the carrier?')]
  ];
});
if(!process.argv.includes('--live')){
  console.log(cases);
  process.exit();
}
const engine=new Codex();
try{
  await engine.ready();
  for(const turns of cases){
    const events=[];
    let resolve,reject;
    const promise=new Promise((done,fail)=>{resolve=done;reject=fail});
    const session=new Session(event=>{
      events.push(event);
      if(event.failed||event.type==='error')reject(Error(event.text));
      if(event.type==='idle')resolve();
    },{engine,recognize:()=>{},delay:0});
    try{
      session.receive({type:'start',input:'live',language:'auto',profile:'conversation',advice:true});
      for(const [channel,text] of turns)session.final(text,channel);
      if(manual)session.receive({type:'reply'});
      await promise;
      const result=events.find(e=>['advice','quiet','wait','rejected'].includes(e.type));
      if(result?.detailId)await session.receive({type:'detail',detailId:result.detailId});
      const detail=events.find(e=>e.type==='detail'&&e.status==='ready')?.detail;
      const calls=events.filter(e=>e.type==='usage').map(({stage,model,tokens})=>({stage,model,tokens}));
      console.log(JSON.stringify({turns,outcome:result?.type,card:result?.card,facts:session.memory.facts,detail,calls}));
    }finally{session.end()}
  }
}finally{engine.close()}
