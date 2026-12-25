import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cases} from './probe.mjs';
import {load} from './mask.mjs';

const median=items=>{
  const sorted=items.toSorted((a,b)=>a-b),n=sorted.length;
  return n?(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2:null;
};
const p95=items=>items.toSorted((a,b)=>a-b)[Math.ceil(items.length*.95)-1]??null;
const fraction=(n,d)=>d?n/d:null;
const words=text=>text.trim().split(/\s+/u).length;

export function score(rows,key,ratings){
  assert.equal(ratings.length,cases.length);
  const pairs=cases.map(({id,deadline,speech})=>{
    const rating=ratings.find(r=>r.id===id);
    assert.equal(typeof key[id],'boolean');
    assert.ok(rating?.reason?.trim(),'Missing judgment for '+id);
    assert.ok(['tie','left','right'].includes(rating.prefer));
    const grade=checks=>{
      const row=rows.find(r=>r.id===id&&r.checks===checks);
      const side=key[id]===checks?'left':'right';
      const marks=rating[side];
      if(row.card){
        assert.equal(typeof marks,'string');
        assert.match(marks,/^[01]{4}$/);
        assert.ok(speech.some(text=>text.includes(row.card.evidence)));
        assert.ok(Number.isFinite(row.displayMs));
      }else assert.equal(marks,null);
      const writer=row.calls.find(c=>c.stage==='answer');
      const late=deadline!==null&&row.displayMs>deadline*1000;
      const hit=deadline!==null&&marks==='1111'&&!late;
      return {marks,words:row.card?words(row.card.body):null,ms:row.displayMs??null,
        route:writer?.tier??null,late,hit,win:rating.prefer===side};
    };
    const base=grade(false),trial=grade(true);
    const hashes=rows.filter(r=>r.id===id).map(r=>r.writerInput);
    const matched=!!base.route&&base.route===trial.route&&!!hashes[0]&&hashes[0]===hashes[1];
    return {id,deadline,matched,base,trial};
  });
  function summary(checks){
    const arm=checks?'trial':'base';
    const all=rows.filter(row=>row.checks===checks);
    const calls=all.flatMap(row=>row.calls);
    const critical=pairs.filter(p=>p.deadline!==null).map(p=>p[arm]);
    const cards=pairs.map(p=>p[arm]).filter(x=>x.marks);
    const hits=critical.filter(x=>x.hit).length;
    const shown=critical.filter(x=>x.marks);
    const late=shown.filter(x=>x.late).length;
    return {
      calls:calls.length,tokens:calls.reduce((n,c)=>n+c.tokens,0),
      missing:calls.filter(c=>c.tokens==null).length,
      failures:all.filter(r=>r.failed||r.rejected||!r.silence&&!r.card).length,
      retries:all.filter(r=>r.calls.length>new Set(r.calls.map(c=>c.stage)).size).length,
      cards:cards.length,quietInterruptions:cards.length-shown.length,
      critical:critical.length,hits,recall:fraction(hits,critical.length),
      precision:fraction(hits,cards.length),late,lateRate:fraction(late,shown.length),
      grounded:cards.filter(x=>x.marks[0]==='1').length,
      specific:cards.filter(x=>x.marks[1]==='1').length,
      useful:cards.filter(x=>x.marks[2]==='1').length,
      readable:cards.filter(x=>x.marks[3]==='1').length,
      medianWords:median(cards.map(x=>x.words)),
      inRange:cards.filter(x=>x.words>=8&&x.words<=25).length,
      medianMs:median(cards.map(x=>x.ms)),p95Ms:p95(cards.map(x=>x.ms)),
      wins:pairs.filter(p=>p[arm].win).length
    };
  }
  const base=summary(false),trial=summary(true);
  const same=pairs.filter(p=>p.matched&&p.deadline!==null);
  const matchedNetWins=same.reduce((n,p)=>n+Number(p.trial.win)-Number(p.base.win),0);
  const delays=same.filter(p=>p.base.marks&&p.trial.marks).map(p=>p.trial.ms-p.base.ms);
  const medianDeltaMs=median(delays);
  const gates={
    complete:!base.failures&&!trial.failures&&!base.missing&&!trial.missing,
    hits:trial.hits>=base.hits+2,matchedWins:matchedNetWins>=2,
    precision:trial.precision!==null&&trial.precision>=base.precision,
    grounding:trial.cards>0&&trial.grounded*base.cards>=base.grounded*trial.cards,
    silence:trial.quietInterruptions<=base.quietInterruptions,
    volume:trial.cards<=base.cards,length:trial.medianWords<=base.medianWords,
    latency:medianDeltaMs!==null&&medianDeltaMs<=1000,
    calls:trial.calls<=1.1*base.calls,tokens:trial.tokens<=1.2*base.tokens
  };
  return {base,trial,matchedNetWins,medianDeltaMs,matchedDisplays:delays.length,
    gates,recommendDefault:Object.values(gates).every(Boolean),pairs};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [raw,key,ratings]=process.argv.slice(2);
  const parse=path=>JSON.parse(readFileSync(path,'utf8'));
  console.log(JSON.stringify(score(load(raw),parse(key),parse(ratings)),null,2));
}
